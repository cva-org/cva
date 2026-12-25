'use client';

import type { ShowtimeSchedule } from '@/api/generated/model';
import { useSearchParams } from '@repo/web-core/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '@repo/ui/data-table';
import { Input } from '@repo/ui/input';
import { Label } from '@repo/ui/label';
import { useAllShowtimes } from '@/features/staff/staff.queries';
import { businessToday } from '@/features/staff/business-date';
import { useWorkingCinema } from '@/features/staff/use-working-cinema';
import { NoCinemaAssigned, WorkingCinemaSelect } from '@/features/staff/working-cinema';
import { cn } from '@repo/ui/lib/cn';
import { isCalendarDate } from '@repo/web-core/calendar-date';
import { formatTime } from '@repo/web-core/format';

const SHOWTIMES_PAGE_SIZE = 10;

const STATUS_STYLES: Record<ShowtimeSchedule['status'], { label: string; className: string }> = {
  draft: {
    label: 'Draft',
    className: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
  },
  published: {
    label: 'Published',
    className: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'border-border bg-white/5 text-muted-foreground line-through',
  },
};

const columns: ColumnDef<ShowtimeSchedule>[] = [
  {
    accessorKey: 'startAt',
    header: 'Time',
    cell: ({ row }) => formatTime(row.original.startAt),
  },
  {
    accessorKey: 'movie',
    header: 'Movie',
    cell: ({ row }) => row.original.movie.title,
  },
  {
    accessorKey: 'room',
    header: 'Room',
    cell: ({ row }) => row.original.room.name,
  },
  {
    accessorKey: 'status',
    header: 'Status',
    cell: ({ row }) => {
      const cfg = STATUS_STYLES[row.original.status];
      return (
        <span
          className={cn(
            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
            cfg.className,
          )}
        >
          {cfg.label}
        </span>
      );
    },
  },
];

export function StaffShowtimesPage() {
  const { working, cinemaId } = useWorkingCinema();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateParam = searchParams.get('date');
  const date = dateParam && isCalendarDate(dateParam) ? dateParam : businessToday();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const showtimesQuery = useAllShowtimes(
    { from: date, to: date, cinemaId: cinemaId ?? undefined },
    !!cinemaId,
  );
  const showtimes = (showtimesQuery.data ?? [])
    .filter((s) => s.status === 'published' || s.status === 'cancelled')
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const pageCount = Math.max(1, Math.ceil(showtimes.length / SHOWTIMES_PAGE_SIZE));
  const pageIndex = showtimesQuery.data ? Math.min(page - 1, pageCount - 1) : page - 1;

  const setDate = (value: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('date', value || businessToday());
        next.delete('page');
        return next;
      },
      { replace: true },
    );
  };

  const setPage = (nextPage: number) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextPage <= 1) next.delete('page');
        else next.set('page', String(nextPage));
        return next;
      },
      { replace: true },
    );
  };

  return (
    <div className="grid gap-4">
      <h1 className="sr-only">Showtimes</h1>
      <div className="flex flex-wrap items-end gap-3">
        <WorkingCinemaSelect />
        <div className="grid gap-1.5">
          <Label htmlFor="showtime-date">Date</Label>
          <Input
            id="showtime-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-44"
          />
        </div>
      </div>

      {working.mode === 'missing' ? (
        <NoCinemaAssigned />
      ) : !cinemaId ? (
        <p className="text-sm text-muted-foreground">Select a working cinema to list showtimes.</p>
      ) : (
        <DataTable
          columns={columns}
          data={showtimes}
          label="Showtimes"
          isLoading={showtimesQuery.isLoading}
          error={
            showtimesQuery.isError
              ? 'Could not load showtimes. Check your connection and try again.'
              : undefined
          }
          onRetry={() => void showtimesQuery.refetch()}
          emptyMessage="No showtimes scheduled for this date."
          pageSize={SHOWTIMES_PAGE_SIZE}
          pagination={{ pageIndex, pageSize: SHOWTIMES_PAGE_SIZE }}
          onPaginationChange={(p) => setPage(p.pageIndex + 1)}
        />
      )}
    </div>
  );
}
