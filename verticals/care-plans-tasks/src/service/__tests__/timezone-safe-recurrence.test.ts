/**
 * Timezone-safe recurrence expansion tests (CP-VIS-06 / wdvf3acukh)
 *
 * Ensures weekday resolution uses explicit IANA timezones via Intl.DateTimeFormat
 * rather than server-local toLocaleDateString(), using fixed ISO timestamps only.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { CarePlanService, resolveWeekdayInTimeZone } from '../care-plan-service.js';
import type { TaskTemplate, CarePlan, TaskInstance } from '../../types/care-plan.js';
import type { UserContext } from '@folkcare/core';

function makeTemplate(
  overrides: Partial<TaskTemplate> & { frequency: TaskTemplate['frequency'] }
): TaskTemplate {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Medication Reminder',
    description: 'Remind client to take scheduled medication',
    category: 'MEDICATION',
    instructions: 'Verify dosage and log completion',
    estimatedDuration: 15,
    requiresSignature: false,
    requiresNote: false,
    isOptional: false,
    allowSkip: false,
    status: 'ACTIVE',
    ...overrides,
  };
}

describe('resolveWeekdayInTimeZone', () => {
  it('resolves midnight boundary crossing between UTC and US timezones', () => {
    // 2026-03-09T02:00:00Z is Monday 02:00 in UTC,
    // Sunday 21:00 CDT in America/Chicago, and Sunday 22:00 EDT in America/New_York
    const date = new Date('2026-03-09T02:00:00Z');

    expect(resolveWeekdayInTimeZone(date, 'UTC')).toBe('MONDAY');
    expect(resolveWeekdayInTimeZone(date, 'America/Chicago')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(date, 'America/New_York')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(date, 'America/Los_Angeles')).toBe('SUNDAY');
  });

  it('handles US DST spring-forward boundary (2026-03-08)', () => {
    // Before spring-forward: 2026-03-08T05:30:00Z = Saturday 23:30 CST in America/Chicago, Sunday in UTC
    const beforeSpringForward = new Date('2026-03-08T05:30:00Z');
    expect(resolveWeekdayInTimeZone(beforeSpringForward, 'UTC')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(beforeSpringForward, 'America/Chicago')).toBe('SATURDAY');
    expect(resolveWeekdayInTimeZone(beforeSpringForward, 'America/New_York')).toBe('SUNDAY');

    // After spring-forward (clocks jump 02:00 -> 03:00): 2026-03-08T08:30:00Z = Sunday 03:30 CDT in America/Chicago
    const afterSpringForward = new Date('2026-03-08T08:30:00Z');
    expect(resolveWeekdayInTimeZone(afterSpringForward, 'UTC')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(afterSpringForward, 'America/Chicago')).toBe('SUNDAY');
  });

  it('handles US DST fall-back boundary (2026-11-01)', () => {
    // Before fall-back: 2026-11-01T04:30:00Z = Saturday 23:30 CDT in America/Chicago, Sunday in UTC
    const beforeFallBack = new Date('2026-11-01T04:30:00Z');
    expect(resolveWeekdayInTimeZone(beforeFallBack, 'UTC')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(beforeFallBack, 'America/Chicago')).toBe('SATURDAY');
    expect(resolveWeekdayInTimeZone(beforeFallBack, 'America/New_York')).toBe('SUNDAY');

    // After fall-back (clocks fall back 02:00 -> 01:00, now CST = UTC-6):
    // 2026-11-02T05:30:00Z = Sunday 23:30 CST in America/Chicago, Monday 00:30 EST in America/New_York
    const afterFallBack = new Date('2026-11-02T05:30:00Z');
    expect(resolveWeekdayInTimeZone(afterFallBack, 'UTC')).toBe('MONDAY');
    expect(resolveWeekdayInTimeZone(afterFallBack, 'America/Chicago')).toBe('SUNDAY');
    expect(resolveWeekdayInTimeZone(afterFallBack, 'America/New_York')).toBe('MONDAY');
  });

  it('defaults to UTC when timezone is omitted or blank', () => {
    const date = new Date('2026-03-09T02:00:00Z');

    expect(resolveWeekdayInTimeZone(date)).toBe('MONDAY');
    expect(resolveWeekdayInTimeZone(date, '')).toBe('MONDAY');
    expect(resolveWeekdayInTimeZone(date, '   ')).toBe('MONDAY');
  });

  it('falls back safely to UTC when an invalid IANA timezone is provided', () => {
    const date = new Date('2026-03-09T02:00:00Z');

    expect(resolveWeekdayInTimeZone(date, 'Invalid/Timezone')).toBe('MONDAY');
    expect(resolveWeekdayInTimeZone(date, 'Mars/Olympus_Mons')).toBe('MONDAY');
  });
});

describe('CarePlanService.shouldCreateTaskForDate', () => {
  let service: CarePlanService;
  let mockRepository: {
    getCarePlanById: ReturnType<typeof vi.fn>;
    createTaskInstance: ReturnType<typeof vi.fn>;
  };
  let mockPermissions: {
    hasPermission: ReturnType<typeof vi.fn>;
  };
  let mockUserRepository: Record<string, ReturnType<typeof vi.fn>>;

  const mockContext: UserContext = {
    userId: '00000000-0000-4000-8000-000000000099',
    organizationId: '00000000-0000-4000-8000-000000000088',
    branchIds: [],
    roles: ['ADMIN'],
    permissions: ['care-plans:read', 'tasks:create'],
  };

  beforeEach(() => {
    mockRepository = {
      getCarePlanById: vi.fn(),
      createTaskInstance: vi.fn(),
    };
    mockPermissions = {
      hasPermission: vi.fn().mockReturnValue(true),
    };
    mockUserRepository = {};

    service = new CarePlanService(
      mockRepository as never,
      mockPermissions as never,
      mockUserRepository as never
    );
  });

  it('always returns true for DAILY templates regardless of timezone', () => {
    const dailyTemplate = makeTemplate({
      frequency: { pattern: 'DAILY' },
    });
    const date = new Date('2026-03-09T02:00:00Z');

    expect(service.shouldCreateTaskForDate(dailyTemplate, date)).toBe(true);
    expect(service.shouldCreateTaskForDate(dailyTemplate, date, 'America/Chicago')).toBe(true);
    expect(service.shouldCreateTaskForDate(dailyTemplate, date, 'America/New_York')).toBe(true);
  });

  it('always returns false for AS_NEEDED templates', () => {
    const asNeededTemplate = makeTemplate({
      frequency: { pattern: 'AS_NEEDED' },
    });
    const date = new Date('2026-03-09T15:00:00Z');

    expect(service.shouldCreateTaskForDate(asNeededTemplate, date, 'UTC')).toBe(false);
    expect(service.shouldCreateTaskForDate(asNeededTemplate, date, 'America/Chicago')).toBe(false);
  });

  it('matches WEEKLY specificDays according to the explicit timezone across midnight', () => {
    const mondayOnlyTemplate = makeTemplate({
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['MONDAY'],
      },
    });
    const sundayOnlyTemplate = makeTemplate({
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['SUNDAY'],
      },
    });

    // 2026-03-09T02:00:00Z is Monday in UTC, Sunday in America/Chicago & America/New_York
    const boundaryDate = new Date('2026-03-09T02:00:00Z');

    expect(service.shouldCreateTaskForDate(mondayOnlyTemplate, boundaryDate)).toBe(true);
    expect(service.shouldCreateTaskForDate(mondayOnlyTemplate, boundaryDate, 'UTC')).toBe(true);
    expect(
      service.shouldCreateTaskForDate(mondayOnlyTemplate, boundaryDate, 'America/Chicago')
    ).toBe(false);
    expect(
      service.shouldCreateTaskForDate(mondayOnlyTemplate, boundaryDate, 'America/New_York')
    ).toBe(false);

    expect(service.shouldCreateTaskForDate(sundayOnlyTemplate, boundaryDate, 'UTC')).toBe(false);
    expect(
      service.shouldCreateTaskForDate(sundayOnlyTemplate, boundaryDate, 'America/Chicago')
    ).toBe(true);
    expect(
      service.shouldCreateTaskForDate(sundayOnlyTemplate, boundaryDate, 'America/New_York')
    ).toBe(true);
  });

  it('matches WEEKLY specificDays across US DST spring-forward and fall-back boundaries', () => {
    const saturdayTemplate = makeTemplate({
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['SATURDAY'],
      },
    });
    const sundayTemplate = makeTemplate({
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['SUNDAY'],
      },
    });

    // Spring-forward: 2026-03-08T05:30:00Z is Saturday in America/Chicago, Sunday in UTC
    const springForward = new Date('2026-03-08T05:30:00Z');
    expect(
      service.shouldCreateTaskForDate(saturdayTemplate, springForward, 'America/Chicago')
    ).toBe(true);
    expect(service.shouldCreateTaskForDate(sundayTemplate, springForward, 'America/Chicago')).toBe(
      false
    );
    expect(service.shouldCreateTaskForDate(sundayTemplate, springForward, 'UTC')).toBe(true);

    // Fall-back: 2026-11-02T05:30:00Z is Sunday in America/Chicago, Monday in UTC
    const fallBack = new Date('2026-11-02T05:30:00Z');
    expect(service.shouldCreateTaskForDate(sundayTemplate, fallBack, 'America/Chicago')).toBe(true);
    expect(service.shouldCreateTaskForDate(sundayTemplate, fallBack, 'UTC')).toBe(false);
  });

  it('passes optional timeZone through createTasksForVisit without breaking existing callers', async () => {
    const sundayTemplate = makeTemplate({
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Sunday Bathing',
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['SUNDAY'],
      },
    });
    const mondayTemplate = makeTemplate({
      id: '00000000-0000-4000-8000-000000000003',
      name: 'Monday Mobility',
      frequency: {
        pattern: 'WEEKLY',
        specificDays: ['MONDAY'],
      },
    });

    const mockCarePlan: Partial<CarePlan> = {
      id: '00000000-0000-4000-8000-000000000010',
      clientId: '00000000-0000-4000-8000-000000000020',
      organizationId: mockContext.organizationId,
      taskTemplates: [sundayTemplate, mondayTemplate],
    };

    mockRepository.getCarePlanById.mockResolvedValue(mockCarePlan);
    mockRepository.createTaskInstance
      .mockResolvedValueOnce({
        id: '00000000-0000-4000-8000-000000000101',
        name: 'Monday Mobility',
      } as TaskInstance)
      .mockResolvedValueOnce({
        id: '00000000-0000-4000-8000-000000000102',
        name: 'Sunday Bathing',
      } as TaskInstance);

    const visitDate = new Date('2026-03-09T02:00:00Z');

    // Without timeZone (defaults to UTC -> Monday)
    const utcTasks = await service.createTasksForVisit(
      mockCarePlan.id!,
      '00000000-0000-4000-8000-000000000030',
      visitDate,
      mockContext
    );
    expect(utcTasks).toHaveLength(1);
    expect(utcTasks[0]?.name).toBe('Monday Mobility');

    // With America/Chicago (-> Sunday)
    const chicagoTasks = await service.createTasksForVisit(
      mockCarePlan.id!,
      '00000000-0000-4000-8000-000000000030',
      visitDate,
      mockContext,
      'America/Chicago'
    );
    expect(chicagoTasks).toHaveLength(1);
    expect(chicagoTasks[0]?.name).toBe('Sunday Bathing');
  });
});
