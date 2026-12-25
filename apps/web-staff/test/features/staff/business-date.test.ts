import { describe, expect, it } from 'vitest';
import { businessToday } from '@/features/staff/business-date';

describe('businessToday', () => {
  it('starts a new business day at 05:00 Vietnam time', () => {
    expect(businessToday(new Date('2026-12-20T04:59:59+07:00'))).toBe('2026-12-19');
    expect(businessToday(new Date('2026-12-20T05:00:00+07:00'))).toBe('2026-12-20');
  });
});
