import type { Metadata } from 'next';
import { StaffShowtimesPage } from '@/features/staff/staff-showtimes-page';

export const metadata: Metadata = { title: 'Showtimes' };

export default function ShowtimesPage() {
  return <StaffShowtimesPage />;
}
