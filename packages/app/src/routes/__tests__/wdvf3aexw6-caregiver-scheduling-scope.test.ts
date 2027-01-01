/**
 * Regression tests for wdvf3aexw6 [SCH-15]:
 * Enforce server-side caregiver scoping on GET /api/visits and GET /api/visits/calendar
 * so caregivers only receive visit cards where they are the assigned caregiver.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import type { Pool } from 'pg';
import type { Database } from '@folkcare/core';
import { ScheduleRepository } from '@folkcare/scheduling-visits';
import { createVisitRouter } from '../visits.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const CAREGIVER_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAREGIVER_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLIENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function getRouteHandler(
  router: ReturnType<typeof createVisitRouter>,
  path: string,
  method: 'get'
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  const layer = router.stack.find(
    (entry: { route?: { path?: string; methods?: Record<string, boolean> } }) =>
      entry.route?.path === path && Boolean(entry.route.methods?.get)
  );
  if (!layer?.route) {
    throw new Error(`Route ${method.toUpperCase()} ${path} not found`);
  }
  const stack = layer.route.stack;
  const lastLayer = stack[stack.length - 1];
  if (!lastLayer) {
    throw new Error(`No handler registered for ${method.toUpperCase()} ${path}`);
  }
  return lastLayer.handle as (
    req: Request,
    res: Response,
    next: NextFunction
  ) => Promise<void>;
}

describe('[wdvf3aexw6][SCH-15] caregiver scheduling scope', () => {
  let mockDb: Database;
  let queryMock: ReturnType<typeof vi.fn>;
  let mockPool: Pool;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;
  let res: Response;
  let next: NextFunction;

  beforeEach(() => {
    mockPool = {} as Pool;
    queryMock = vi.fn().mockResolvedValue({ rows: [] });
    mockDb = {
      query: queryMock,
      getPool: vi.fn().mockReturnValue(mockPool),
    } as unknown as Database;

    jsonMock = vi.fn();
    statusMock = vi.fn().mockReturnThis();
    res = { json: jsonMock, status: statusMock } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('GET /api/visits', () => {
    it('filters SQL query to assigned_caregiver_id for Caregiver A', async () => {
      const visitA = {
        id: 'visit-a',
        organization_id: ORG_ID,
        client_id: CLIENT_ID,
        assigned_caregiver_id: CAREGIVER_A_ID,
      };
      queryMock.mockResolvedValueOnce({ rows: [visitA] });

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-cg-a',
          email: 'cga@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['CAREGIVER'],
          permissions: ['visits:read'],
          caregiverId: CAREGIVER_A_ID,
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(queryMock).toHaveBeenCalledTimes(1);
      const [sql, params] = queryMock.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('v.assigned_caregiver_id = $2');
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe(CAREGIVER_A_ID);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [expect.objectContaining({ id: 'visit-a' })],
          meta: expect.objectContaining({ count: 1 }),
        })
      );
    });

    it('fails closed with empty result when a caregiver has no linked caregiverId', async () => {
      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-cg-unlinked',
          email: 'unlinked@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['CAREGIVER'],
          permissions: ['visits:read'],
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(queryMock).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [],
          meta: expect.objectContaining({ count: 0 }),
        })
      );
    });

    it('returns empty list when caregiver has zero assigned visits in range', async () => {
      queryMock.mockResolvedValueOnce({ rows: [] });

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-cg-a',
          email: 'cga@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['CAREGIVER'],
          permissions: ['visits:read'],
          caregiverId: CAREGIVER_A_ID,
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [],
          meta: expect.objectContaining({ count: 0 }),
        })
      );
    });

    it('does not add caregiver filter for ADMIN role', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [
          { id: 'visit-a', assigned_caregiver_id: CAREGIVER_A_ID },
          { id: 'visit-b', assigned_caregiver_id: CAREGIVER_B_ID },
          { id: 'visit-unassigned', assigned_caregiver_id: null },
        ],
      });

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-admin',
          email: 'admin@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['ADMIN'],
          permissions: ['visits:read'],
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      const [sql] = queryMock.mock.calls[0] as [string, unknown[]];
      expect(sql).not.toContain('v.assigned_caregiver_id = $');
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          meta: expect.objectContaining({ count: 3 }),
        })
      );
    });
  });

  describe('GET /api/visits/calendar', () => {
    const sampleVisits = [
      { id: 'visit-a', clientId: CLIENT_ID, assignedCaregiverId: CAREGIVER_A_ID },
      { id: 'visit-b', clientId: CLIENT_ID, assignedCaregiverId: CAREGIVER_B_ID },
      { id: 'visit-unassigned', clientId: CLIENT_ID, assignedCaregiverId: null },
    ];

    it('returns only Caregiver A assigned visits and accurate meta.count', async () => {
      vi.spyOn(ScheduleRepository.prototype, 'getVisitsByDateRange').mockResolvedValueOnce(
        sampleVisits as never
      );

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/calendar', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-cg-a',
          email: 'cga@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['CAREGIVER'],
          permissions: ['visits:read'],
          caregiverId: CAREGIVER_A_ID,
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [expect.objectContaining({ id: 'visit-a' })],
          meta: expect.objectContaining({ count: 1 }),
        })
      );
    });

    it('returns all visits for elevated ADMIN role', async () => {
      vi.spyOn(ScheduleRepository.prototype, 'getVisitsByDateRange').mockResolvedValueOnce(
        sampleVisits as never
      );

      const router = createVisitRouter(mockDb);
      const handler = getRouteHandler(router, '/calendar', 'get');

      const req = {
        query: { start_date: '2026-12-01', end_date: '2026-12-31' },
        user: {
          userId: 'user-admin',
          email: 'admin@example.com',
          tokenVersion: 0,
          organizationId: ORG_ID,
          branchIds: [],
          roles: ['ADMIN'],
          permissions: ['visits:read'],
        },
      } as unknown as Request;

      await handler(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          meta: expect.objectContaining({ count: 3 }),
        })
      );
    });
  });
});
