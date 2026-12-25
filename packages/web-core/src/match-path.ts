export type PathMatch = { params: Record<string, string>; pathname: string };

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** Matches `/movies/:id` against a path; with `end: false` a longer path matches too. */
export function matchPath(
  pattern: string | { path: string; end?: boolean },
  pathname: string,
): PathMatch | null {
  const { path, end = true } = typeof pattern === 'string' ? { path: pattern } : pattern;
  const expected = path.split('/').filter(Boolean);
  const actual = pathname.split('/').filter(Boolean);
  if (actual.length < expected.length || (end && actual.length !== expected.length)) return null;

  const params: Record<string, string> = {};
  for (const [index, segment] of expected.entries()) {
    if (segment.startsWith(':')) params[segment.slice(1)] = decode(actual[index]);
    else if (segment.toLowerCase() !== actual[index].toLowerCase()) return null;
  }
  return { params, pathname: `/${actual.slice(0, expected.length).join('/')}` };
}
