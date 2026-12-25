export type SearchParams = Record<string, string | string[] | undefined>;

/** Turns the `searchParams` of a page into the shape the URL parsers read. */
export function toUrlSearchParams(params: SearchParams): URLSearchParams {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of [value].flat()) if (item !== undefined) result.append(key, item);
  }
  return result;
}
