import { COMMON_ERROR_CODE } from '@repo/contracts';
import { setErrorFormatter } from '@repo/ui/lib/error-message';
import { ApiError } from './api-client';

// User-facing text per API error code (docs/architecture/api-contract.md).
// Modules add their codes here, for example 'USER.NOT_FOUND'.
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
  [COMMON_ERROR_CODE.VALIDATION]: 'Some fields are invalid.',
  [COMMON_ERROR_CODE.UNAUTHORIZED]: 'Please sign in to continue.',
  [COMMON_ERROR_CODE.FORBIDDEN]: 'You do not have permission to do this.',
  [COMMON_ERROR_CODE.NOT_FOUND]: 'We could not find what you were looking for.',
  [COMMON_ERROR_CODE.CONFLICT]: 'This was changed by someone else. Reload and try again.',
  [COMMON_ERROR_CODE.PAYLOAD_TOO_LARGE]: 'The data you sent is too large.',
  [COMMON_ERROR_CODE.TOO_MANY_REQUESTS]: 'Too many requests. Wait a moment and try again.',
  [COMMON_ERROR_CODE.SERVICE_UNAVAILABLE]:
    'The service is temporarily unavailable. Please try again later.',
  [COMMON_ERROR_CODE.GATEWAY_TIMEOUT]: 'The request timed out. Please try again.',
  [COMMON_ERROR_CODE.TIMEOUT]: 'The request timed out. Please try again.',
  'AUTH.OTP_INVALID': 'The code is invalid or expired. Please try again.',
  'AUTH.OTP_ATTEMPTS_EXCEEDED': 'Too many incorrect attempts. Request a new code and try again.',
  'AUTH.INVALID_CREDENTIALS': 'Incorrect email or password.',
  'AUTH.ACCOUNT_BANNED': 'This account has been locked. Contact support for help.',
  'AUTH.EMAIL_NOT_VERIFIED': 'Verify your email to continue.',
  'USER.NOT_FOUND': 'This user could not be found.',
  'USER.EMAIL_TAKEN': 'This email is already registered. Sign in instead.',
  'USER.EMAIL_UNCHANGED': 'New email must be different from your current email.',
  'USER.INVALID_CINEMA':
    'Staff and manager accounts must be assigned to a cinema; admin and customer accounts cannot have one.',
  'USER.CINEMA_NOT_FOUND': 'The selected cinema does not exist or is closed.',
  'USER.CANNOT_CHANGE_OWN_ROLE': 'You cannot change your own role.',
  'USER.CANNOT_BAN_SELF': 'You cannot ban your own account.',
  'USER.ALREADY_BANNED': 'This user is already banned.',
  'USER.ALREADY_ACTIVE': 'This user is already active.',
  'USER.LAST_ADMIN': 'At least one active admin account must remain.',
  'AUTH.OTP_RESEND_TOO_SOON': 'A code was sent recently. Wait a moment and try again.',
  'AUTH.GOOGLE_TOKEN_INVALID': 'Google sign-in failed. Please try again.',
  'AUTH.GOOGLE_EMAIL_NOT_VERIFIED': 'Your Google email is not verified.',
  'SEAT_TYPE.CODE_TAKEN': 'This seat type code is already in use.',
  'SEAT_TYPE.IN_USE':
    'This seat type is used by room layouts or price lists and cannot be changed or deleted.',
  'SEAT_TYPE.NOT_FOUND': 'This seat type no longer exists. The list was refreshed.',
  'ROOM.NOT_FOUND': 'This room no longer exists or is outside your assigned scope.',
  'ROOM.CODE_TAKEN': 'This cinema already has a room with that code.',
  'ROOM.IN_USE': "Layouts or screenings reference this room, so it can't be deleted.",
  'ROOM.SCHEDULED':
    "This room has running or upcoming screenings, so it can't be deactivated or closed.",
  'ROOM.CLOSED': 'This operation is not allowed because the room or its cinema is closed.',
  'ROOM.INVALID_STATUS_TRANSITION': 'That status change is not allowed for this room.',
  'ROOM.NOT_DRAFT': 'Only draft rooms can be deleted.',
  'ROOM.NO_PUBLISHED_LAYOUT': 'Publish a seat layout before activating this room.',
  'ROOM.EMPTY_LAYOUT': 'The published layout has no active seats.',
  'LAYOUT.ROOM_NOT_FOUND': 'This room no longer exists.',
  'LAYOUT.DRAFT_NOT_FOUND': 'This layout draft no longer exists.',
  'LAYOUT.CHANGED': 'This layout draft was changed elsewhere. Reload it to continue.',
  'LAYOUT.INVALID_GRID': 'The grid dimensions are invalid.',
  'LAYOUT.CLOSED': 'This room or cinema is closed. The layout is read-only.',
  'LAYOUT.INVALID_SEAT': 'A seat is invalid or overlaps another seat.',
  'LAYOUT.EMPTY': 'An empty layout cannot be published. Add at least one seat.',
  'LAYOUT.DRAFT_EXISTS': 'A layout draft already exists for this room.',
  'LAYOUT.NOT_FOUND': 'This layout no longer exists.',
  'AUTH.CURRENT_PASSWORD_INVALID': 'Current password is incorrect.',
  'AUTH.PASSWORD_UNCHANGED': 'New password must be different from your current password.',
  'AUTH.PASSWORD_NOT_SET':
    'This account does not have a password yet. Use Forgot password to set one.',
  'AUTH.SESSION_NOT_FOUND': 'This device session was already signed out.',
  'AUTH.CANNOT_REVOKE_CURRENT_SESSION': 'Use Sign out to end your current session.',
  'CINEMA.NOT_FOUND': 'This cinema no longer exists or is outside your assigned scope.',
  'CINEMA.SLUG_TAKEN': 'This slug is already in use by another cinema.',
  'CINEMA.IN_USE':
    'This cinema cannot be closed or deleted while rooms, assigned employees, screenings or related records still reference it.',
  'CINEMA.SCHEDULED':
    'Cancel or finish running and upcoming screenings before deactivating or closing this cinema.',
  'CINEMA.CLOSED': 'Closed cinemas are read-only and cannot be modified.',
  'CINEMA.INVALID_STATUS_TRANSITION':
    'This status change is not allowed from the current cinema status.',
  'CINEMA.NOT_DRAFT': 'Only draft cinemas can be deleted.',
  'CONCESSION.NOT_FOUND': 'This concession no longer exists.',
  'CONCESSION.CODE_TAKEN': 'This concession code is already in use.',
  'CONCESSION.IN_USE':
    'This concession is referenced by cinema offerings or orders and cannot be deleted.',
  'CONCESSION.CINEMA_CLOSED':
    'This cinema is closed and its concession offerings cannot be modified.',
  'MOVIE.NOT_FOUND': 'This movie no longer exists.',
  'MOVIE.SLUG_TAKEN': 'This slug is already in use by another movie.',
  'MOVIE.TMDB_TAKEN': 'A movie with this TMDB ID already exists.',
  'MOVIE.INCOMPLETE':
    'Complete the required publishing fields and keep an active version before publishing.',
  'MOVIE.NOT_DRAFT': 'Only draft movies can be deleted. Archive published movies instead.',
  'MOVIE.NOT_PUBLISHED': 'Only published movies can be archived.',
  'MOVIE.IN_USE': 'This movie cannot be deleted while versions or screenings still reference it.',
  'MOVIE_VERSION.NOT_FOUND': 'This movie version no longer exists.',
  'MOVIE_VERSION.DUPLICATE': 'This movie already has a version with the same format and languages.',
  'MOVIE_VERSION.IN_USE': 'This version is used by screenings, so it cannot be changed or removed.',
  'MOVIE_VERSION.SCHEDULED':
    "This version has running or upcoming screenings, so it can't be deactivated.",
  'MOVIE_VERSION.LAST_ACTIVE': 'A published movie must keep at least one active version.',
  'MOVIE.SCHEDULED':
    'Cancel or finish running and upcoming screenings before completing this action.',
  'SHOWTIME.NOT_FOUND': 'This screening does not exist or is outside your assigned scope.',
  'SHOWTIME.ROOM_NOT_FOUND': 'This room no longer exists or is outside your scope.',
  'SHOWTIME.VERSION_NOT_FOUND': 'This movie version no longer exists.',
  'SHOWTIME.DUPLICATE_START':
    'This movie version already starts at this cinema at that time. Choose another start time.',
  'SHOWTIME.SCHEDULE_CONFLICT':
    'This room is already booked at this time (including cleanup). Choose another time or room.',
  'SHOWTIME.INVALID_STATUS': 'That action is not allowed while the screening has this status.',
  'SHOWTIME.SALES_LOCKED': 'Sales already opened. The opening time can no longer be changed.',
  'SHOWTIME.ALREADY_STARTED': 'The screening has already started and can no longer be cancelled.',
  'SHOWTIME.HAS_BOOKINGS': 'This screening has sold or held seats and cannot be cancelled.',
  'SHOWTIME.INVALID_TIME': 'Check the date, start time and sales opening.',
  'SHOWTIME.INVALID_ROOM': 'Pick an active room with a published layout and active seats.',
  'SHOWTIME.INVALID_VERSION': 'Pick an active version of a published movie.',
  'SHOWTIME.FORMAT_MISMATCH': 'This room does not support the selected format (experience or 3D).',
  'SHOWTIME.MISSING_PRICE':
    'No base price covers this screening. Set up a price list before publishing.',
  'PRICING.NO_MATCH':
    'No base price matches this screening. Publishing will fail until a price list covers it.',
  'PRICE_LIST.NOT_FOUND': 'This price list no longer exists.',
  'PRICE_LIST.CINEMA_NOT_FOUND': 'This cinema no longer exists.',
  'PRICE_LIST.SEAT_TYPE_NOT_FOUND': 'One or more seat types are unknown.',
  'PRICE_LIST.INVALID_DATES': 'Check the start and end dates.',
  'PRICE_LIST.OVERLAP': 'Another active price list for this scope covers some of these dates.',
  'PRICE_LIST.IN_USE':
    'An on-sale published screening would lose a base price. Keep the prices or change the dates instead.',
};

const FALLBACK = 'Something went wrong. Please try again.';

/** Message to show the user for any error thrown by a query or mutation. */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (
      (error.status === 429 || error.code === COMMON_ERROR_CODE.TOO_MANY_REQUESTS) &&
      error.retryAfterSeconds !== undefined
    ) {
      const unit = error.retryAfterSeconds === 1 ? 'second' : 'seconds';
      return `Too many requests. Try again in ${error.retryAfterSeconds} ${unit}.`;
    }
    if (error.code in MESSAGES) return MESSAGES[error.code];
    return FALLBACK;
  }
  return FALLBACK;
}

// Lets @repo/ui components such as DataTable show the same texts.
setErrorFormatter(getErrorMessage);

/** Field errors of a VALIDATION response as `{ field: message }`, ready for a form. */
export function toFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};

  const fields: Record<string, string> = {};
  for (const detail of error.errors) {
    if (detail.field && !(detail.field in fields)) fields[detail.field] = detail.message;
  }
  return fields;
}
