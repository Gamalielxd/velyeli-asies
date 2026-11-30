import {
  dateKey,
  daysSince,
  formatDuration,
  formatHours,
  monthName,
  nextAnniversary,
  parseDateKey,
  toDateTimeLocal,
  weekdayLabels,
} from './date.utils';

describe('date.utils', () => {
  it('formats durations as HH:MM:SS and guards invalid inputs', () => {
    expect(formatDuration(0)).toBe('00:00:00');
    expect(formatDuration(3661)).toBe('01:01:01');
    expect(formatDuration(-5)).toBe('00:00:00');
    expect(formatDuration(Number.NaN)).toBe('00:00:00');
  });

  it('formats hours safely from numbers, strings, or null', () => {
    expect(formatHours(2.55)).toBe('2.5 h');
    expect(formatHours('3.2')).toBe('3.2 h');
    expect(formatHours(null)).toBe('0.0 h');
  });

  it('round-trips local YYYY-MM-DD date keys', () => {
    const parsed = parseDateKey('2026-02-14');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(1);
    expect(parsed.getDate()).toBe(14);
    expect(dateKey(parsed)).toBe('2026-02-14');
  });

  it('calculates daysSince accurately and clamps future dates to 0', () => {
    const now = new Date();
    const tenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 10);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    expect(daysSince(dateKey(tenDaysAgo))).toBe(10);
    expect(daysSince(dateKey(now))).toBe(0);
    expect(daysSince(dateKey(tomorrow))).toBe(0);
    expect(daysSince(null)).toBe(0);
  });

  it('computes nextAnniversary for today and upcoming dates', () => {
    const today = new Date();
    const todayInfo = nextAnniversary(dateKey(today));
    expect(todayInfo?.isToday).toBe(true);
    expect(todayInfo?.days).toBe(0);

    expect(nextAnniversary(null)).toBeNull();
  });

  it('formats datetime-local strings and Spanish month/weekday labels', () => {
    const sample = new Date(2026, 4, 9, 8, 5);
    expect(toDateTimeLocal(sample)).toBe('2026-05-09T08:05');
    expect(monthName(2)).toBe('Febrero');
    expect(monthName(99)).toBe('');
    expect(weekdayLabels()).toEqual(['L', 'M', 'M', 'J', 'V', 'S', 'D']);
  });
});
