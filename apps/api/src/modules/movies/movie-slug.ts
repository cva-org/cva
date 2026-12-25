export const MOVIE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MOVIE_SLUG_MAX_LENGTH = 200;
/** `/catalog/movies/suggestions` is a route of its own. */
export const RESERVED_MOVIE_SLUG = 'suggestions';

export function isMovieSlug(slug: string): boolean {
  return (
    slug.length <= MOVIE_SLUG_MAX_LENGTH &&
    MOVIE_SLUG_PATTERN.test(slug) &&
    slug !== RESERVED_MOVIE_SLUG
  );
}
