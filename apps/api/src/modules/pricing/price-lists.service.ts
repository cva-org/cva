import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import { Database, type Tx } from '#/database/database.service.js';
import type { AuditAction, AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { effectivePricesFor } from './effective-prices.js';
import { OnSaleScreenings } from './ports/on-sale-screenings.js';
import { PriceListReferences } from './ports/price-list-references.js';
import { lockPriceCoverage } from './price-coverage.lock.js';
import {
  PRICE_COMPONENT_GROUPS,
  PRICE_LIST_FIELDS,
  type ListPriceListsParams,
  type NewPriceList,
  type PriceList,
  type PriceListChanges,
  type PriceListDetail,
  type PriceListFieldChanges,
} from './price-lists.model.js';
import { PriceListsRepository } from './price-lists.repository.js';
import { PriceListException, type PriceListErrorCode } from './pricing.errors.js';
import { calculateSeatPrice } from './pricing.policy.js';

/** Constraint names from the catalog migration. */
const CONSTRAINT_ERRORS = {
  '23P01': {
    price_lists_global_overlap: [
      'PRICE_LIST.OVERLAP',
      'Another active chain-wide price list covers some of these dates',
      'validFrom',
    ],
    price_lists_cinema_overlap: [
      'PRICE_LIST.OVERLAP',
      'Another active price list of this cinema covers some of these dates',
      'validFrom',
    ],
  },
  // Only reachable when a referenced row disappears between our check and the insert.
  '23503': {
    price_lists_cinema_id_fkey: ['PRICE_LIST.CINEMA_NOT_FOUND', 'Cinema not found', 'cinemaId'],
    seat_prices_seat_type_code_fkey: [
      'PRICE_LIST.SEAT_TYPE_NOT_FOUND',
      'Seat type not found',
      'seatPrices',
    ],
  },
} as const satisfies ConstraintErrors<PriceListErrorCode>;

const AUDIT_FIELDS = [...PRICE_LIST_FIELDS, ...PRICE_COMPONENT_GROUPS] as const;

const write = constraintTransaction(CONSTRAINT_ERRORS, PriceListException);

@Injectable()
export class PriceListsService {
  constructor(
    private readonly db: Database,
    private readonly priceLists: PriceListsRepository,
    private readonly references: PriceListReferences,
    private readonly screenings: OnSaleScreenings,
    private readonly audit: AuditWriter,
  ) {}

  list(query: ListPriceListsParams) {
    return this.priceLists.list(this.db.client, query);
  }

  async get(id: string): Promise<PriceListDetail> {
    const list = await this.priceLists.findDetailById(this.db.client, id);
    if (!list) throw notFound();
    return list;
  }

  create(input: NewPriceList, actor: AuditContext): Promise<PriceListDetail> {
    checkDates(input.validFrom, input.validTo);
    return write(this.db, async (tx) => {
      await this.checkReferences(tx, input.cinemaId, input);
      await lockPriceCoverage(tx);
      const {
        seatPrices,
        dimensionSurcharges,
        experienceSurcharges,
        weekdaySurcharges,
        ...fields
      } = input;
      const list = await this.priceLists.create(tx, fields);
      await this.priceLists.replaceComponents(tx, list.id, {
        seatPrices: seatPrices ?? [],
        dimensionSurcharges: dimensionSurcharges ?? [],
        experienceSurcharges: experienceSurcharges ?? [],
        weekdaySurcharges: weekdaySurcharges ?? [],
      });
      const created = (await this.priceLists.findDetailById(tx, list.id))!;
      await this.record(tx, actor, 'price_list.create', {}, created);
      return created;
    });
  }

  /** Checks the list as it will be after the patch, then every screening it could stop pricing. */
  update(id: string, changes: PriceListChanges, actor: AuditContext): Promise<PriceListDetail> {
    return write(this.db, async (tx) => {
      const locked = await this.priceLists.lockById(tx, id);
      if (!locked) throw notFound();
      const before = (await this.priceLists.findDetailById(tx, id))!;

      const fields = pickFields(changes);
      const next = { ...locked, ...fields };
      checkDates(next.validFrom, next.validTo);
      const cinemaChanged = fields.cinemaId !== undefined && fields.cinemaId !== locked.cinemaId;
      await this.checkReferences(tx, cinemaChanged ? next.cinemaId : null, changes);
      // Before writing: a concurrent writer or publish must commit first, so the check below sees it.
      await lockPriceCoverage(tx);

      if (Object.keys(fields).length) await this.priceLists.update(tx, id, fields);
      await this.priceLists.replaceComponents(tx, id, changes);
      const after = (await this.priceLists.findDetailById(tx, id))!;

      if (locked.active) await this.assertOnSalePriced(tx, [locked]);
      const changed = diffChanges<Partial<PriceListDetail>>(before, after, AUDIT_FIELDS);
      if (Object.keys(changed).length)
        await this.record(tx, actor, 'price_list.update', before, after);
      return after;
    });
  }

  /** Refused while an on-sale screening has no other base price to fall back on. */
  delete(id: string, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const locked = await this.priceLists.lockById(tx, id);
      if (!locked) throw notFound();
      const before = (await this.priceLists.findDetailById(tx, id))!;
      await lockPriceCoverage(tx);
      await this.priceLists.delete(tx, id);
      if (locked.active) await this.assertOnSalePriced(tx, [locked]);
      await this.record(tx, actor, 'price_list.delete', before, {});
    });
  }

  private async checkReferences(
    tx: Tx,
    cinemaId: string | null,
    components: Pick<PriceListChanges, 'seatPrices'>,
  ) {
    if (cinemaId && !(await this.references.lockCinemas(tx, [cinemaId])).has(cinemaId))
      throw new PriceListException('PRICE_LIST.CINEMA_NOT_FOUND', 'Cinema not found', 'cinemaId');
    const codes = components.seatPrices?.map((row) => row.seatTypeCode) ?? [];
    if (!codes.length) return;
    const known = await this.references.lockSeatTypeCodes(tx, codes);
    const missing = codes.flatMap((code, i) => (known.has(code) ? [] : [`seatPrices.${i}`]));
    if (missing.length)
      throw new PriceListException(
        'PRICE_LIST.SEAT_TYPE_NOT_FOUND',
        'Seat type not found',
        missing,
      );
  }

  /**
   * Runs after the write, inside the same transaction, so it sees the new prices.
   * `before` is the old coverage: a list can only stop pricing screenings it used to cover.
   */
  private async assertOnSalePriced(tx: Tx, before: readonly PriceList[]) {
    const screenings = await this.screenings.within(
      tx,
      before.map((list) => ({ cinemaId: list.cinemaId, from: list.validFrom, to: list.validTo })),
    );
    const effective = effectivePricesFor(this.priceLists, tx);
    for (const screening of screenings) {
      const lists = await effective(screening);
      const unpriced = screening.seatTypes.find(
        (seat) => calculateSeatPrice(screening, seat, lists) === null,
      );
      if (unpriced)
        throw new PriceListException(
          'PRICE_LIST.IN_USE',
          `Screenings on sale on ${screening.showDate} would have no base price for seat type ${unpriced.code}`,
          'seatPrices',
        );
    }
  }

  private record(
    tx: Tx,
    actor: AuditContext,
    action: Extract<AuditAction, `price_list.${string}`>,
    before: Partial<PriceListDetail>,
    after: Partial<PriceListDetail>,
  ) {
    const list = (after.id ? after : before) as PriceListDetail;
    return this.audit.record(tx, {
      ...actor,
      action,
      targetType: 'price_list',
      targetId: list.id,
      cinemaId: list.cinemaId,
      changes: diffChanges(withoutParentIds(before), withoutParentIds(after), AUDIT_FIELDS),
    });
  }
}

function pickFields(changes: PriceListChanges): PriceListFieldChanges {
  const fields: Record<string, unknown> = {};
  for (const field of PRICE_LIST_FIELDS)
    if (changes[field] !== undefined) fields[field] = changes[field];
  return fields as PriceListFieldChanges;
}

/** Both dates are inclusive; a null end runs indefinitely. */
function checkDates(validFrom: string, validTo: string | null) {
  if (validTo !== null && validTo < validFrom)
    throw new PriceListException(
      'PRICE_LIST.INVALID_DATES',
      'validTo must be on or after validFrom',
      'validTo',
    );
}

/** Audit rows describe the components by their keys; the parent ID is already the target. */
function withoutParentIds(list: Partial<PriceListDetail>): Partial<PriceListDetail> {
  const result: Record<string, unknown> = { ...list };
  for (const group of PRICE_COMPONENT_GROUPS) {
    const rows = list[group] as { priceListId?: string }[] | undefined;
    if (rows) result[group] = rows.map(({ priceListId: _, ...row }) => row);
  }
  return result as Partial<PriceListDetail>;
}

function notFound() {
  return new PriceListException('PRICE_LIST.NOT_FOUND', 'Price list not found');
}
