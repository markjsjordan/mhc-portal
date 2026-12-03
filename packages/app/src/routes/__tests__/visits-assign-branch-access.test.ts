/**
 * Regression tests for PUT /api/visits/:id/assign branch access checks (wdvf3ae21c)
 *
 * Ensures:
 * - Org-wide admins (SUPER_ADMIN, ORG_ADMIN, ADMIN) can assign caregivers across branches
 *   even when context.branchIds is empty or does not list the visit's branch_id
 * - Users without branch restrictions (context.branchIds = []) or visits with null branch_id
 *   are not erroneously blocked with 403 "No access to this branch"
 * - Branch-scoped non-admin users (e.g. BRANCH_ADMIN, COORDINATOR with explicit branchIds)
 *   are still denied 403 "No access to this branch" for visits outside their assigned branches
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import type { Database } from '@folkcare/core';
import { createVisitRouter } from '../visits.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const VISIT_ID = '44444444-4444-4444-8444-444444444444';
const CAREGIVER_ID = '55555555-5555-4555-8555-555555555555';
const BRANCH_A = '66666666-6666-4666-8666-666666666666';
const BRANCH_B = '77777777-7777-4777-8777-777777777777';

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

function makeUser(roles: string[], branchIds: string[] = []): {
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
    email: 'test@example.com',
    tokenVersion: 0,
    organizationId: ORG_ID,
    branchIds,
    roles,
    permissions: ['visits:write', 'visits:assign'],
  };
}

describe('PUT /api/visits/:id/assign branch access (wdvf3ae21c)', () => {
  let mockDb: Database;
  let queryMock: ReturnType<typeof vi.fn>;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;
  let mockRes: Partial<Response>;
  let nextMock: NextFunction;

  beforeEach(() => {
    queryMock = vi.fn();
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

  function mockHappyPathQueries(branchId: string | null): void {
    queryMock
      // 1. Visit check
      .mockResolvedValueOnce({
        rows: [
          {
            id: VISIT_ID,
            organization_id: ORG_ID,
            branch_id: branchId,
            scheduled_date: new Date('2026-12-03T00:00:00Z'),
            scheduled_start_time: '09:00:00',
            scheduled_end_time: '10:00:00',
            status: 'SCHEDULED',
          },
        ],
        rowCount: 1,
      })
      // 2. Caregiver check
      .mockResolvedValueOnce({
        rows: [
          {
            id: CAREGIVER_ID,
            status: 'ACTIVE',
            first_name: 'Care',
            last_name: 'Giver',
          },
        ],
        rowCount: 1,
      })
      // 3. UPDATE visits
      .mockResolvedValueOnce({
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

  it.each(['SUPER_ADMIN', 'ORG_ADMIN', 'ADMIN'])(
    'allows %s with empty branchIds to assign caregiver to a branch visit',
    async (role) => {
      mockHappyPathQueries(BRANCH_A);
      const router = createVisitRouter(mockDb);
      const handlers = findRouteHandlers(router, 'put', '/:id/assign');

      await runHandlers(
        handlers,
        {
          params: { id: VISIT_ID },
          body: { caregiverId: CAREGIVER_ID, checkConflicts: false, checkCompliance: false },
          user: makeUser([role], []),
        },
        mockRes,
        nextMock
      );

      expect(statusMock).not.toHaveBeenCalledWith(403);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
        })
      );
    }
  );

  it('allows COORDINATOR with empty branchIds (no branch restriction) to assign caregiver', async () => {
    mockHappyPathQueries(BRANCH_A);
    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    await runHandlers(
      handlers,
      {
        params: { id: VISIT_ID },
        body: { caregiverId: CAREGIVER_ID, checkConflicts: false, checkCompliance: false },
        user: makeUser(['COORDINATOR'], []),
      },
      mockRes,
      nextMock
    );

    expect(statusMock).not.toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      })
    );
  });

  it('allows branch-scoped COORDINATOR when visit has null branch_id', async () => {
    mockHappyPathQueries(null);
    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    await runHandlers(
      handlers,
      {
        params: { id: VISIT_ID },
        body: { caregiverId: CAREGIVER_ID, checkConflicts: false, checkCompliance: false },
        user: makeUser(['COORDINATOR'], [BRANCH_A]),
      },
      mockRes,
      nextMock
    );

    expect(statusMock).not.toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
      })
    );
  });

  it('rejects branch-scoped COORDINATOR for a visit in an unauthorized branch', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: VISIT_ID,
          organization_id: ORG_ID,
          branch_id: BRANCH_B,
          scheduled_date: new Date('2026-12-03T00:00:00Z'),
          scheduled_start_time: '09:00:00',
          scheduled_end_time: '10:00:00',
          status: 'SCHEDULED',
        },
      ],
      rowCount: 1,
    });

    const router = createVisitRouter(mockDb);
    const handlers = findRouteHandlers(router, 'put', '/:id/assign');

    await runHandlers(
      handlers,
      {
        params: { id: VISIT_ID },
        body: { caregiverId: CAREGIVER_ID, checkConflicts: false, checkCompliance: false },
        user: makeUser(['COORDINATOR'], [BRANCH_A]),
      },
      mockRes,
      nextMock
    );

    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith({
      success: false,
      error: 'No access to this branch',
    });
  });
});
