/**
 * Regression tests for PUT /api/visits/:id/assign branch-access guard (wdvf3ae3tm)
 *
 * Covers:
 * - Org-wide user (branchIds: []) assigning a caregiver to a visit with a branch_id succeeds
 * - Branch-scoped user (branchIds: [branchA]) assigning to a visit in branchB returns 403
 * - Visit with branch_id: null does not fail the branch check
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import type { Database } from '@folkcare/core';
import { createVisitRouter } from '../visits.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const VISIT_ID = '44444444-4444-4444-8444-444444444444';
const CAREGIVER_ID = '66666666-6666-4666-8666-666666666666';
const BRANCH_A = '77777777-7777-4777-8777-777777777777';
const BRANCH_B = '88888888-8888-4888-8888-888888888888';

function findRouteHandlers(
  router: ReturnType<typeof createVisitRouter>,
  method: 'get' | 'patch' | 'post' | 'put' | 'delete',
  path: string
): Array<(req: Request, res: Response, next: NextFunction) => unknown> {
  const layer = router.stack.find(
    (entry: { route?: { path?: string; methods?: Record<string, boolean> } }) =>
      entry.route?.path === path &&
      entry.route.methods !== undefined &&
      Object.prototype.hasOwnProperty.call(entry.route.methods, method) &&
      Boolean(new Map(Object.entries(entry.route.methods)).get(method))
  ) as
    | { route: { stack: Array<{ handle: (req: Request, res: Response, next: NextFunction) => unknown }> } }
    | undefined;

  if (!layer) {
    throw new Error(`Route ${method.toUpperCase()} ${path} not found`);
  }
  return layer.route.stack.map((s) => s.handle);
}

async function runHandlers(
  handlers: Array<(req: Request, res: Response, next: NextFunction) => unknown>,
  req: Partial<Request>,
  res: Partial<Response>,
  next: NextFunction
): Promise<void> {
  for (const handler of handlers) {
    const state = { calledNext: false };
    const stepNext: NextFunction = (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }
      state.calledNext = true;
    };
    await handler(req as Request, res as Response, stepNext);
    if (!state.calledNext) {
      break;
    }
  }
}

function makeUser(branchIds: string[], roles: string[] = ['COORDINATOR']): {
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
    email: 'coordinator@example.com',
    tokenVersion: 0,
    organizationId: ORG_ID,
    branchIds,
    roles,
    permissions: [],
  };
}

describe('PUT /api/visits/:id/assign branch access guard (wdvf3ae3tm)', () => {
  let mockDb: Database;
  let queryMock: ReturnType<typeof vi.fn>;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;
  let mockRes: Partial<Response>;
  let nextMock: NextFunction;

  beforeEach(() => {
    queryMock = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    mockDb = {
      query: queryMock,
      getPool: vi.fn().mockReturnValue(null),
    } as unknown as Database;

    jsonMock = vi.fn();
    statusMock = vi.fn().mockReturnThis();
    mockRes = {
      json: jsonMock,
      status: statusMock,
    } as unknown as Response;
    nextMock = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function setupSuccessfulAssignQueries(branchId: string | null): void {
    queryMock.mockImplementation((sql: string) => {
      if (sql.includes('FROM visits') && sql.includes('WHERE id = $1 AND deleted_at IS NULL')) {
        return Promise.resolve({
          rows: [
            {
              id: VISIT_ID,
              organization_id: ORG_ID,
              branch_id: branchId,
              scheduled_date: new Date('2026-12-05T00:00:00.000Z'),
              scheduled_start_time: '09:00:00',
              scheduled_end_time: '11:00:00',
              status: 'SCHEDULED',
            },
          ],
          rowCount: 1,
        });
      }
      if (sql.includes('FROM caregivers')) {
        return Promise.resolve({
          rows: [
            {
              id: CAREGIVER_ID,
              status: 'ACTIVE',
              first_name: 'Jane',
              last_name: 'Doe',
            },
          ],
          rowCount: 1,
        });
      }
      if (sql.includes('UPDATE visits')) {
        return Promise.resolve({
          rows: [
            {
              id: VISIT_ID,
              organization_id: ORG_ID,
              branch_id: branchId,
              assigned_caregiver_id: CAREGIVER_ID,
              status: 'SCHEDULED',
            },
          ],
          rowCount: 1,
        });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });
  }

  it('allows org-wide user (branchIds: []) to assign a caregiver to a visit with a branch_id', async () => {
    setupSuccessfulAssignQueries(BRANCH_A);
    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    const req = {
      params: { id: VISIT_ID },
      body: {
        caregiverId: CAREGIVER_ID,
        checkConflicts: false,
        checkCompliance: false,
      },
      user: makeUser([]),
    } as unknown as Partial<Request>;

    await runHandlers(handlers, req, mockRes, nextMock);

    expect(statusMock).not.toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      })
    );
  });

  it('returns 403 when a branch-scoped user assigns to a visit in another branch', async () => {
    setupSuccessfulAssignQueries(BRANCH_B);
    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    const req = {
      params: { id: VISIT_ID },
      body: {
        caregiverId: CAREGIVER_ID,
        checkConflicts: false,
        checkCompliance: false,
      },
      user: makeUser([BRANCH_A]),
    } as unknown as Partial<Request>;

    await runHandlers(handlers, req, mockRes, nextMock);

    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith({
      success: false,
      error: 'No access to this branch',
    });
  });

  it('does not fail branch check when visit has branch_id: null', async () => {
    setupSuccessfulAssignQueries(null);
    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    const req = {
      params: { id: VISIT_ID },
      body: {
        caregiverId: CAREGIVER_ID,
        checkConflicts: false,
        checkCompliance: false,
      },
      user: makeUser([BRANCH_A]),
    } as unknown as Partial<Request>;

    await runHandlers(handlers, req, mockRes, nextMock);

    expect(statusMock).not.toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      })
    );
  });
});
