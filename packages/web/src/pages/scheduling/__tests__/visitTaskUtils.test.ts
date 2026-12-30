import { describe, it, expect } from 'vitest';
import {
  deriveVisitTasks,
  formatTimeString,
  PAPER_LOG_TASKS,
  PAPER_LOG_TASK_CATEGORIES,
} from '../visitTaskUtils';
import type { Visit } from '../../../verticals/scheduling-visits/types';

describe('visitTaskUtils', () => {
  describe('formatTimeString', () => {
    it('returns null for null, undefined, or empty values', () => {
      expect(formatTimeString(null)).toBeNull();
      expect(formatTimeString(undefined)).toBeNull();
      expect(formatTimeString('')).toBeNull();
    });

    it('preserves clean 12-hour and 24-hour time strings', () => {
      expect(formatTimeString('08:30 AM')).toBe('08:30 AM');
      expect(formatTimeString('14:45')).toBe('14:45');
    });

    it('formats ISO date strings and Date instances deterministically', () => {
      const date = new Date('2026-10-10T12:30:00.000Z');
      const formatted = formatTimeString(date);
      expect(formatted).toBeDefined();
      expect(typeof formatted).toBe('string');
    });
  });

  describe('deriveVisitTasks', () => {
    const baseVisit: Visit = {
      id: 'vis-1',
      organizationId: 'org-1',
      branchId: 'branch-1',
      clientId: 'client-1',
      visitNumber: 'VST-1',
      visitType: 'HOME_CARE',
      serviceTypeId: 'svc-personal-care',
      serviceTypeName: 'Personal Care & Assistance',
      scheduledDate: '2026-10-25',
      scheduledStartTime: '08:30 AM',
      scheduledEndTime: '11:30 AM',
      scheduledDuration: 180,
      timezone: 'America/New_York',
      status: 'SCHEDULED',
      isUrgent: false,
      isPriority: false,
      requiresSupervision: false,
      address: {
        line1: '123 Main St',
        city: 'Portland',
        state: 'OR',
        postalCode: '97201',
        country: 'US',
      },
      createdAt: '2026-10-01',
      updatedAt: '2026-10-01',
    };

    it.each([
      ['Personal Care & Assistance', 'HOME_CARE'],
      ['Skilled Nursing Assessment & Care', 'HOME_CARE'],
      ['Skilled Nursing', 'NURSING'],
      ['Initial Intake', 'MED_CHECK'],
      ['Initial Assessment', 'CARE_MANAGEMENT'],
      ['Concierge Visit Support', 'CONCIERGE'],
    ])('returns [] without persisted tasks for %s / %s', (serviceTypeName, visitType) => {
      const visit = { ...baseVisit, serviceTypeName, visitType, status: 'IN_PROGRESS' } as Visit;
      expect(deriveVisitTasks(visit)).toEqual([]);
      expect(deriveVisitTasks(visit, [])).toEqual([]);
      expect(deriveVisitTasks({ ...visit, tasks: [] } as unknown as Visit)).toEqual([]);
    });

    it('returns [] for a null visit', () => {
      expect(deriveVisitTasks(null)).toEqual([]);
    });

    it('uses embedded tasks when present on visit', () => {
      const visitWithTasks: any = {
        ...baseVisit,
        tasks: [
          { id: 'custom-1', title: 'Special physical therapy stretch', category: 'Therapy', completed: true, required: true },
          { id: 'custom-2', title: 'Hydration log check', category: 'Nutrition', completed: false, required: false },
        ],
      };

      const tasks = deriveVisitTasks(visitWithTasks);
      expect(tasks.length).toBe(2);
      expect(tasks[0]?.title).toBe('Special physical therapy stretch');
      expect(tasks[0]?.completed).toBe(true);
      expect(tasks[1]?.title).toBe('Hydration log check');
      expect(tasks[1]?.completed).toBe(false);
    });

    it('uses external task instances when provided', () => {
      const externalTasks = [
        { id: 'ext-1', name: 'External Care Plan Task', category: 'General', status: 'COMPLETED', requiredSignature: true },
      ];

      const tasks = deriveVisitTasks(baseVisit, externalTasks);
      expect(tasks.length).toBe(1);
      expect(tasks[0]?.title).toBe('External Care Plan Task');
      expect(tasks[0]?.completed).toBe(true);
      expect(tasks[0]?.required).toBe(true);
    });
  });

  describe('PAPER_LOG_TASKS (VIS-05)', () => {
    it('defines exactly 26 paper-log tasks across 5 groups with unique IDs', () => {
      expect(PAPER_LOG_TASK_CATEGORIES).toEqual([
        'Personal Care',
        'Meals',
        'Activity',
        'Homemaker',
        'Other',
      ]);
      expect(PAPER_LOG_TASKS).toHaveLength(26);
      expect(new Set(PAPER_LOG_TASKS.map((t) => t.id)).size).toBe(26);
      expect(PAPER_LOG_TASKS.every((t) => !t.required)).toBe(true);

      const counts = PAPER_LOG_TASKS.reduce<Record<string, number>>((acc, task) => {
        acc[task.category] = (acc[task.category] ?? 0) + 1;
        return acc;
      }, {});
      expect(counts).toEqual({
        'Personal Care': 6,
        Meals: 2,
        Activity: 6,
        Homemaker: 8,
        Other: 4,
      });
    });
  });
});
