import { formatDate, formatTime } from '@repo/web-core/format';

/** ISO instant → "24/12/2026 19:00" in Vietnam time (no seconds). */
export const formatScreeningDateTime = (value: string | Date) =>
  `${formatDate(value)} ${formatTime(value)}`;
