/**
 * Route tests for Coordinator/Admin Caregiver Availability & PTO API:
 * - GET /api/caregivers/:id/availability?weekStart=YYYY-MM-DD
 * - PUT /api/caregivers/:id/availability
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual('@folkcare/core');
  return {
    ...actual,
    AuthMiddleware: class MockAuthMiddleware {
      requireAuth = (req: any, res: any, next: any): void => {
        if (!req.user) {
          res.status(401).json({ success: false, error: 'Authentication required', code: 'AUTH_REQUIRED' });
          return;
        }
        next();
      };

      requireRole = (roles: string[]) => (req: any, res: any, next: any): void => {
        const userRoles = req.user?.roles ?? [];
        const hasRole = roles.some((r) => userRoles.includes(r));
        if (!hasRole) {
          res.status(403).json({ success: false, error: 'Insufficient permissions', code: 'INSUFFICIENT_PERMISSIONS' });
          return;
        }
        next();
      };

      requirePermission = (permissions: string[]) => (req: any, res: any, next: any): void => {
        const userPermissions = req.user?.permissions ?? [];
        const hasPermission = permissions.some((p) => userPermissions.includes(p));
        if (!hasPermission) {
          res.status(403).json({ success: false, error: 'Insufficient permissions', code: 'INSUFFICIENT_PERMISSIONS' });
          return;
        }
        next();
      };
    },
  };
});

import express, { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { createCaregiverRouter } from '../caregivers.js';
import { errorHandler } from '../../middleware/error-handler.js';
import type { Database } from '@folkcare/core';
import {
  CaregiverAvailabilityService,
  AvailabilityConflictError,
} from '@folkcare/caregiver-staff';

describe('Coordinator/Admin Caregiver Availability Routes - /api/caregivers/:id/availability', () => {
  let mockDb: Database;
  let currentUser: any;
  const caregiverId = '11111111-1111-4111-8111-111111111111';

  const sampleSchedule = {
    monday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
    tuesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
    wednesday: { available: false },
    thursday: { available: false },
    friday: { available: false },
    saturday: { available: false },
    sunday: { available: false },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    currentUser = {
      userId: 'user-coord-1',
      organizationId: 'org-1',
      roles: ['COORDINATOR'],
      permissions: ['caregivers:read', 'caregivers:update'],
      branchIds: ['branch-1'],
    };

    mockDb = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      transaction: vi.fn().mockImplementation(async (cb) => await cb(mockDb)),
      healthCheck: vi.fn(),
      close: vi.fn(),
    } as unknown as Database;
  });

  function createApp(userOverride?: any): express.Express {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const user = userOverride !== undefined ? userOverride : currentUser;
      if (user) {
        req.headers['authorization'] = 'Bearer fake-token';
        req.user = user;
      }
      next();
    });
    app.use('/api/caregivers', createCaregiverRouter(mockDb));
    app.use(errorHandler);
    return app;
  }

  describe('Authentication & RBAC', () => {
    it('returns 401 when unauthenticated', async () => {
      const app = createApp(null);
      const res = await request(app).get(`/api/caregivers/${caregiverId}/availability?weekStart=2026-11-02`);
      expect(res.status).toBe(401);
    });

    it('returns 403 for CAREGIVER role', async () => {
      const app = createApp({
        userId: 'user-cg-1',
        organizationId: 'org-1',
        roles: ['CAREGIVER'],
        permissions: ['availability:read-own', 'availability:update-own'],
        branchIds: ['branch-1'],
      });
      const res = await request(app).get(`/api/caregivers/${caregiverId}/availability?weekStart=2026-11-02`);
      expect(res.status).toBe(403);
    });

    it('returns 403 for FAMILY role on PUT', async () => {
      const app = createApp({
        userId: 'user-fam-1',
        organizationId: 'org-1',
        roles: ['FAMILY'],
        permissions: ['clients:read'],
        branchIds: [],
      });
      const res = await request(app)
        .put(`/api/caregivers/${caregiverId}/availability`)
        .send({ maxHoursPerWeek: 35 });
      expect(res.status).toBe(403);
    });

    it('returns 403 for non-coordinator/non-admin role (BILLING_CLERK) on PUT', async () => {
      const app = createApp({
        userId: 'user-billing-1',
        organizationId: 'org-1',
        roles: ['BILLING_CLERK'],
        permissions: ['billing:read'],
        branchIds: ['branch-1'],
      });
      const res = await request(app)
        .put(`/api/caregivers/${caregiverId}/availability`)
        .send({ maxHoursPerWeek: 35 });
      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/caregivers/:id/availability', () => {
    it('returns resolved availability, templateSchedule, maxHoursPerWeek, and blackoutDates', async () => {
      const spy = vi
        .spyOn(CaregiverAvailabilityService.prototype, 'getCoordinatorAvailability')
        .mockResolvedValue({
          schedule: sampleSchedule,
          templateSchedule: sampleSchedule,
          maxHoursPerWeek: 40,
          blackoutDates: [{ startDate: '2026-11-26', endDate: '2026-11-27', reason: 'PTO' }],
          editable: true,
          cutoffAt: '2026-11-01T05:00:00.000Z',
          conflicts: [],
          version: 2,
          templateVersion: 1,
          source: 'OVERRIDE',
        });

      const app = createApp();
      const res = await request(app).get(`/api/caregivers/${caregiverId}/availability?weekStart=2026-11-02`);

      expect(res.status).toBe(200);
      expect(res.body.maxHoursPerWeek).toBe(40);
      expect(res.body.blackoutDates).toEqual([
        { startDate: '2026-11-26', endDate: '2026-11-27', reason: 'PTO' },
      ]);
      expect(res.body.editable).toBe(true);
      expect(res.body.source).toBe('OVERRIDE');
      expect(spy).toHaveBeenCalledWith(caregiverId, '2026-11-02', expect.objectContaining({ organizationId: 'org-1' }));
      spy.mockRestore();
    });
  });

  describe('PUT /api/caregivers/:id/availability', () => {
    it('updates templateSchedule, maxHoursPerWeek, blackoutDates, and week override', async () => {
      const spy = vi
        .spyOn(CaregiverAvailabilityService.prototype, 'saveCoordinatorAvailability')
        .mockResolvedValue({
          schedule: sampleSchedule,
          templateSchedule: sampleSchedule,
          maxHoursPerWeek: 38,
          blackoutDates: [{ startDate: '2026-12-24', endDate: '2026-12-26', reason: 'Holiday' }],
          version: 3,
          templateVersion: 2,
          source: 'OVERRIDE',
        });

      const app = createApp();
      const res = await request(app)
        .put(`/api/caregivers/${caregiverId}/availability`)
        .send({
          weekStart: '2026-11-02',
          schedule: sampleSchedule,
          templateSchedule: sampleSchedule,
          maxHoursPerWeek: 38,
          blackoutDates: [{ startDate: '2026-12-24', endDate: '2026-12-26', reason: 'Holiday' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.maxHoursPerWeek).toBe(38);
      expect(res.body.blackoutDates).toHaveLength(1);
      expect(res.body.version).toBe(3);
      expect(res.body.templateVersion).toBe(2);
      spy.mockRestore();
    });

    it('returns 400 on invalid blackoutDates format', async () => {
      const app = createApp();
      const res = await request(app)
        .put(`/api/caregivers/${caregiverId}/availability`)
        .send({
          blackoutDates: [{ startDate: 'not-a-date', endDate: '2026-12-26' }],
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('returns 409 when availability conflicts with booked visits', async () => {
      const spy = vi
        .spyOn(CaregiverAvailabilityService.prototype, 'saveCoordinatorAvailability')
        .mockRejectedValue(
          new AvailabilityConflictError([
            { visitId: 'visit-1', date: '2026-11-02', start: '09:00', end: '12:00' },
          ])
        );

      const app = createApp();
      const res = await request(app)
        .put(`/api/caregivers/${caregiverId}/availability`)
        .send({
          blackoutDates: [{ startDate: '2026-11-02', endDate: '2026-11-02', reason: 'PTO' }],
        });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('AVAILABILITY_CONFLICT_BOOKED_VISITS');
      expect(res.body.conflicts).toHaveLength(1);
      spy.mockRestore();
    });
  });
});
