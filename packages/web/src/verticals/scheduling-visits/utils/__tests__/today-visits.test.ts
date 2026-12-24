import { describe, expect, it } from 'vitest';
import type { Visit } from '../../types/index.js';
import {
  DEFAULT_ORG_TIMEZONE,
  countTodayVisits,
  getTodayDateKey,
  getVisitDateKey,
  selectTodayVisits,
} from '../today-visits.js';

function makeVisit(overrides: Partial<Visit> & { id: string }): Visit {
  return {
    clientId: 'client-1',
    organizationId: 'org-1',
    serviceTypeId: 'svc-1',
    serviceTypeName: 'Personal Care',
    visitType: 'PERSONAL_CARE',
    scheduledDate: '2026-12-23',
    scheduledStartTime: '09:00',
    scheduledDurationMinutes: 60,
    status: 'SCHEDULED',
    requiresSupervision: false,
    createdAt: '2026-12-01T12:00:00Z',
    updatedAt: '2026-12-01T12:00:00Z',
    ...overrides,
  } as Visit;
}

describe('today-visits (SCH-02)', () => {
  it('defaults org timezone to America/Detroit', () => {
    expect(DEFAULT_ORG_TIMEZONE).toBe('America/Detroit');
  });

  describe('timezone boundary handling for Dec 23, 2026 (America/Detroit, EST UTC-5)', () => {
    it('treats 2026-12-24T01:30:00Z as Dec 23, 2026 (8:30 PM EST) in America/Detroit', () => {
      const lateEveningDetroit = '2026-12-24T01:30:00Z';
      expect(getVisitDateKey(lateEveningDetroit, 'America/Detroit')).toBe('2026-12-23');
      expect(getVisitDateKey(new Date(lateEveningDetroit), 'America/Detroit')).toBe('2026-12-23');
      // Compare against UTC where it would wrongly be Dec 24
      expect(getVisitDateKey(lateEveningDetroit, 'UTC')).toBe('2026-12-24');
    });

    it('treats 2026-12-24T05:00:00Z as Dec 24, 2026 (12:00 AM EST) in America/Detroit', () => {
      const midnightDetroitNextDay = '2026-12-24T05:00:00Z';
      expect(getVisitDateKey(midnightDetroitNextDay, 'America/Detroit')).toBe('2026-12-24');
    });

    it('treats 2026-12-23T04:59:59Z as Dec 22, 2026 (11:59:59 PM EST) in America/Detroit', () => {
      const beforeMidnightDetroit = '2026-12-23T04:59:59Z';
      expect(getVisitDateKey(beforeMidnightDetroit, 'America/Detroit')).toBe('2026-12-22');
    });

    it('returns plain YYYY-MM-DD strings verbatim without timezone shifting', () => {
      expect(getVisitDateKey('2026-12-23', 'America/Detroit')).toBe('2026-12-23');
      expect(getVisitDateKey('2026-12-23', 'UTC')).toBe('2026-12-23');
    });

    it('computes getTodayDateKey consistently in America/Detroit', () => {
      // 2026-12-24T02:00:00Z is Dec 23, 2026 9:00 PM EST in Detroit
      const now = new Date('2026-12-24T02:00:00Z');
      expect(getTodayDateKey('America/Detroit', now)).toBe('2026-12-23');
      expect(getTodayDateKey('UTC', now)).toBe('2026-12-24');
    });
  });

  describe('selectTodayVisits and countTodayVisits', () => {
    const dec23Now = new Date('2026-12-24T02:00:00Z'); // Dec 23, 2026 9:00 PM EST

    const fixtures: Visit[] = [
      makeVisit({ id: 'v-plain-dec23', scheduledDate: '2026-12-23', status: 'SCHEDULED' }),
      makeVisit({
        id: 'v-utc-evening-dec23',
        scheduledDate: '2026-12-24T01:30:00Z',
        status: 'IN_PROGRESS',
      }),
      makeVisit({
        id: 'v-date-obj-dec23',
        scheduledDate: new Date('2026-12-23T15:00:00Z') as unknown as string,
        status: 'COMPLETED',
      }),
      makeVisit({
        id: 'v-cancelled-dec23',
        scheduledDate: '2026-12-23',
        status: 'CANCELLED',
      }),
      makeVisit({
        id: 'v-prev-night-dec22',
        scheduledDate: '2026-12-23T04:30:00Z', // Dec 22 11:30 PM EST
        status: 'SCHEDULED',
      }),
      makeVisit({
        id: 'v-next-morning-dec24',
        scheduledDate: '2026-12-24T05:00:00Z', // Dec 24 12:00 AM EST
        status: 'SCHEDULED',
      }),
    ];

    it('includes all active Dec 23 visits and excludes CANCELLED and adjacent-day visits', () => {
      const result = selectTodayVisits(fixtures, {
        timezone: 'America/Detroit',
        now: dec23Now,
      });

      expect(result.map((v) => v.id)).toEqual([
        'v-plain-dec23',
        'v-utc-evening-dec23',
        'v-date-obj-dec23',
      ]);
      expect(countTodayVisits(fixtures, { timezone: 'America/Detroit', now: dec23Now })).toBe(3);
    });

    it('includes CANCELLED visits when includeCancelled is explicitly true', () => {
      const result = selectTodayVisits(fixtures, {
        timezone: 'America/Detroit',
        now: dec23Now,
        includeCancelled: true,
      });

      expect(result.map((v) => v.id)).toEqual([
        'v-plain-dec23',
        'v-utc-evening-dec23',
        'v-date-obj-dec23',
        'v-cancelled-dec23',
      ]);
    });

    it('supports explicit todayKey override', () => {
      expect(
        countTodayVisits(fixtures, {
          timezone: 'America/Detroit',
          todayKey: '2026-12-22',
        })
      ).toBe(1);
      expect(
        countTodayVisits(fixtures, {
          timezone: 'America/Detroit',
          todayKey: '2026-12-24',
        })
      ).toBe(1);
    });
  });
});
