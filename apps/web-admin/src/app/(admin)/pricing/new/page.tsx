import type { Metadata } from 'next';
import { PriceListEditorPage } from '@/features/pricing/price-list-editor-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'New price list' };

export default function PricingNewRoute() {
  return (
    <RequireAuth permission="price-lists:manage">
      <PriceListEditorPage />
    </RequireAuth>
  );
}
