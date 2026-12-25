import type { Metadata } from 'next';
import { PricingPage } from '@/features/pricing/pricing-page';
import { RequireAuth } from '@repo/web-core/require-auth';

export const metadata: Metadata = { title: 'Pricing' };

export default function PricingRoute() {
  return (
    <RequireAuth permission="price-lists:manage">
      <PricingPage />
    </RequireAuth>
  );
}
