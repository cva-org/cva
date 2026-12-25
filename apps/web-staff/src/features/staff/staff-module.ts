import type { Role } from '@repo/contracts';
import type { LucideIcon } from 'lucide-react';

export type StaffModule = {
  /** First segment of the page address, e.g. 'showtimes'. */
  path: string;
  /** Sidebar + overview label. */
  label: string;
  /** One line for the overview card. */
  description: string;
  icon: LucideIcon;
  /** Roles that see the entry and may open the page. */
  roles: readonly Role[];
};
