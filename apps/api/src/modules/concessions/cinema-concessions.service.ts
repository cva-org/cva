import { inCinemaScope } from '#/common/auth/cinema-scope.js';
import type { AuthContext } from '#/common/auth/auth-context.js';
import {
  CatalogConcessions,
  type ListPublicCinemaConcessionsParams,
  type PublicCinemaConcession,
} from '#/modules/cinemas/ports/catalog-concessions.js';
import { ConcessionCinemas } from './ports/concession-cinemas.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import type { Operator } from '#/modules/audit-logs/audit-logs.model.js';
import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import { Database } from '#/database/database.service.js';
import type { Page } from '@repo/contracts';
import { ConcessionException, type ConcessionErrorCode } from './concessions.errors.js';
import {
  CINEMA_CONCESSION_EDITABLE_FIELDS,
  type CinemaConcession,
  type CinemaConcessionOffering,
  type ListCinemaConcessionsParams,
  type UpsertCinemaConcessionInput,
} from './concessions.model.js';
import { ConcessionsRepository } from './concessions.repository.js';

const CONSTRAINT_ERRORS = {
  '23503': {
    cinema_concessions_cinema_id_fkey: ['CONCESSION.NOT_FOUND', 'Cinema not found'],
    cinema_concessions_concession_id_fkey: ['CONCESSION.NOT_FOUND', 'Concession not found'],
  },
} as const satisfies ConstraintErrors<ConcessionErrorCode>;

const write = constraintTransaction(CONSTRAINT_ERRORS, ConcessionException);

@Injectable()
export class CinemaConcessionsService implements CatalogConcessions {
  constructor(
    private readonly db: Database,
    private readonly concessions: ConcessionsRepository,
    private readonly cinemas: ConcessionCinemas,
    private readonly audit: AuditWriter,
  ) {}

  async listPublic(
    cinemaId: string,
    query: ListPublicCinemaConcessionsParams,
  ): Promise<Page<PublicCinemaConcession>> {
    const cinema = await this.cinemas.findById(cinemaId);
    if (!cinema || cinema.status !== 'active') {
      throw notFound('Cinema not found');
    }
    return this.concessions.listAvailableByCinema(this.db.client, cinemaId, query);
  }

  async list(
    cinemaId: string,
    query: ListCinemaConcessionsParams,
    auth: AuthContext,
  ): Promise<Page<CinemaConcessionOffering>> {
    if (!inCinemaScope(auth, cinemaId)) throw notFound('Cinema not found');
    const cinema = await this.cinemas.findById(cinemaId);
    if (!cinema) throw notFound('Cinema not found');

    return this.concessions.listOfferingsByCinema(this.db.client, cinemaId, query);
  }

  async get(
    cinemaId: string,
    concessionId: string,
    auth: AuthContext,
  ): Promise<CinemaConcessionOffering> {
    if (!inCinemaScope(auth, cinemaId)) throw notFound('Cinema not found');
    const cinema = await this.cinemas.findById(cinemaId);
    if (!cinema) throw notFound('Cinema not found');

    const offering = await this.concessions.findOffering(this.db.client, cinemaId, concessionId);
    if (!offering) throw notFound('Cinema concession offering not found');
    return offering;
  }

  /**
   * Idempotently creates or updates a cinema concession offering.
   * Locks parent cinema and catalog concession first in deterministic order inside the transaction.
   */
  async upsert(
    cinemaId: string,
    concessionId: string,
    input: UpsertCinemaConcessionInput,
    { auth, actor }: Operator,
  ): Promise<CinemaConcessionOffering> {
    if (!inCinemaScope(auth, cinemaId)) throw notFound('Cinema not found');
    const sanitized: UpsertCinemaConcessionInput = {
      active: input.active,
      priceOverride: input.priceOverride,
    };

    return write(this.db, async (tx) => {
      // An absent offering cannot be row-locked. Serialize PUTs on the cinema
      // before reading the previous state used to choose the audit action.
      const cinema = await this.cinemas.lockById(tx, cinemaId, 'update');
      if (!cinema) throw notFound('Cinema not found');
      if (cinema.status === 'closed') {
        throw new ConcessionException(
          'CONCESSION.CINEMA_CLOSED',
          'Closed cinemas cannot manage concession offerings',
        );
      }

      const concession = await this.concessions.lockById(tx, concessionId, 'share');
      if (!concession) throw notFound('Concession not found');

      const before = await this.concessions.lockOffering(tx, cinemaId, concessionId);
      const after = await this.concessions.upsertOffering(tx, cinemaId, concessionId, sanitized);

      const targetKey = `${cinemaId}:${concessionId}`;
      if (!before) {
        await this.audit.record(tx, {
          ...actor,
          action: 'cinema_concession.create',
          targetType: 'cinema_concession',
          targetKey,
          cinemaId,
          changes: diffChanges<Partial<CinemaConcession>>(
            {},
            after,
            CINEMA_CONCESSION_EDITABLE_FIELDS,
          ),
        });
      } else {
        const changes = diffChanges(before, after, CINEMA_CONCESSION_EDITABLE_FIELDS);
        if (Object.keys(changes).length) {
          await this.audit.record(tx, {
            ...actor,
            action: 'cinema_concession.update',
            targetType: 'cinema_concession',
            targetKey,
            cinemaId,
            changes,
          });
        }
      }

      return {
        ...after,
        type: concession.type,
        code: concession.code,
        name: concession.name,
        description: concession.description,
        imageUrl: concession.imageUrl,
        catalogPrice: concession.price,
        concessionStatus: concession.status,
        effectivePrice: after.priceOverride ?? concession.price,
      };
    });
  }

  /**
   * Removes only the cinema offering link; the catalog concession itself is preserved.
   */
  async delete(cinemaId: string, concessionId: string, { auth, actor }: Operator): Promise<void> {
    if (!inCinemaScope(auth, cinemaId)) throw notFound('Cinema not found');

    return write(this.db, async (tx) => {
      const cinema = await this.cinemas.lockById(tx, cinemaId, 'share');
      if (!cinema) throw notFound('Cinema not found');
      if (cinema.status === 'closed') {
        throw new ConcessionException(
          'CONCESSION.CINEMA_CLOSED',
          'Closed cinemas cannot manage concession offerings',
        );
      }

      const concession = await this.concessions.lockById(tx, concessionId, 'share');
      if (!concession) throw notFound('Concession not found');

      const before = await this.concessions.lockOffering(tx, cinemaId, concessionId);
      if (!before) throw notFound('Cinema concession offering not found');

      await this.concessions.deleteOffering(tx, cinemaId, concessionId);

      await this.audit.record(tx, {
        ...actor,
        action: 'cinema_concession.delete',
        targetType: 'cinema_concession',
        targetKey: `${cinemaId}:${concessionId}`,
        cinemaId,
        changes: diffChanges<Partial<CinemaConcession>>(
          before,
          {},
          CINEMA_CONCESSION_EDITABLE_FIELDS,
        ),
      });
    });
  }
}

function notFound(message: string) {
  return new ConcessionException('CONCESSION.NOT_FOUND', message);
}
