import type { Permission, Role } from '@repo/contracts';
import type { LucideIcon } from 'lucide-react';

export type AdminModule = {
  /** Path from the site root, without a leading slash, e.g. 'seat-types'. */
  path: string;
  /** Sidebar and overview label. */
  label: string;
  /** One line for the overview card. */
  description: string;
  icon: LucideIcon;
  /** Read permission that grants the page. */
  permission: Permission;
  /** Optional role allow-list on top of `permission` (e.g. manager/admin only). */
  roles?: readonly Role[];
};

/** A guarded page without a sidebar or overview entry, e.g. a detail editor. */
export type AdminRoute = {
  /** Path with `:param` segments, e.g. 'movies/:id'. */
  path: string;
  /** Topbar title. */
  label: string;
  permission: Permission;
  /** Optional role allow-list on top of `permission`. */
  roles?: readonly Role[];
};
