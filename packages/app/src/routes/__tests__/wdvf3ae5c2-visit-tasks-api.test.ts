/**
 * VTASK-02 (wdvf3ae5c2) — Visit Tasks Persistence & Sync API Tests
 *
 * Covers:
 * - Creating a visit with ad-hoc free-text tasks (care_plan_id = null) and
 *   Care Plan quick-pick tasks (care_plan_id + template_id set)
 * - Editing a visit: adding, renaming/reordering SCHEDULED tasks, removing
 *   omitted SCHEDULED tasks, and protecting COMPLETED / SKIPPED tasks
 * - Omitting `tasks` on edit leaves existing tasks untouched
 * - Fetching tasks on GET /api/visits/:id ordered by sort_order ASC, created_at ASC
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import type { Pool } from 'pg';
import type { Database } from '@folkcare/core';
import { ScheduleRepository } from '@folkcare/scheduling-visits';

vi.mock('@folkcare/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@folkcare/core')>();
  return {
    ...actual,
    PermissionService: class MockPermissionService {
      check(): boolean {
        return true;
      }
      hasPermission(): boolean {
        return true;
      }
    },
    projectVisitForRole: (visit: Record<string, unknown>): Record<string, unknown> => visit,
  };
});

import { createVisitRouter } from '../visits.js';
import { syncVisitTasks, fetchVisitTasks } from '../../services/visit-tasks-sync.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const CLIENT_ID = '44444444-4444-4444-8444-444444444444';
const CAREGIVER_ID = '55555555-5555-4555-8555-555555555555';
const VISIT_ID = '66666666-6666-4666-8666-666666666666';
const CARE_PLAN_ID = '77777777-7777-4777-8777-777777777777';
const TEMPLATE_ID = '88888888-8888-4888-8888-888888888888';
const SERVICE_TYPE_ID = '99999999-9999-4999-8999-999999999999';
const FIXED_DATE = '2026-12-10';

function getRouteHandler(
  router: ReturnType<typeof createVisitRouter>,
  method: 'get' | 'post' | 'put' | 'patch',
  path: string
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  const layer = router.stack.find(
    (entry: { route?: { path?: string; methods?: Record<string, boolean>; stack: Array<{ handle: unknown }> } }) =>
      entry.route?.path === path && entry.route.methods?.[method] === true
  );
  if (layer?.route?.stack.length === undefined || layer.route.stack.length === 0) {
    throw new Error(`Route handler not found for ${method.toUpperCase()} ${path}`);
  }
  return layer.route.stack[layer.route.stack.length - 1]!.handle as (
    req: Request,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

function createAuthUser(): {
  userId: string;
  email: string;
  tokenVersion: number;
  organizationId: string;
  branchIds: string[];
  roles: string[];
  permissions: string[];
} {
  return {
    userId: USER_ID,
    email: 'coordinator@folkcare.example',
    tokenVersion: 0,
    organizationId: ORG_ID,
    branchIds: [BRANCH_ID],
    roles: ['COORDINATOR'],
    permissions: ['visits:read', 'visits:update', 'schedules:update'],
  };
}

describe('VTASK-02 (wdvf3ae5c2) — Visit tasks persistence & sync API', () => {
  let mockDb: Database;
  let mockPool: Pool;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;
  let mockResponse: Partial<Response>;
  let nextMock: NextFunction;

  beforeEach(() => {
    mockPool = {} as Pool;
    mockDb = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      getPool: vi.fn().mockReturnValue(mockPool),
    } as unknown as Database;

    jsonMock = vi.fn();
    statusMock = vi.fn().mockReturnThis();
    mockResponse = {
      json: jsonMock,
      status: statusMock,
    } as unknown as Response;
    nextMock = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /api/visits with optional tasks[]', () => {
    it('inserts ad-hoc free-text tasks (care_plan_id = null) and Care Plan quick-pick tasks (care_plan_id + template_id set) and skips blank names', async () => {
      const insertedTasks: Array<unknown[]> = [];

      vi.mocked(mockDb.query).mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM clients WHERE id = $1')) {
          return {
            rows: [
              {
                id: CLIENT_ID,
                organization_id: ORG_ID,
                branch_id: BRANCH_ID,
                primary_address: { street: '100 Main St', city: 'Austin', state: 'TX', zipCode: '78701' },
                timezone: 'America/Chicago',
              },
            ],
          } as never;
        }
        if (sql.includes('SELECT COUNT(*) as count FROM visits')) {
          return { rows: [{ count: '5' }] } as never;
        }
        if (sql.includes('FROM caregivers WHERE id = $1')) {
          return { rows: [{ id: CAREGIVER_ID, status: 'ACTIVE' }] } as never;
        }
        if (sql.includes('INSERT INTO visits')) {
          return {
            rows: [
              {
                id: VISIT_ID,
                organization_id: ORG_ID,
                client_id: CLIENT_ID,
                assigned_caregiver_id: CAREGIVER_ID,
                scheduled_date: FIXED_DATE,
                status: 'ASSIGNED',
              },
            ],
          } as never;
        }
        if (sql.includes('INSERT INTO task_instances')) {
          insertedTasks.push(params ?? []);
          return { rows: [] } as never;
        }
        return { rows: [] } as never;
      });

      vi.spyOn(ScheduleRepository.prototype, 'getVisitById').mockResolvedValue(null);

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, 'post', '/');

      const req = {
        user: createAuthUser(),
        body: {
          clientId: CLIENT_ID,
          caregiverId: CAREGIVER_ID,
          serviceTypeId: SERVICE_TYPE_ID,
          scheduledDate: FIXED_DATE,
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
          tasks: [
            { name: '   ' }, // blank -> filtered out
            {
              name: '  Check fridge for expired milk  ',
              instructions: 'Discard expired items',
            },
            {
              name: 'Morning Medication Reminder',
              carePlanId: CARE_PLAN_ID,
              templateId: TEMPLATE_ID,
              category: 'MEDICATION',
              instructions: 'Confirm morning pillbox taken',
              sortOrder: 5,
            },
          ],
        },
      } as unknown as Request;

      await handler(req, mockResponse as Response, nextMock);

      expect(nextMock).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(201);
      expect(insertedTasks).toHaveLength(2);

      // Task 1: ad-hoc free-text task
      expect(insertedTasks[0]).toEqual([
        VISIT_ID,
        CLIENT_ID,
        CAREGIVER_ID,
        null, // care_plan_id
        null, // template_id
        'Check fridge for expired milk',
        '', // description
        'OTHER', // default category
        'Discard expired items',
        FIXED_DATE,
        0, // sort_order
        USER_ID,
      ]);

      // Task 2: Care Plan quick-pick task
      expect(insertedTasks[1]).toEqual([
        VISIT_ID,
        CLIENT_ID,
        CAREGIVER_ID,
        CARE_PLAN_ID,
        TEMPLATE_ID,
        'Morning Medication Reminder',
        '',
        'MEDICATION',
        'Confirm morning pillbox taken',
        FIXED_DATE,
        5,
        USER_ID,
      ]);
    });
  });

  describe('PUT /api/visits/:id task reconciliation', () => {
    const existingVisitRow = {
      id: VISIT_ID,
      organization_id: ORG_ID,
      client_id: CLIENT_ID,
      assigned_caregiver_id: CAREGIVER_ID,
      assignment_method: 'MANUAL',
      service_type_id: SERVICE_TYPE_ID,
      service_type_name: 'Personal Care',
      visit_type: 'HOME_CARE',
      scheduled_date: FIXED_DATE,
      scheduled_start_time: '09:00',
      scheduled_end_time: '11:00',
      scheduled_duration: 120,
      status: 'ASSIGNED',
      actual_start_time: null,
      internal_notes: null,
      client_instructions: null,
      version: 1,
    };

    it('adds new task, renames SCHEDULED task, deletes omitted SCHEDULED task, and protects COMPLETED & SKIPPED tasks', async () => {
      const taskQueries: Array<{ type: string; params?: unknown[] }> = [];

      vi.mocked(mockDb.query).mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes('SELECT * FROM visits WHERE id = $1')) {
          return { rows: [existingVisitRow] } as never;
        }
        if (sql.includes('UPDATE visits')) {
          return { rows: [existingVisitRow] } as never;
        }
        if (sql.includes('FROM task_instances') && sql.includes('SELECT id, status')) {
          return {
            rows: [
              { id: 'task-sched-keep', status: 'SCHEDULED', name: 'Old Name', sort_order: 0 },
              { id: 'task-sched-remove', status: 'SCHEDULED', name: 'Remove Me', sort_order: 1 },
              { id: 'task-completed', status: 'COMPLETED', name: 'Done Task', sort_order: 2 },
              { id: 'task-skipped', status: 'SKIPPED', name: 'Skipped Task', sort_order: 3 },
            ],
          } as never;
        }
        if (sql.includes('UPDATE task_instances')) {
          taskQueries.push({ type: 'UPDATE', params });
          return { rows: [] } as never;
        }
        if (sql.includes('INSERT INTO task_instances')) {
          taskQueries.push({ type: 'INSERT', params });
          return { rows: [] } as never;
        }
        if (sql.includes('DELETE FROM task_instances')) {
          taskQueries.push({ type: 'DELETE', params });
          return { rows: [] } as never;
        }
        return { rows: [] } as never;
      });

      vi.spyOn(ScheduleRepository.prototype, 'getVisitById').mockResolvedValue(null);

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, 'put', '/:id');

      const req = {
        params: { id: VISIT_ID },
        user: createAuthUser(),
        ip: '127.0.0.1',
        get: vi.fn().mockReturnValue('vitest'),
        body: {
          tasks: [
            // Rename existing SCHEDULED task
            { id: 'task-sched-keep', name: 'Renamed Scheduled Task', sortOrder: 0 },
            // Attempt to rename a COMPLETED task -> must be ignored
            { id: 'task-completed', name: 'Attempted Overwrite', sortOrder: 1 },
            // Add a brand new task
            { name: 'New Ad-hoc Task', sortOrder: 2 },
            // Note: task-sched-remove is omitted -> should be DELETED
            // Note: task-skipped is omitted -> must NOT be deleted
          ],
        },
      } as unknown as Request;

      await handler(req, mockResponse as Response, nextMock);

      expect(nextMock).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ success: true }));

      // Exactly 1 UPDATE (only task-sched-keep, NOT task-completed)
      const updates = taskQueries.filter((q) => q.type === 'UPDATE');
      expect(updates).toHaveLength(1);
      expect(updates[0]!.params).toEqual([
        'Renamed Scheduled Task',
        0,
        USER_ID,
        'task-sched-keep',
        VISIT_ID,
      ]);

      // Exactly 1 INSERT (New Ad-hoc Task)
      const inserts = taskQueries.filter((q) => q.type === 'INSERT');
      expect(inserts).toHaveLength(1);
      expect(inserts[0]!.params?.[5]).toBe('New Ad-hoc Task');
      expect(inserts[0]!.params?.[10]).toBe(2);

      // Exactly 1 DELETE (only task-sched-remove, NOT task-skipped or task-completed)
      const deletes = taskQueries.filter((q) => q.type === 'DELETE');
      expect(deletes).toHaveLength(1);
      expect(deletes[0]!.params).toEqual(['task-sched-remove', VISIT_ID]);
    });

    it('leaves existing tasks completely untouched when `tasks` is omitted from edit body', async () => {
      vi.mocked(mockDb.query).mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT * FROM visits WHERE id = $1')) {
          return { rows: [existingVisitRow] } as never;
        }
        if (sql.includes('UPDATE visits')) {
          return { rows: [existingVisitRow] } as never;
        }
        return { rows: [] } as never;
      });

      vi.spyOn(ScheduleRepository.prototype, 'getVisitById').mockResolvedValue(null);

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, 'patch', '/:id');

      const req = {
        params: { id: VISIT_ID },
        user: createAuthUser(),
        ip: '127.0.0.1',
        get: vi.fn().mockReturnValue('vitest'),
        body: {
          notes: 'Updated notes only',
        },
      } as unknown as Request;

      await handler(req, mockResponse as Response, nextMock);

      expect(nextMock).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ success: true }));

      const taskInstanceCalls = vi
        .mocked(mockDb.query)
        .mock.calls.filter(([sql]) => typeof sql === 'string' && sql.includes('task_instances'));
      expect(taskInstanceCalls).toHaveLength(0);
    });
  });

  describe('GET /api/visits/:id includes ordered tasks', () => {
    it('returns tasks ordered by sort_order ASC, created_at ASC', async () => {
      vi.spyOn(ScheduleRepository.prototype, 'getVisitById').mockResolvedValue({
        id: VISIT_ID,
        organizationId: ORG_ID,
        clientId: CLIENT_ID,
        assignedCaregiverId: CAREGIVER_ID,
        status: 'ASSIGNED',
      } as never);

      vi.mocked(mockDb.query).mockImplementation(async (sql: string) => {
        if (sql.includes('FROM task_instances')) {
          return {
            rows: [
              {
                id: 't-1',
                visit_id: VISIT_ID,
                client_id: CLIENT_ID,
                assigned_caregiver_id: CAREGIVER_ID,
                care_plan_id: null,
                template_id: null,
                name: 'First task',
                description: '',
                category: 'OTHER',
                instructions: '',
                scheduled_date: FIXED_DATE,
                status: 'SCHEDULED',
                sort_order: 0,
                created_at: '2026-12-06T00:00:00Z',
                updated_at: '2026-12-06T00:00:00Z',
              },
              {
                id: 't-2',
                visit_id: VISIT_ID,
                client_id: CLIENT_ID,
                assigned_caregiver_id: CAREGIVER_ID,
                care_plan_id: CARE_PLAN_ID,
                template_id: TEMPLATE_ID,
                name: 'Second task',
                description: '',
                category: 'MEDICATION',
                instructions: 'Take with water',
                scheduled_date: FIXED_DATE,
                status: 'COMPLETED',
                sort_order: 1,
                created_at: '2026-12-06T00:01:00Z',
                updated_at: '2026-12-06T00:01:00Z',
              },
            ],
          } as never;
        }
        return { rows: [] } as never;
      });

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, 'get', '/:id');

      const req = {
        params: { id: VISIT_ID },
        user: createAuthUser(),
      } as unknown as Request;

      await handler(req, mockResponse as Response, nextMock);

      expect(nextMock).not.toHaveBeenCalled();
      const responseArg = jsonMock.mock.calls[0]?.[0] as {
        success: boolean;
        data: { tasks: Array<{ id: string; name: string; sortOrder: number }> };
      };
      expect(responseArg.success).toBe(true);
      expect(responseArg.data.tasks).toHaveLength(2);
      expect(responseArg.data.tasks[0]!.name).toBe('First task');
      expect(responseArg.data.tasks[1]!.name).toBe('Second task');

      const taskQuerySql = vi
        .mocked(mockDb.query)
        .mock.calls.find(([sql]) => typeof sql === 'string' && sql.includes('FROM task_instances'))?.[0] as string;
      expect(taskQuerySql).toContain('ORDER BY sort_order ASC, created_at ASC');
    });
  });

  describe('syncVisitTasks & fetchVisitTasks unit checks', () => {
    it('handles empty tasks array in create mode without querying database', async () => {
      await syncVisitTasks(mockDb, {
        visitId: VISIT_ID,
        clientId: CLIENT_ID,
        scheduledDate: FIXED_DATE,
        userId: USER_ID,
        tasks: [],
        mode: 'create',
      });
      expect(mockDb.query).not.toHaveBeenCalled();
    });

    it('fetchVisitTasks returns empty array when no rows exist', async () => {
      const tasks = await fetchVisitTasks(mockDb, VISIT_ID);
      expect(tasks).toEqual([]);
    });
  });
});
