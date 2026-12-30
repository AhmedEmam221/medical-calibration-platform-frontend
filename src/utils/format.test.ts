import { expect, it, vi } from 'vitest';
import { todayIso, validationToday } from './format';

it('uses the UTC date for Laravel limits around midnight and the local date for demo forms', () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-31T00:30:00+02:00'));
    expect(validationToday(false)).toBe('2026-12-30');
    expect(validationToday(true)).toBe(todayIso());
    vi.setSystemTime(new Date('2026-12-31T21:30:00-05:00'));
    expect(validationToday(false)).toBe('2027-01-01');
  } finally {
    vi.useRealTimers();
  }
});
