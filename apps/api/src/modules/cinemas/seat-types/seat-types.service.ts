import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import { Database } from '#/database/database.service.js';
import type { AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { SeatTypeException, type SeatTypeErrorCode } from '../cinemas.errors.js';
import {
  SEAT_TYPE_EDITABLE_FIELDS,
  type ListSeatTypesParams,
  type NewSeatType,
  type SeatType,
  type SeatTypeChanges,
} from './seat-types.model.js';
import { SeatTypesRepository } from './seat-types.repository.js';

/** Constraint names from the catalog migrations. */
const CONSTRAINT_ERRORS = {
  '23505': {
    seat_types_pkey: ['SEAT_TYPE.CODE_TAKEN', 'Seat type code is already in use', 'code'],
  },
  '23503': {
    seats_seat_type_code_fkey: ['SEAT_TYPE.IN_USE', 'Seats in room layouts use this seat type'],
    seat_prices_seat_type_code_fkey: ['SEAT_TYPE.IN_USE', 'Price lists reference this seat type'],
  },
} as const satisfies ConstraintErrors<SeatTypeErrorCode>;

const write = constraintTransaction(CONSTRAINT_ERRORS, SeatTypeException);

@Injectable()
export class SeatTypesService {
  constructor(
    private readonly db: Database,
    private readonly seatTypes: SeatTypesRepository,
    private readonly audit: AuditWriter,
  ) {}

  list(query: ListSeatTypesParams) {
    return this.seatTypes.list(query);
  }

  create(input: NewSeatType, actor: AuditContext): Promise<SeatType> {
    return write(this.db, async (tx) => {
      const created = await this.seatTypes.with(tx).create(input);
      await this.audit.record(tx, {
        ...actor,
        action: 'seat_type.create',
        targetType: 'seat_type',
        targetKey: created.code,
        changes: diffChanges<Partial<SeatType>>({}, created, [
          'code',
          ...SEAT_TYPE_EDITABLE_FIELDS,
        ]),
      });
      return created;
    });
  }

  update(code: string, changes: SeatTypeChanges, actor: AuditContext): Promise<SeatType> {
    return write(this.db, async (tx) => {
      const seatTypes = this.seatTypes.with(tx);
      const before = await seatTypes.lockByCode(code);
      if (!before) throw notFound();

      const widthChanged = changes.width !== undefined && changes.width !== before.width;
      const occupancyChanged =
        changes.maxOccupancy !== undefined && changes.maxOccupancy !== before.maxOccupancy;

      if ((widthChanged || occupancyChanged) && (await seatTypes.hasSeats(code))) {
        throw new SeatTypeException(
          'SEAT_TYPE.IN_USE',
          'Cannot change width or maxOccupancy while seats use this seat type',
          widthChanged ? 'width' : 'maxOccupancy',
        );
      }

      const after = await seatTypes.update(code, changes);
      const diff = diffChanges(before, after, SEAT_TYPE_EDITABLE_FIELDS);
      if (Object.keys(diff).length) {
        await this.audit.record(tx, {
          ...actor,
          action: 'seat_type.update',
          targetType: 'seat_type',
          targetKey: code,
          changes: diff,
        });
      }
      return after;
    });
  }

  /**
   * Only seat types unused by both room layout seats and price lists can be deleted.
   * Both constraints are enforced by Postgres ON DELETE RESTRICT and mapped to SEAT_TYPE.IN_USE.
   */
  delete(code: string, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const seatTypes = this.seatTypes.with(tx);
      const seatType = await seatTypes.lockByCode(code);
      if (!seatType) throw notFound();

      await seatTypes.delete(code);
      await this.audit.record(tx, {
        ...actor,
        action: 'seat_type.delete',
        targetType: 'seat_type',
        targetKey: code,
        changes: diffChanges<Partial<SeatType>>(seatType, {}, SEAT_TYPE_EDITABLE_FIELDS),
      });
    });
  }
}

function notFound() {
  return new SeatTypeException('SEAT_TYPE.NOT_FOUND', 'Seat type not found');
}
