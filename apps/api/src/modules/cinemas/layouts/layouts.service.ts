import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import type { Page } from '@repo/contracts';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { inCinemaScope } from '#/common/auth/cinema-scope.js';
import { Database, type Tx } from '#/database/database.service.js';
import type { AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { LayoutException, type LayoutErrorCode } from '../cinemas.errors.js';
import { CinemasRepository } from '../cinemas.repository.js';
import { RoomsRepository } from '../rooms/rooms.repository.js';
import { SeatTypesRepository } from '../seat-types/seat-types.repository.js';
import type {
  DraftExpectation,
  DraftInput,
  Layout,
  LayoutSummary,
  ListLayoutsParams,
  RoomLayout,
} from './layouts.model.js';
import { labelSeats } from './layouts.policy.js';
import { LayoutsRepository } from './layouts.repository.js';

const CONSTRAINT_ERRORS = {
  '23505': {
    room_layouts_draft_idx: [
      'LAYOUT.DRAFT_EXISTS',
      'Room already has a layout draft. Delete or edit it before copying.',
    ],
  },
} as const satisfies ConstraintErrors<LayoutErrorCode>;

const write = constraintTransaction(CONSTRAINT_ERRORS, LayoutException);

@Injectable()
export class LayoutsService {
  constructor(
    private readonly db: Database,
    private readonly rooms: RoomsRepository,
    private readonly cinemas: CinemasRepository,
    private readonly seatTypes: SeatTypesRepository,
    private readonly audit: AuditWriter,
    private readonly layouts: LayoutsRepository,
  ) {}

  listVersions(
    roomId: string,
    query: Omit<ListLayoutsParams, 'roomId'>,
    auth: AuthContext,
  ): Promise<Page<LayoutSummary>> {
    return this.db.transaction(async (tx) => {
      const room = await this.rooms.with(tx).lockById(roomId, 'share');
      if (!room || !inCinemaScope(auth, room.cinemaId)) {
        throw new LayoutException('LAYOUT.ROOM_NOT_FOUND', 'Room not found');
      }
      return this.layouts.with(tx).listPage({ ...query, roomId });
    });
  }

  getVersion(layoutId: string, auth: AuthContext): Promise<Layout> {
    return this.db.transaction(async (tx) => {
      const repo = this.layouts.with(tx);
      const header = await repo.findHeaderById(layoutId);
      if (!header) throw new LayoutException('LAYOUT.NOT_FOUND', 'Room layout not found');
      const room = await this.rooms.with(tx).lockById(header.roomId, 'share');
      if (!room || !inCinemaScope(auth, room.cinemaId)) {
        throw new LayoutException('LAYOUT.NOT_FOUND', 'Room layout not found');
      }
      const layout = await repo.findById(header.roomId, layoutId);
      if (!layout) throw new LayoutException('LAYOUT.NOT_FOUND', 'Room layout not found');
      return layout;
    });
  }

  readDraft(roomId: string) {
    return this.db.transaction(async (tx) => {
      const room = await this.rooms.with(tx).lockById(roomId, 'share');
      if (!room) throw new LayoutException('LAYOUT.ROOM_NOT_FOUND', 'Room not found');
      const repo = this.layouts.with(tx);
      const draft = await repo.find(roomId, 'draft');
      return draft ? repo.detail(draft) : null;
    });
  }

  private async lockRoom(tx: Tx, roomId: string) {
    const initial = await this.rooms.with(tx).findById(roomId);
    if (!initial) throw new LayoutException('LAYOUT.ROOM_NOT_FOUND', 'Room not found');
    const cinema = await this.cinemas.with(tx).lockById(initial.cinemaId, 'share');
    const room = await this.rooms.with(tx).lockById(roomId, 'update');
    if (!room) throw new LayoutException('LAYOUT.ROOM_NOT_FOUND', 'Room not found');
    if (
      !cinema ||
      cinema.id !== room.cinemaId ||
      cinema.status === 'closed' ||
      room.status === 'closed'
    )
      throw new LayoutException('LAYOUT.CLOSED', 'Cinema or room is closed');
    return room;
  }

  save(roomId: string, input: DraftInput & DraftExpectation, actor: AuditContext) {
    return this.db.transaction(async (tx) => {
      const room = await this.lockRoom(tx, roomId);
      return this.saveLocked(tx, roomId, room.cinemaId, input, actor);
    });
  }

  private async saveLocked(
    tx: Tx,
    roomId: string,
    cinemaId: string,
    input: DraftInput & DraftExpectation,
    actor: AuditContext,
  ) {
    const repo = this.layouts.with(tx);
    const draft = await repo.find(roomId, 'draft');
    assertCurrentDraft(draft, input);
    const widths = await this.seatTypes.with(tx).lockWidths(input.seats.map((s) => s.seatTypeCode));
    const seats = labelSeats(input, widths);
    const previousCount = draft ? await repo.countSeats(draft.id) : null;
    const saved = await repo.save(roomId, input, seats, draft);
    await this.audit.record(tx, {
      ...actor,
      cinemaId,
      action: draft ? 'room_layout.update' : 'room_layout.create',
      targetType: 'room_layout',
      targetId: saved.id,
      changes: {
        seatCount: [previousCount, saved.seats.length],
        gridRows: [draft?.gridRows ?? null, saved.gridRows],
        gridCols: [draft?.gridCols ?? null, saved.gridCols],
      },
    });
    return saved;
  }

  publish(roomId: string, expected: DraftExpectation, actor: AuditContext) {
    return this.db.transaction(async (tx) => {
      const { cinemaId } = await this.lockRoom(tx, roomId);
      const repo = this.layouts.with(tx);
      const draft = await repo.find(roomId, 'draft');
      if (!draft) throw new LayoutException('LAYOUT.DRAFT_NOT_FOUND', 'Layout draft not found');
      assertCurrentDraft(draft, expected);
      const layout = await repo.detail(draft);
      if (!layout.seats.some((s) => s.status === 'active'))
        throw new LayoutException('LAYOUT.EMPTY', 'At least one usable seat is required');
      labelSeats(
        layout,
        await this.seatTypes.with(tx).lockWidths(layout.seats.map((s) => s.seatTypeCode)),
      );
      const { layout: result, previousId } = await repo.publish(draft);
      await this.audit.record(tx, {
        ...actor,
        cinemaId,
        action: 'room_layout.publish',
        targetType: 'room_layout',
        targetId: draft.id,
        changes: { publishedLayoutId: [previousId, draft.id] },
      });
      return result;
    });
  }

  copyDraft(roomId: string, sourceLayoutId: string, actor: AuditContext): Promise<Layout> {
    return write(this.db, async (tx) => {
      const room = await this.lockRoom(tx, roomId);
      const repo = this.layouts.with(tx);
      const existing = await repo.find(roomId, 'draft');
      if (existing) {
        throw new LayoutException(
          'LAYOUT.DRAFT_EXISTS',
          'Room already has a layout draft. Delete or edit it before copying.',
        );
      }
      const source = await repo.findById(roomId, sourceLayoutId);
      if (!source) {
        throw new LayoutException(
          'LAYOUT.NOT_FOUND',
          'Source layout not found in this room',
          'sourceLayoutId',
        );
      }
      return this.saveLocked(
        tx,
        roomId,
        room.cinemaId,
        {
          expectedDraftId: null,
          expectedUpdatedAt: null,
          gridRows: source.gridRows,
          gridCols: source.gridCols,
          seats: source.seats.map(({ x, y, seatTypeCode }) => ({ x, y, seatTypeCode })),
        },
        actor,
      );
    });
  }

  deleteDraft(roomId: string, expected: DraftExpectation, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const { cinemaId } = await this.lockRoom(tx, roomId);
      const repo = this.layouts.with(tx);
      const draft = await repo.find(roomId, 'draft');
      if (!draft) throw new LayoutException('LAYOUT.DRAFT_NOT_FOUND', 'Layout draft not found');
      assertCurrentDraft(draft, expected);
      const deletedSeats = await repo.deleteDraft(draft);
      await this.audit.record(tx, {
        ...actor,
        cinemaId,
        action: 'room_layout.delete',
        targetType: 'room_layout',
        targetId: draft.id,
        changes: {
          version: [draft.version, null],
          seatCount: [deletedSeats, null],
          gridRows: [draft.gridRows, null],
          gridCols: [draft.gridCols, null],
        },
      });
    });
  }
}

function assertCurrentDraft(draft: RoomLayout | undefined, expected: DraftExpectation) {
  if (
    (draft?.id ?? null) !== expected.expectedDraftId ||
    (draft?.updatedAt.toISOString() ?? null) !== expected.expectedUpdatedAt
  ) {
    throw new LayoutException('LAYOUT.CHANGED', 'The draft changed. Reload it before continuing.');
  }
}
