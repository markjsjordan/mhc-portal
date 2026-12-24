import { describe, expect, it } from 'vitest';
import { formatIsoDate, getStartOfWeek } from '../StaffAvailabilityPage.js';
import {
  DEFAULT_WEEK_START,
  getWeekRange,
} from '@/verticals/scheduling-visits/utils/week-load.js';

describe('SCH-05: Sunday-first week start standardization', () => {
  it('DEFAULT_WEEK_START is 0 (Sunday)', () => {
    expect(DEFAULT_WEEK_START).toBe(0);
  });

  it('StaffAvailabilityPage getStartOfWeek returns Sunday for mid-week dates', () => {
    // Wednesday 2026-12-23 -> Sunday 2026-12-20
    expect(formatIsoDate(getStartOfWeek(new Date(2026, 11, 23)))).toBe('2026-12-20');
  });

  it('StaffAvailabilityPage getStartOfWeek keeps Sunday on the same day', () => {
    // Sunday 2026-12-20 -> Sunday 2026-12-20
    expect(formatIsoDate(getStartOfWeek(new Date(2026, 11, 20)))).toBe('2026-12-20');
  });

  it('StaffAvailabilityPage getStartOfWeek matches week-load getWeekRange start', () => {
    const startFromAvailability = formatIsoDate(getStartOfWeek(new Date(2026, 11, 26))); // Saturday
    const rangeFromWeekLoad = getWeekRange('2026-12-26', DEFAULT_WEEK_START);
    expect(startFromAvailability).toBe(rangeFromWeekLoad.weekStart);
    expect(startFromAvailability).toBe('2026-12-20');
  });
});
