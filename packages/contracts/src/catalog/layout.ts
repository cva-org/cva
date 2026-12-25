export const MAX_GRID_ROWS = 30;
export const MAX_GRID_COLS = 50;
export const MAX_LAYOUT_SEATS = MAX_GRID_ROWS * MAX_GRID_COLS;

export const SEAT_STATUSES = ['active', 'inactive'] as const;
export type SeatStatus = (typeof SEAT_STATUSES)[number];

export const SEAT_AVAILABILITIES = ['available', 'held', 'sold', 'unavailable'] as const;
export type SeatAvailability = (typeof SEAT_AVAILABILITIES)[number];

/** Seat type codes are trimmed and uppercased before this check. */
export const SEAT_TYPE_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
export const SEAT_TYPE_CODE_MAX_LENGTH = 32;
