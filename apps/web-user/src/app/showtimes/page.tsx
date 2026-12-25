import type { Metadata } from 'next';
import { ShowtimesPage } from '@/features/showtimes/showtimes-page';

export const metadata: Metadata = {
  title: 'Showtimes',
  description: 'Screenings at all CVA cinemas by day, cinema and time of day.',
};

export default function Page() {
  return <ShowtimesPage />;
}
