import { COMMON_ERROR_HTTP_STATUS } from '@repo/backend';
import { AUTH_ERROR_HTTP_STATUS } from '#/modules/auth/auth.errors.js';
import {
  CINEMA_ERROR_HTTP_STATUS,
  LAYOUT_ERROR_HTTP_STATUS,
  ROOM_ERROR_HTTP_STATUS,
  SEAT_ERROR_HTTP_STATUS,
  SEAT_TYPE_ERROR_HTTP_STATUS,
} from '#/modules/cinemas/cinemas.errors.js';
import { CONCESSION_ERROR_HTTP_STATUS } from '#/modules/concessions/concessions.errors.js';
import { MOVIE_ERROR_HTTP_STATUS } from '#/modules/movies/movies.errors.js';
import { PRICING_ERROR_HTTP_STATUS } from '#/modules/pricing/pricing.errors.js';
import { SHOWTIME_ERROR_HTTP_STATUS } from '#/modules/showtimes/showtimes.errors.js';
import { USER_ERROR_HTTP_STATUS } from '#/modules/users/users.errors.js';

export const MODULE_ERROR_HTTP_STATUS = {
  ...USER_ERROR_HTTP_STATUS,
  ...CINEMA_ERROR_HTTP_STATUS,
  ...ROOM_ERROR_HTTP_STATUS,
  ...LAYOUT_ERROR_HTTP_STATUS,
  ...SEAT_TYPE_ERROR_HTTP_STATUS,
  ...SEAT_ERROR_HTTP_STATUS,
  ...CONCESSION_ERROR_HTTP_STATUS,
  ...MOVIE_ERROR_HTTP_STATUS,
  ...PRICING_ERROR_HTTP_STATUS,
  ...SHOWTIME_ERROR_HTTP_STATUS,
  ...AUTH_ERROR_HTTP_STATUS,
};

export const ERROR_CODE_HTTP_STATUS = {
  ...COMMON_ERROR_HTTP_STATUS,
  ...MODULE_ERROR_HTTP_STATUS,
};
