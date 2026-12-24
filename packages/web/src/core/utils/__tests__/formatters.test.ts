import { describe, it, expect } from 'vitest';
import {
  formatCalendarDate,
  formatDate,
  formatTime12Hour,
  formatTimeRange12Hour,
  parseDateOnly,
  toDateKey,
} from '../formatters';

describe('date-only formatters', () => {
  it('parseDateOnly constructs local calendar Date without UTC day-shift', () => {
    const fromPlain = parseDateOnly('2026-12-03');
    expect(fromPlain.getFullYear()).toBe(2026);
    expect(fromPlain.getMonth()).toBe(11);
    expect(fromPlain.getDate()).toBe(3);

    const fromIso = parseDateOnly('2026-12-03T00:00:00.000Z');
    expect(fromIso.getFullYear()).toBe(2026);
    expect(fromIso.getMonth()).toBe(11);
    expect(fromIso.getDate()).toBe(3);

    const fromDate = parseDateOnly(new Date('2026-12-03T00:00:00.000Z'));
    expect(fromDate.getFullYear()).toBe(2026);
    expect(fromDate.getMonth()).toBe(11);
    expect(fromDate.getDate()).toBe(3);
  });

  it('formatCalendarDate formats YYYY-MM-DD, ISO midnight UTC, and Date identically', () => {
    expect(formatCalendarDate('2026-12-03')).toBe('Dec 3, 2026');
    expect(formatCalendarDate('2026-12-03T00:00:00.000Z')).toBe('Dec 3, 2026');
    expect(formatCalendarDate(new Date('2026-12-03T00:00:00.000Z'))).toBe('Dec 3, 2026');

    const longOpts: Intl.DateTimeFormatOptions = {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    };
    expect(formatCalendarDate('2026-12-03', longOpts)).toBe('Thursday, Dec 3, 2026');
    expect(formatCalendarDate('2026-12-03T00:00:00.000Z', longOpts)).toBe('Thursday, Dec 3, 2026');
    expect(formatCalendarDate(null)).toBe('—');
    expect(formatCalendarDate(undefined)).toBe('—');
  });

  it('toDateKey extracts YYYY-MM-DD from string or Date', () => {
    expect(toDateKey('2026-12-03')).toBe('2026-12-03');
    expect(toDateKey('2026-12-03T00:00:00.000Z')).toBe('2026-12-03');
    expect(toDateKey(new Date('2026-12-03T00:00:00.000Z'))).toBe('2026-12-03');
  });

  it('formatDate handles plain YYYY-MM-DD without UTC day-shift', () => {
    expect(formatDate('2026-12-03')).toBe('Dec 3, 2026');
  });
});

describe('12-hour time formatters', () => {
  it('formats morning times', () => {
    expect(formatTime12Hour('09:00')).toBe('9:00 AM');
    expect(formatTime12Hour('9:05')).toBe('9:05 AM');
    expect(formatTime12Hour('09:30:00')).toBe('9:30 AM');
  });

  it('formats noon times', () => {
    expect(formatTime12Hour('12:00')).toBe('12:00 PM');
    expect(formatTime12Hour('12:45:00')).toBe('12:45 PM');
  });

  it('formats afternoon and evening times', () => {
    expect(formatTime12Hour('13:00')).toBe('1:00 PM');
    expect(formatTime12Hour('17:15:00')).toBe('5:15 PM');
    expect(formatTime12Hour('23:59')).toBe('11:59 PM');
  });

  it('formats midnight times', () => {
    expect(formatTime12Hour('00:00')).toBe('12:00 AM');
    expect(formatTime12Hour('00:15:00')).toBe('12:15 AM');
  });

  it('strips trailing seconds and normalizes already 12-hour strings', () => {
    expect(formatTime12Hour('09:00:00')).toBe('9:00 AM');
    expect(formatTime12Hour('14:30:45')).toBe('2:30 PM');
    expect(formatTime12Hour('09:00 am')).toBe('9:00 AM');
    expect(formatTime12Hour('1:30:00 pm')).toBe('1:30 PM');
  });

  it('handles null, undefined, empty, and invalid inputs gracefully', () => {
    expect(formatTime12Hour(null)).toBe('--:--');
    expect(formatTime12Hour(undefined)).toBe('--:--');
    expect(formatTime12Hour('')).toBe('--:--');
    expect(formatTime12Hour('   ')).toBe('--:--');
    expect(formatTime12Hour(undefined, 'TBD')).toBe('TBD');
    expect(formatTime12Hour('not-a-time')).toBe('not-a-time');
    expect(formatTime12Hour('25:00')).toBe('25:00');
  });

  it('formats time ranges consistently', () => {
    expect(formatTimeRange12Hour('09:00', '13:00')).toBe('9:00 AM - 1:00 PM');
    expect(formatTimeRange12Hour('09:00:00', '17:30:00')).toBe('9:00 AM - 5:30 PM');
    expect(formatTimeRange12Hour('00:00', '12:00', ' – ')).toBe('12:00 AM – 12:00 PM');
  });
});
