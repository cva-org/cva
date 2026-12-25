import type { Metadata } from 'next';
import { PriceListEditorPage } from '@/features/pricing/price-list-editor-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Price list' };

export default function PricingDetailRoute() {
  return (
    <RequireAuth permission="price-lists:manage">
      <PriceListEditorPage />
    </RequireAuth>
  );
}
