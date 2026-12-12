import { describe, it, expect } from 'vitest';
import {
  buildAvailabilityRangeMap,
  getDayAvailability,
  getHourAvailabilityStatus,
  formatDayAvailabilityWindow,
  isDayAvailable,
  isTimeRangeAvailable,
} from '../availability-overlay.js';
import type { CaregiverAvailabilityRangeItem } from '../../services/visit-api.js';

describe('availability-overlay utilities (wdvf3ae5c8)', () => {
  const sampleItem: CaregiverAvailabilityRangeItem = {
    caregiverId: 'cg-1',
    maxHoursPerWeek: 32,
    bookedHours: 24,
    overtimeRisk: false,
    complianceStatus: 'COMPLIANT',
    days: {
      '2026-06-01': {
        date: '2026-06-01',
        isAvailable: true,
        windows: [{ startTime: '08:00', endTime: '16:00' }],
      },
      '2026-06-02': {
        date: '2026-06-02',
        isAvailable: false,
        isBlackout: true,
        blackoutReason: 'PTO',
      },
      '2026-06-03': {
        date: '2026-06-03',
        isAvailable: false,
      },
    },
  };

  it('indexes range items by caregiverId', () => {
    const map = buildAvailabilityRangeMap([sampleItem]);
    expect(map.get('cg-1')).toEqual(sampleItem);
    expect(map.get('missing')).toBeUndefined();
  });

  it('supports both Record and Array shapes for days', () => {
    expect(getDayAvailability(sampleItem, '2026-06-01')?.isAvailable).toBe(true);
    const arrayItem: CaregiverAvailabilityRangeItem = {
      ...sampleItem,
      days: [
        { date: '2026-06-01', isAvailable: true, windows: [{ startTime: '09:00', endTime: '17:00' }] },
      ],
    };
    expect(getDayAvailability(arrayItem, '2026-06-01')?.windows?.[0]?.startTime).toBe('09:00');
    expect(getDayAvailability(arrayItem, '2026-06-05')).toBeNull();
  });

  it('classifies per-hour status as available, outside, or blackout', () => {
    const workDay = getDayAvailability(sampleItem, '2026-06-01');
    expect(getHourAvailabilityStatus(workDay, 7)).toBe('outside');
    expect(getHourAvailabilityStatus(workDay, 8)).toBe('available');
    expect(getHourAvailabilityStatus(workDay, 15)).toBe('available');
    expect(getHourAvailabilityStatus(workDay, 16)).toBe('outside');

    const ptoDay = getDayAvailability(sampleItem, '2026-06-02');
    expect(getHourAvailabilityStatus(ptoDay, 10)).toBe('blackout');

    const offDay = getDayAvailability(sampleItem, '2026-06-03');
    expect(getHourAvailabilityStatus(offDay, 10)).toBe('outside');

    // Graceful fallback when no data
    expect(getHourAvailabilityStatus(null, 10)).toBe('available');
  });

  it('formats daily availability windows cleanly', () => {
    expect(formatDayAvailabilityWindow(getDayAvailability(sampleItem, '2026-06-01'))).toBe('08:00–16:00');
    expect(formatDayAvailabilityWindow(getDayAvailability(sampleItem, '2026-06-02'))).toBe('PTO / Off');
    expect(formatDayAvailabilityWindow(getDayAvailability(sampleItem, '2026-06-03'))).toBe('PTO / Off');
    expect(formatDayAvailabilityWindow(null)).toBeNull();
  });

  it('recognizes backend available/status/timeSlots payload in isDayAvailable and isTimeRangeAvailable (wdvf3aeenh)', () => {
    const backendDay = {
      date: '2026-12-14',
      status: 'available' as const,
      available: true,
      timeSlots: [{ startTime: '14:00', endTime: '18:00' }],
    };
    const backendPto = {
      date: '2026-12-15',
      status: 'pto' as const,
      available: false,
      timeSlots: [],
    };
    const backendOff = {
      date: '2026-12-16',
      status: 'unavailable' as const,
      available: false,
      timeSlots: [],
    };

    expect(isDayAvailable(backendDay)).toBe(true);
    expect(isDayAvailable(backendPto)).toBe(false);
    expect(isDayAvailable(backendOff)).toBe(false);
    expect(isDayAvailable(null)).toBe(false);

    // Slot inside window (15:00:00 - 16:00:00 within 14:00 - 18:00)
    expect(isTimeRangeAvailable(backendDay, '15:00:00', '16:00:00')).toBe(true);
    // Slot outside window (10:00:00 - 11:00:00 outside 14:00 - 18:00)
    expect(isTimeRangeAvailable(backendDay, '10:00:00', '11:00:00')).toBe(false);
    // Partial overlap (17:30:00 - 18:30:00 extends past 18:00)
    expect(isTimeRangeAvailable(backendDay, '17:30:00', '18:30:00')).toBe(false);
    // PTO / unavailable days always return false
    expect(isTimeRangeAvailable(backendPto, '15:00:00', '16:00:00')).toBe(false);
    expect(isTimeRangeAvailable(backendOff, '15:00:00', '16:00:00')).toBe(false);
    // Fallback when no range data
    expect(isTimeRangeAvailable(null, '15:00:00', '16:00:00')).toBe(true);
  });
});
