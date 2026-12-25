const TIME_ZONE = 'Asia/Ho_Chi_Minh';
/** Business days run 05:00→05:00 Vietnam time. */
const CUTOFF_MS = 5 * 60 * 60 * 1000;

const vietnamDate = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Vietnam business date (YYYY-MM-DD) of `now`; before 05:00 belongs to the previous day. */
export function businessToday(now = new Date()): string {
  const parts = vietnamDate.formatToParts(new Date(now.getTime() - CUTOFF_MS));
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
