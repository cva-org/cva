import type { Metadata } from 'next';
import { Forbidden } from '@/features/public/forbidden';

export const metadata: Metadata = { title: 'Access denied', robots: { index: false } };

export default function Page() {
  return <Forbidden />;
}
