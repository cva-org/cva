import { BadgeDollarSignIcon } from 'lucide-react';
import type { AdminModule, AdminRoute } from '@/features/admin/admin-module';

export const pricingModule: AdminModule = {
  path: 'pricing',
  label: 'Pricing',
  description: 'Manage price lists and preview screening prices.',
  icon: BadgeDollarSignIcon,
  permission: 'price-lists:manage',
};

export const priceListNewRoute: AdminRoute = {
  path: 'pricing/new',
  label: 'New price list',
  permission: 'price-lists:manage',
};

export const priceListDetailRoute: AdminRoute = {
  path: 'pricing/:id',
  label: 'Price list',
  permission: 'price-lists:manage',
};
