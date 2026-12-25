import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { constraintTransaction } from '@repo/backend/database';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { inCinemaScope, scopeToCinema } from '#/common/auth/cinema-scope.js';
import { databaseNow, type DatabaseClock } from '#/database/clock.js';
import { Database, type Tx } from '#/database/database.service.js';
import type { AuditContext, NewAuditLog, Operator } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { BatchAuditWriter } from '#/modules/audit-logs/ports/batch-audit-writer.js';
import { CatalogFilms } from './ports/catalog-films.js';
import { CatalogVenues } from './ports/catalog-venues.js';
import { LayoutVersions } from './ports/layout-versions.js';
import { SchedulePricing } from './ports/schedule-pricing.js';
import { ScheduleRooms } from './ports/schedule-rooms.js';
import { ScheduleVersions } from './ports/schedule-versions.js';
import {
  assertFuture,
  changeSalesOpenAt,
  checkSalesOpenAt,
  defaultSalesOpenAt,
  requireSchedule,
  scheduleConflicts,
  scheduleTimes,
} from './schedule.policy.js';
import { readShowtimeLabels, requiredLabel } from './showtime-labels.js';
import {
  ScreeningFailures,
  ShowtimeException,
  orderedRows,
  singleScreening,
} from './showtimes.errors.js';
import type { ListShowtimesParams, Showtime } from './showtimes.model.js';
import { ShowtimesRepository, type ShowtimeDraft } from './showtimes.repository.js';

type CreateDraft = Pick<Showtime, 'roomId' | 'movieVersionId' | 'startAt' | 'salesOpenAt'> & {
  prerollMinutes?: number;
};
/** Fields a draft edit may send; the rest is derived again from the room and version. */
export type DraftChanges = Partial<
  Pick<Showtime, 'roomId' | 'movieVersionId' | 'startAt' | 'prerollMinutes' | 'salesOpenAt'>
>;

type ScheduleChange =
  | { action: 'showtime.create'; after: Showtime }
  | { action: 'showtime.delete'; before: Showtime }
  | { action: 'showtime.publish' | 'showtime.update'; before: Showtime; after: Showtime };

const draftWriter = (field: string) =>
  constraintTransaction(
    {
      '23505': {
        showtimes_cinema_version_start_key: [
          'SHOWTIME.DUPLICATE_START',
          'Movie version already starts at this cinema at this time',
          field,
        ],
      },
      '23P01': {
        showtimes_room_overlap: [
          'SHOWTIME.SCHEDULE_CONFLICT',
          'Room is occupied during this time',
          field,
        ],
      },
    },
    ShowtimeException,
  );

const writeDraft = draftWriter('startAt');
const writeBatch = draftWriter('items');
const writeOneItem = draftWriter('items.0.startAt');

@Injectable()
export class ShowtimesService {
  /** Tests replace it to stand on a time boundary. */
  clock: DatabaseClock = databaseNow;

  constructor(
    private readonly db: Database,
    private readonly repo: ShowtimesRepository,
    private readonly rooms: ScheduleRooms,
    private readonly versions: ScheduleVersions,
    private readonly pricing: SchedulePricing,
    private readonly venues: CatalogVenues,
    private readonly films: CatalogFilms,
    private readonly layouts: LayoutVersions,
    private readonly audit: BatchAuditWriter,
  ) {}

  /** One snapshot for the page and its labels; a manager sees only their cinema. */
  async list(query: ListShowtimesParams, auth: AuthContext) {
    const scope = scopeToCinema(auth);
    const result = await this.db.readSnapshot(async (tx) => {
      const page = await this.repo.list(tx, query, scope);
      return { ...page, items: await this.withLabels(tx, page.items) };
    });
    return { page: result, now: await this.clock(this.db.client) };
  }

  /** Another cinema's screening is the same 404 as a missing one. */
  async get(id: string, auth: AuthContext) {
    const result = await this.db.readSnapshot(async (tx) => {
      const show = await this.repo.findById(tx, id);
      if (!show || !inCinemaScope(auth, show.cinemaId)) throw notFound();
      const [item] = await this.withLabels(tx, [show]);
      return item!;
    });
    return { item: result, now: await this.clock(this.db.client) };
  }

  private async lockScoped(tx: Tx, id: string, auth: AuthContext) {
    const show = await this.repo.lockById(tx, id, scopeToCinema(auth));
    if (!show) throw notFound();
    return show;
  }

  private async resolveSchedule(
    tx: Tx,
    { roomId, movieVersionId }: Pick<Showtime, 'roomId' | 'movieVersionId'>,
    auth: AuthContext,
  ) {
    const { rooms, versions } = await this.resources(tx, [{ roomId, movieVersionId }], auth);
    const room = rooms.get(roomId);
    if (!room) throw new ShowtimeException('SHOWTIME.ROOM_NOT_FOUND', 'Room not found');
    return requireSchedule(room, versions.get(movieVersionId));
  }

  private async checkDraft(tx: Tx, draft: ShowtimeDraft, id?: string) {
    const saved = await this.repo.conflicts(tx, [draft], id);
    assertFuture(draft.startAt, await this.clock(tx));
    const error = scheduleConflicts([draft], saved).get(0);
    if (error) throw error;
  }

  async create(input: CreateDraft, operator: Operator) {
    const show = await singleScreening(this.createMany([input], operator));
    return { show, now: await this.clock(this.db.client) };
  }

  createMany(inputs: CreateDraft[], { auth, actor }: Operator) {
    // A constraint failure identifies the statement, not the offending row.
    const write = inputs.length === 1 ? writeOneItem : writeBatch;
    return write(this.db, async (tx) => {
      const failures = new ScreeningFailures();
      const { rooms, versions } = await this.resources(tx, inputs, auth);
      const now = await this.clock(tx);
      const valid = inputs.flatMap((input, index) => {
        try {
          const { roomId, movieVersionId, startAt, prerollMinutes } = input;
          const room = rooms.get(roomId);
          if (!room) throw new ShowtimeException('SHOWTIME.ROOM_NOT_FOUND', 'Room not found');
          const { cinemaId, layoutId, movieId, durationMinutes } = requireSchedule(
            room,
            versions.get(movieVersionId),
          );
          const draft = {
            id: randomUUID(),
            roomId,
            movieVersionId,
            cinemaId,
            layoutId,
            movieId,
            durationMinutes,
            ...scheduleTimes(startAt, durationMinutes, now, prerollMinutes),
            salesOpenAt: checkSalesOpenAt(input.salesOpenAt, startAt),
          };
          return [{ index, draft }];
        } catch (error) {
          failures.add(index, error);
          return [];
        }
      });
      const drafts = valid.map((v) => v.draft);
      if (drafts.length) {
        const conflicts = scheduleConflicts(drafts, await this.repo.conflicts(tx, drafts));
        const lockedNow = await this.clock(tx);
        valid.forEach(({ draft, index }, i) => {
          try {
            assertFuture(draft.startAt, lockedNow);
            if (conflicts.has(i)) failures.add(index, conflicts.get(i));
          } catch (error) {
            failures.add(index, error);
          }
        });
      }
      failures.check();
      const shows = orderedRows(
        drafts.map((d) => d.id),
        await this.repo.createMany(tx, drafts),
        failures,
        lateStart(),
      );
      await this.audit.recordMany(
        tx,
        shows.map((after) => this.auditLog(actor, { action: 'showtime.create', after })),
      );
      return shows;
    });
  }

  private async resources(
    tx: Tx,
    inputs: Pick<Showtime, 'roomId' | 'movieVersionId'>[],
    auth: AuthContext,
  ) {
    const rooms = await this.rooms.lockRooms(
      tx,
      [...new Set(inputs.map((i) => i.roomId))],
      scopeToCinema(auth),
    );
    const versions = await this.versions.lockVersions(tx, [
      ...new Set(inputs.filter((i) => rooms.has(i.roomId)).map((i) => i.movieVersionId)),
    ]);
    return { rooms, versions };
  }

  async publish(id: string, operator: Operator) {
    const show = await singleScreening(this.publishMany([id], operator));
    return { show, now: await this.clock(this.db.client) };
  }

  publishMany(ids: string[], { auth, actor }: Operator) {
    return this.db.transaction(async (tx) => {
      const scope = scopeToCinema(auth);
      const failures = new ScreeningFailures(ids);
      const initial = await this.repo.byIds(tx, ids, scope);
      failures.requireIds(initial);
      const { rooms, versions } = await this.resources(
        tx,
        [...initial.values()].filter((s) => s.status === 'draft'),
        auth,
      );
      const locked = await this.repo.byIds(tx, ids, scope, true);
      failures.requireIds(locked);
      const now = await this.clock(tx);
      const valid = ids.flatMap((id, index) => {
        try {
          const before = initial.get(id)!;
          const show = locked.get(id)!;
          if (before.status !== 'draft')
            throw new ShowtimeException('SHOWTIME.INVALID_STATUS', 'Only drafts can be published');
          if (
            show.status !== 'draft' ||
            before.roomId !== show.roomId ||
            before.movieVersionId !== show.movieVersionId ||
            before.startAt.getTime() !== show.startAt.getTime() ||
            before.prerollMinutes !== show.prerollMinutes ||
            before.salesOpenAt?.getTime() !== show.salesOpenAt?.getTime()
          )
            throw new ShowtimeException(
              'SHOWTIME.INVALID_STATUS',
              'The draft changed. Reload it before publishing',
            );
          const room = rooms.get(show.roomId);
          if (!room) throw new ShowtimeException('SHOWTIME.ROOM_NOT_FOUND', 'Room not found');
          const { layoutId, dimension, experience } = requireSchedule(
            room,
            versions.get(show.movieVersionId),
          );
          assertFuture(show.startAt, now);
          const { cinemaId, showDate } = show;
          return [
            {
              index,
              id,
              layoutId,
              dimension,
              experience,
              cinemaId,
              showDate,
              salesOpenAt: show.salesOpenAt ?? defaultSalesOpenAt(showDate),
            },
          ];
        } catch (error) {
          failures.add(index, error);
          return [];
        }
      });
      if (valid.length) {
        const layouts = [...new Set(valid.map((v) => v.layoutId))];
        const covered = await this.pricing.coversMany(tx, valid, () =>
          this.rooms.seatTypesByLayout(tx, layouts, false),
        );
        const checked = await this.clock(tx);
        for (const { index, id } of valid) {
          if (!covered.has(id))
            failures.add(
              index,
              new ShowtimeException(
                'SHOWTIME.MISSING_PRICE',
                'Every active seat type needs a price for the business date',
              ),
            );
          else if (locked.get(id)!.startAt <= checked) failures.add(index, lateStart());
        }
      }
      failures.check();
      const shows = orderedRows(ids, await this.repo.publishMany(tx, valid), failures, lateStart());
      await this.audit.recordMany(
        tx,
        shows.map((after) =>
          this.auditLog(actor, {
            action: 'showtime.publish',
            before: locked.get(after.id)!,
            after,
          }),
        ),
      );
      return shows;
    });
  }

  async changeSalesWindow(id: string, open: Date | null, { auth, actor }: Operator) {
    const result = await this.db.transaction(async (tx) => {
      const show = await this.lockScoped(tx, id, auth);
      const now = await this.clock(tx);
      const next = changeSalesOpenAt(show, open, now);
      if (next?.getTime() === show.salesOpenAt?.getTime()) return show;
      const updated = await this.repo.changeSalesWindow(tx, id, next);
      if (!updated)
        throw new ShowtimeException('SHOWTIME.SALES_LOCKED', 'Sales have already opened');
      await this.audit.recordMany(tx, [
        this.auditLog(actor, { action: 'showtime.update', before: show, after: updated }),
      ]);
      return updated;
    });
    return { show: result, now: await this.clock(this.db.client) };
  }

  /**
   * Edits a draft with the same rules as scheduling it: lock the room and version first, then the
   * screening, and derive every time from the current movie duration. Published screenings are
   * cancelled instead.
   */
  async updateDraft(id: string, changes: DraftChanges, { auth, actor }: Operator) {
    const result = await writeDraft(this.db, async (tx) => {
      const initial = await this.repo.findById(tx, id);
      if (!initial || !inCinemaScope(auth, initial.cinemaId)) throw notFound();
      if (initial.status !== 'draft') throw notDraft();
      const roomId = changes.roomId ?? initial.roomId;
      const movieVersionId = changes.movieVersionId ?? initial.movieVersionId;
      const { cinemaId, layoutId, movieId, durationMinutes } = await this.resolveSchedule(
        tx,
        { roomId, movieVersionId },
        auth,
      );
      const show = await this.lockScoped(tx, id, auth);
      if (show.status !== 'draft') throw notDraft();
      if (show.roomId !== initial.roomId || show.movieVersionId !== initial.movieVersionId)
        throw new ShowtimeException(
          'SHOWTIME.INVALID_STATUS',
          'The draft changed. Reload it before editing',
        );
      const startAt = changes.startAt ?? show.startAt;
      const times = scheduleTimes(
        startAt,
        durationMinutes,
        await this.clock(tx),
        changes.prerollMinutes ?? show.prerollMinutes,
      );
      const salesOpenAt =
        changes.salesOpenAt === undefined ? show.salesOpenAt : changes.salesOpenAt;
      const draft = {
        ...times,
        roomId,
        movieVersionId,
        cinemaId,
        layoutId,
        movieId,
        durationMinutes,
        salesOpenAt: checkSalesOpenAt(salesOpenAt, startAt),
      };
      await this.checkDraft(tx, draft, id);
      const updated = await this.repo.updateDraft(tx, id, draft);
      await this.audit.recordMany(tx, [
        this.auditLog(actor, { action: 'showtime.update', before: show, after: updated }),
      ]);
      return updated;
    });
    return { show: result, now: await this.clock(this.db.client) };
  }

  /** Only drafts; nothing can reference a screening before it is published. */
  async deleteDraft(id: string, operator: Operator) {
    await singleScreening(this.deleteDrafts([id], operator));
  }

  deleteDrafts(ids: string[], { auth, actor }: Operator) {
    return this.db.transaction(async (tx) => {
      const failures = new ScreeningFailures(ids);
      const locked = await this.repo.byIds(tx, ids, scopeToCinema(auth), true);
      failures.requireIds(locked);
      ids.forEach((id, i) => {
        if (locked.get(id)!.status !== 'draft') failures.add(i, notDraft());
      });
      failures.check();
      const shows = orderedRows(ids, await this.repo.deleteDrafts(tx, ids), failures, notDraft());
      await this.audit.recordMany(
        tx,
        shows.map((before) => this.auditLog(actor, { action: 'showtime.delete', before })),
      );
      return shows;
    });
  }

  private async withLabels(tx: Tx, shows: Showtime[]) {
    if (!shows.length) return [];
    const { venues, films } = await readShowtimeLabels(tx, shows, {
      venues: this.venues,
      films: this.films,
    });
    const layouts = await this.layouts.layoutVersions(tx, [
      ...new Set(shows.map((show) => show.layoutId)),
    ]);
    return shows.map((show) => ({
      show,
      venue: requiredLabel(venues, show.roomId, 'room', show.id),
      film: requiredLabel(films, show.movieVersionId, 'version', show.id),
      layoutVersion: requiredLabel(layouts, show.layoutId, 'layout', show.id),
    }));
  }

  private auditLog(actor: AuditContext, change: ScheduleChange): NewAuditLog {
    const target = change.action === 'showtime.delete' ? change.before : change.after;
    const before = 'before' in change ? change.before : {};
    const after = 'after' in change ? change.after : {};
    return {
      ...actor,
      action: change.action,
      cinemaId: target.cinemaId,
      targetType: 'showtime',
      targetId: target.id,
      changes: diffChanges<Partial<Showtime>>(before, after, [
        'status',
        'roomId',
        'layoutId',
        'movieId',
        'movieVersionId',
        'startAt',
        'durationMinutes',
        'prerollMinutes',
        'endAt',
        'blockedUntil',
        'salesOpenAt',
        'salesCloseAt',
        'publishedAt',
      ]),
    };
  }
}

function lateStart() {
  return new ShowtimeException('SHOWTIME.INVALID_TIME', 'Screening has already started', 'startAt');
}

function notFound() {
  return new ShowtimeException('SHOWTIME.NOT_FOUND', 'Screening not found');
}

function notDraft() {
  return new ShowtimeException(
    'SHOWTIME.INVALID_STATUS',
    'Only drafts can be edited or deleted; cancel a published screening instead',
  );
}
