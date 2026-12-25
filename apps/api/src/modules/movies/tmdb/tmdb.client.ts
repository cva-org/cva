import axios, { isAxiosError, type AxiosInstance } from 'axios';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import { MovieException, type MovieErrorCode } from '../movies.errors.js';
import { TmdbMovie, TmdbSearchPage } from './tmdb.responses.js';

/** The only host the client calls; callers pass ids and search text, never URLs. */
export const TMDB_API_URL = 'https://api.themoviedb.org/3';

export const TMDB_LANGUAGES = ['vi-VN', 'en-US'] as const;
export type TmdbLanguage = (typeof TMDB_LANGUAGES)[number];

/** TMDB refuses later pages of a search. */
export const TMDB_MAX_PAGE = 500;
export const TMDB_PAGE_SIZE = 20;

export type TmdbClientOptions = {
  /** Read Access Token from the TMDB account settings. Undefined turns the client off. */
  accessToken: string | undefined;
  timeoutMs: number;
};

/** Reads movies from TMDB. Never writes anywhere. */
export class TmdbClient {
  private readonly http: AxiosInstance | undefined;

  /** `http` is for tests; it must already carry the token. */
  constructor({ accessToken, timeoutMs }: TmdbClientOptions, http?: AxiosInstance) {
    this.http =
      http ??
      (accessToken
        ? axios.create({
            baseURL: TMDB_API_URL,
            timeout: timeoutMs,
            maxRedirects: 0,
            headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
          })
        : undefined);
  }

  search(query: string, page: number, language: TmdbLanguage): Promise<TmdbSearchPage> {
    return this.get(TmdbSearchPage, '/search/movie', {
      query,
      page,
      language,
      include_adult: false,
    });
  }

  movie(tmdbId: number, language: TmdbLanguage): Promise<TmdbMovie> {
    return this.get(TmdbMovie, `/movie/${tmdbId}`, {
      language,
      append_to_response: 'credits,videos',
      // Trailers in the page language first, then English ones and those without a language.
      include_video_language: `${language.slice(0, 2)},en,null`,
    });
  }

  private async get<T extends object>(
    type: ClassConstructor<T>,
    path: string,
    params: Record<string, string | number | boolean>,
  ): Promise<T> {
    if (!this.http) {
      throw new MovieException('MOVIE_IMPORT.NOT_CONFIGURED', 'TMDB is not configured');
    }

    let data: unknown;
    try {
      // axios encodes params, so search text cannot change the path or add parameters.
      ({ data } = await this.http.get<unknown>(path, { params }));
    } catch (error) {
      throw toImportException(error);
    }

    const parsed = isRecord(data) ? plainToInstance(type, data) : undefined;
    if (!parsed || validateSync(parsed, { whitelist: true }).length) {
      throw importError('MOVIE_IMPORT.BAD_GATEWAY', 'TMDB sent an unexpected response', {
        reason: 'invalid_response',
      });
    }
    return parsed;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MESSAGES: Partial<Record<MovieErrorCode, string>> = {
  ['MOVIE_IMPORT.NOT_FOUND']: 'Movie not found on TMDB',
  ['MOVIE_IMPORT.UNAVAILABLE']: 'TMDB is unavailable, try again later',
  ['MOVIE_IMPORT.BAD_GATEWAY']: 'TMDB returned an error',
  ['MOVIE_IMPORT.TIMEOUT']: 'TMDB did not answer in time',
};

/**
 * Maps a failed call without keeping the axios error: it holds the request headers, so the
 * token would reach the error log. Only the upstream status or network code is kept.
 */
function toImportException(error: unknown): MovieException {
  if (!isAxiosError(error)) {
    return importError('MOVIE_IMPORT.UNAVAILABLE', undefined, { reason: 'unknown' });
  }

  const status = error.response?.status;
  if (status === undefined) {
    const timedOut = error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';
    return importError(timedOut ? 'MOVIE_IMPORT.TIMEOUT' : 'MOVIE_IMPORT.UNAVAILABLE', undefined, {
      reason: error.code ?? 'network',
    });
  }
  if (status === 404) return importError('MOVIE_IMPORT.NOT_FOUND', undefined, { status });
  if (status === 429 || status === 503) {
    return importError('MOVIE_IMPORT.UNAVAILABLE', undefined, { status });
  }
  // 401 means our token is wrong, 5xx and the rest are TMDB failures: neither is the caller's fault.
  return importError('MOVIE_IMPORT.BAD_GATEWAY', undefined, { status });
}

function importError(
  code: MovieErrorCode,
  message = MESSAGES[code] ?? 'TMDB request failed',
  cause: { status?: number; reason?: string },
): MovieException {
  return new MovieException(code, message, undefined, { upstream: 'tmdb', ...cause });
}
