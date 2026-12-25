/** Maps an old `/admin/...` path to the same page at the site root. */
export function fromLegacyAdminPath(pathname: string): string {
  // Collapse leading slashes so the result can never point at another host.
  return `/${pathname.replace(/^\/admin(?=\/|$)/, '').replace(/^[/\\]+/, '')}`;
}
