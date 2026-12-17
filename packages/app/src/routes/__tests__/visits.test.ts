/**
 * Visit Routes Tests
 *
 * Tests for visit API endpoints including my-visits, calendar, assignments, and notes
 */

 

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createVisitRouter } from '../visits';
import { ScheduleRepository } from '@folkcare/scheduling-visits';
import { ComplianceAutopilotService, type Database } from '@folkcare/core';
import type { Request, Response, NextFunction } from 'express';
import type { Pool } from 'pg';

describe('Visit Routes', () => {
  let mockDb: Database;
  let mockPool: Pool;
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let jsonMock: ReturnType<typeof vi.fn>;
  let statusMock: ReturnType<typeof vi.fn>;
  let nextMock: NextFunction;

  beforeEach(() => {
    // Mock pool
    mockPool = {} as Pool;

    // Mock database
    mockDb = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      getPool: vi.fn().mockReturnValue(mockPool),
    } as unknown as Database;

    // Mock response
    jsonMock = vi.fn();
    statusMock = vi.fn().mockReturnThis();
    mockResponse = {
      json: jsonMock,
      status: statusMock,
    } as unknown as Response;

    // Mock next function
    nextMock = vi.fn();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('GET /my-visits', () => {
    beforeEach(() => {
      mockRequest = {
        query: {
          start_date: '2025-01-01',
          end_date: '2025-01-31',
        },
        user: {
          userId: 'user-123',
          email: 'user@example.com',
          tokenVersion: 0,
          organizationId: 'org-123',
          branchIds: ['branch-123'],
          roles: ['CAREGIVER'],
          permissions: ['visits:read'],
        },
      };
    });

    it('should lookup caregiver record by context or user_id (never by email)', async () => {
      // NOTE: Full integration test would require mocking ScheduleRepository
      // This test verifies that the route exists and is properly configured
      const router = createVisitRouter(mockDb);
      const myVisitsRoute = router.stack.find((layer: any) =>
        layer.route?.path === '/my-visits'
      );

      expect(myVisitsRoute).toBeDefined();
      expect(myVisitsRoute?.route?.path).toBe('/my-visits');
    });

    it('should never query users or caregivers by email', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({ rows: [] } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;
      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      // Verify no queries had 'email' in SQL
      for (const call of vi.mocked(mockDb.query).mock.calls) {
        const sql = (call[0] as string).toLowerCase();
        expect(sql).not.toContain('email');
      }
      expect(mockDb.query).toHaveBeenCalledWith(
        expect.stringContaining("SELECT id FROM caregivers WHERE user_id = $1 AND portal_access_status = 'ACTIVE' AND deleted_at IS NULL"),
        ['user-123']
      );
    });

    it('should use context.caregiverId directly without querying db when present', async () => {
      mockRequest.user = {
        ...mockRequest.user,
        caregiverId: 'cg-from-context',
      } as any;

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;
      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      // Should not have queried caregivers table because caregiverId was in context
      for (const call of vi.mocked(mockDb.query).mock.calls) {
        const sql = (call[0] as string).toLowerCase();
        expect(sql).not.toContain('from caregivers');
      }
    });

    it('should return empty array for user without caregiver record', async () => {
      // Mock caregiver lookup - no results
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [],
          meta: expect.objectContaining({
            count: 0,
            message: 'No caregiver record found for this user',
          }),
        })
      );
    });

    it('should return 400 for missing start_date', async () => {
      mockRequest.query = { end_date: '2025-01-31' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Missing required parameters: start_date and end_date',
        })
      );
    });

    it('should return 400 for invalid date format', async () => {
      mockRequest.query = { start_date: 'invalid', end_date: '2025-01-31' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Invalid date format. Use YYYY-MM-DD format',
        })
      );
    });

    it('should return 400 for date range exceeding 31 days', async () => {
      mockRequest.query = { start_date: '2025-01-01', end_date: '2025-03-01' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Date range cannot exceed 31 days',
        })
      );
    });

    it('should return 400 for end date before start date', async () => {
      mockRequest.query = { start_date: '2025-01-31', end_date: '2025-01-01' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'End date must be after start date',
        })
      );
    });

    it('should return empty array when caregiver record not found', async () => {
      // Mock caregiver lookup - no results
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/my-visits')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: [],
          meta: expect.objectContaining({
            count: 0,
            message: 'No caregiver record found for this user',
          }),
        })
      );
    });
  });

  describe('GET /calendar', () => {
    beforeEach(() => {
      mockRequest = {
        query: {
          start_date: '2025-01-01',
          end_date: '2025-01-31',
        },
        user: {
          userId: 'user-123',
          email: 'user@example.com',
          tokenVersion: 0,
          organizationId: 'org-123',
          branchIds: ['branch-123'],
          roles: ['COORDINATOR'],
          permissions: ['visits:read'],
        },
      };
    });

    it('should have calendar route configured', async () => {
      // NOTE: Full integration test would require mocking ScheduleRepository
      // This test verifies that the route exists and is properly configured
      const router = createVisitRouter(mockDb);
      const calendarRoute = router.stack.find((layer: any) =>
        layer.route?.path === '/calendar'
      );

      expect(calendarRoute).toBeDefined();
      expect(calendarRoute?.route?.path).toBe('/calendar');
    });

    it('should return 400 for date range exceeding 60 days', async () => {
      mockRequest.query = { start_date: '2025-01-01', end_date: '2025-04-01' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/calendar')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Date range cannot exceed 60 days',
        })
      );
    });

    it('should return 400 when organization_id is missing', async () => {
      mockRequest.user = {
        userId: 'user-123',
        email: 'user@example.com',
        tokenVersion: 0,
        organizationId: undefined as unknown as string, // token without an org claim
        branchIds: ['branch-123'],
        roles: ['COORDINATOR'],
        permissions: ['visits:read'],
      };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/calendar')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Organization ID is required for this endpoint',
        })
      );
    });

    it('should return 400 when organization_id is invalid UUID', async () => {
      mockRequest.user = {
        userId: 'user-123',
        email: 'user@example.com',
        tokenVersion: 0,
        organizationId: 'invalid-uuid',
        branchIds: ['branch-123'],
        roles: ['COORDINATOR'],
        permissions: ['visits:read'],
      };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/calendar')?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Invalid organization ID format',
        })
      );
    });
  });

  describe('PUT /:id/assign', () => {
    beforeEach(() => {
      mockRequest = {
        params: { id: 'visit-123' },
        body: {
          caregiverId: 'caregiver-456',
          checkConflicts: true,
          checkCompliance: false, // Skip compliance checks in tests (not mocked)
        },
        user: {
          userId: 'user-123',
          email: 'user@example.com',
          tokenVersion: 0,
          organizationId: '550e8400-e29b-41d4-a716-446655440000',
          branchIds: ['branch-123'],
          roles: ['COORDINATOR'],
          permissions: ['visits:update'],
        },
      };
    });

    it('logs compliance override to audit_events using valid schema columns when supervisor forces assignment (wdvf3acxk9)', async () => {
      vi.spyOn(
        ComplianceAutopilotService.prototype,
        'canCaregiverBeScheduled'
      ).mockResolvedValueOnce({
        canSchedule: false,
        blockingIssues: ['Expired CPR certification'],
        warnings: [],
      } as any);

      mockRequest.body = {
        caregiverId: 'caregiver-456',
        checkConflicts: false,
        checkCompliance: true,
        forceAssignment: true,
        overrideReason: 'Urgent coverage approved by RN supervisor',
      };

      vi.mocked(mockDb.query)
        // Mock visit lookup
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            organization_id: '550e8400-e29b-41d4-a716-446655440000',
            branch_id: 'branch-123',
            scheduled_date: new Date('2025-01-15'),
            scheduled_start_time: '09:00:00',
            scheduled_end_time: '10:00:00',
            status: 'UNASSIGNED',
          }],
        } as any)
        // Mock caregiver lookup
        .mockResolvedValueOnce({
          rows: [{ id: 'caregiver-456', first_name: 'Jane', last_name: 'Doe', status: 'ACTIVE' }],
        } as any)
        // Mock audit_events insert
        .mockResolvedValueOnce({ rows: [] } as any)
        // Mock assignment update
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            assigned_caregiver_id: 'caregiver-456',
            status: 'ASSIGNED',
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/assign')?.route?.stack.find((s: any) => s.method === 'put')?.handle;
      if (!handler) {
        throw new Error('Handler not found');
      }
      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
      const auditCall = vi.mocked(mockDb.query).mock.calls.find(([sql]) =>
        typeof sql === 'string' && sql.includes('INSERT INTO audit_events')
      );
      expect(auditCall).toBeDefined();
      const [auditSql, auditParams] = auditCall!;
      expect(auditSql).toContain('event_id, timestamp, organization_id, user_id, event_type');
      expect(auditSql).toContain('resource, resource_id, action, result, metadata');
      expect(auditSql).not.toContain('entity_type');
      expect(auditSql).not.toContain('entity_id');
      expect(auditSql).not.toContain('details');
      expect(auditSql).not.toContain('created_at');
      expect(auditParams).toEqual([
        '550e8400-e29b-41d4-a716-446655440000',
        'user-123',
        'DATA_MODIFICATION',
        'VISIT',
        'visit-123',
        'COMPLIANCE_OVERRIDE',
        'SUCCESS',
        expect.any(String),
      ]);
    });

    it('should assign caregiver to visit successfully', async () => {
      // Mock visit lookup
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            organization_id: '550e8400-e29b-41d4-a716-446655440000',
            branch_id: 'branch-123',
            scheduled_date: new Date('2025-01-15'),
            scheduled_start_time: '09:00:00',
            scheduled_end_time: '10:00:00',
            status: 'UNASSIGNED',
          }],
        } as any)
        // Mock caregiver lookup
        .mockResolvedValueOnce({
          rows: [{ id: 'caregiver-456', status: 'ACTIVE' }],
        } as any)
        // Mock conflict check
        .mockResolvedValueOnce({
          rows: [],
        } as any)
        // Mock assignment update
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            assigned_caregiver_id: 'caregiver-456',
            status: 'ASSIGNED',
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/assign')?.route?.stack.find((s: any) => s.method === 'put')?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: 'visit-123',
            assigned_caregiver_id: 'caregiver-456',
            status: 'ASSIGNED',
          }),
        })
      );
    });

    it('should return 400 for missing caregiverId', async () => {
      mockRequest.body = { checkConflicts: true };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/assign')?.route?.stack.find((s: any) => s.method === 'put')?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'caregiverId is required',
        })
      );
    });

    it('should return 404 for non-existent visit', async () => {
      // Mock visit lookup - no results
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/assign')?.route?.stack.find((s: any) => s.method === 'put')?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Visit not found',
        })
      );
    });

    it('should return 409 for scheduling conflicts', async () => {
      // Mock visit lookup
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            organization_id: '550e8400-e29b-41d4-a716-446655440000',
            branch_id: 'branch-123',
            scheduled_date: new Date('2025-01-15'),
            scheduled_start_time: '09:00:00',
            scheduled_end_time: '10:00:00',
            status: 'UNASSIGNED',
          }],
        } as any)
        // Mock caregiver lookup
        .mockResolvedValueOnce({
          rows: [{ id: 'caregiver-456', status: 'ACTIVE' }],
        } as any)
        // Mock conflict check - conflicts found
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-789',
            scheduled_start_time: '09:30:00',
            scheduled_end_time: '11:00:00',
            client_id: 'client-999',
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/assign')?.route?.stack.find((s: any) => s.method === 'put')?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(409);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Scheduling conflict detected',
          conflicts: expect.any(Array),
        })
      );
    });
  });

  describe('POST /:id/notes', () => {
    beforeEach(() => {
      mockRequest = {
        params: { id: 'visit-123' },
        body: {
          noteType: 'GENERAL',
          noteText: 'Client was happy and engaged during the visit.',
          clientMood: 'GOOD',
          activitiesPerformed: ['MEAL_PREP', 'LIGHT_HOUSEKEEPING'],
          isIncident: false,
        },
        user: {
          userId: 'user-123',
          email: 'user@example.com',
          tokenVersion: 0,
          organizationId: 'org-123',
          branchIds: ['branch-123'],
          roles: ['CAREGIVER'],
          permissions: ['visit_notes:create'],
        },
      };
    });

    it('should create visit note successfully', async () => {
      // Mock visit lookup
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            assigned_caregiver_id: 'caregiver-456',
            organization_id: '550e8400-e29b-41d4-a716-446655440000',
            status: 'COMPLETED',
          }],
        } as any)
        // Mock caregiver lookup
        .mockResolvedValueOnce({
          rows: [{ id: 'caregiver-456' }],
        } as any)
        // Mock note insertion
        .mockResolvedValueOnce({
          rows: [{
            id: 'note-789',
            visit_id: 'visit-123',
            note_type: 'GENERAL',
            note_text: 'Client was happy and engaged during the visit.',
            client_mood: 'GOOD',
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(201);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: 'note-789',
            visit_id: 'visit-123',
          }),
        })
      );
    });

    it('should return 400 for missing noteText', async () => {
      mockRequest.body = {
        noteType: 'GENERAL',
        clientMood: 'GOOD',
      };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'noteText is required',
        })
      );
    });

    it('should return 400 for incident without severity', async () => {
      mockRequest.body = {
        noteText: 'Client fell.',
        isIncident: true,
        // Missing incidentSeverity
      };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'incidentSeverity is required when isIncident is true',
        })
      );
    });

    it('should return 404 for non-existent visit', async () => {
      // Mock visit lookup - no results
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Visit not found',
        })
      );
    });

    it('should return 400 for visit without assigned caregiver', async () => {
      // Mock visit lookup - visit with no caregiver
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: 'visit-123',
          assigned_caregiver_id: null,
          organization_id: 'org-123',
          status: 'UNASSIGNED',
        }],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Visit is not assigned to a caregiver',
        })
      );
    });

    it('should allow coordinator/admin to create note on unassigned visit', async () => {
      mockRequest.user = {
        userId: 'admin-123',
        email: 'admin@example.com',
        tokenVersion: 0,
        organizationId: 'org-123',
        branchIds: ['branch-123'],
        roles: ['COORDINATOR'],
        permissions: ['visits:update'],
      };

      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            assigned_caregiver_id: null,
            organization_id: 'org-123',
            status: 'UNASSIGNED',
          }],
        } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'note-999',
            visit_id: 'visit-123',
            caregiver_id: null,
            note_type: 'GENERAL',
            note_text: 'Client was happy and engaged during the visit.',
            created_at: '2026-11-22T01:00:00Z',
            created_by: 'admin-123',
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.post)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(201);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: 'note-999',
            visitId: 'visit-123',
            noteText: 'Client was happy and engaged during the visit.',
          }),
        })
      );
    });
  });

  describe('GET /:id/notes', () => {
    beforeEach(() => {
      mockRequest = {
        params: { id: 'visit-123' },
        user: {
          userId: 'user-123',
          email: 'coordinator@example.com',
          tokenVersion: 0,
          organizationId: 'org-123',
          branchIds: ['branch-123'],
          roles: ['COORDINATOR'],
          permissions: ['visits:read'],
        },
      };
    });

    it('should return visit notes with author metadata', async () => {
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: 'visit-123',
            assigned_caregiver_id: 'caregiver-456',
            organization_id: 'org-123',
            status: 'SCHEDULED',
          }],
        } as any)
        .mockResolvedValueOnce({
          rows: [{
            id: 'note-1',
            visit_id: 'visit-123',
            caregiver_id: 'caregiver-456',
            note_type: 'CLINICAL',
            note_text: 'Vitals stable.',
            note_html: null,
            activities_performed: [],
            client_mood: 'GOOD',
            client_condition_notes: null,
            is_incident: false,
            incident_severity: null,
            incident_description: null,
            created_at: '2026-11-22T01:00:00Z',
            updated_at: '2026-11-22T01:00:00Z',
            created_by: 'user-123',
            author_first_name: 'Jane',
            author_last_name: 'Coordinator',
            author_email: 'coordinator@example.com',
            author_roles: ['COORDINATOR'],
          }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.get)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith({
        success: true,
        data: [
          expect.objectContaining({
            id: 'note-1',
            visitId: 'visit-123',
            noteType: 'CLINICAL',
            noteText: 'Vitals stable.',
            authorName: 'Jane Coordinator',
            authorRole: 'COORDINATOR',
          }),
        ],
      });
    });

    it('should return 404 when visit belongs to another organization', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: 'visit-123',
          assigned_caregiver_id: null,
          organization_id: 'other-org-999',
          status: 'SCHEDULED',
        }],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find((layer: any) => layer.route?.path === '/:id/notes' && layer.route?.methods?.get)?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Visit not found',
        })
      );
    });
  });

  describe('PUT /:id and PATCH /:id (Edit Scheduled Visit)', () => {
    const validVisitId = '550e8400-e29b-41d4-a716-446655440001';
    const validOrgId = '550e8400-e29b-41d4-a716-446655440000';
    const validCaregiverId = '550e8400-e29b-41d4-a716-446655440002';

    beforeEach(() => {
      mockRequest = {
        params: { id: validVisitId },
        body: {
          scheduledDate: '2026-10-25',
          scheduledStartTime: '18:10',
          scheduledEndTime: '21:10',
          duration: 180,
          caregiverId: validCaregiverId,
          visitType: 'CONCIERGE',
          notes: 'Concierge visit - Margaret Thompson',
        },
        user: {
          userId: 'user-coordinator-1',
          email: 'coordinator@example.com',
          tokenVersion: 0,
          organizationId: validOrgId,
          branchIds: ['branch-123'],
          roles: ['COORDINATOR'],
          permissions: ['visits:update'],
        },
        ip: '127.0.0.1',
        get: vi.fn().mockReturnValue('test-user-agent'),
      };
    });

    it('should edit a scheduled visit successfully with audit logging', async () => {
      // Mock existing visit lookup
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [{
            id: validVisitId,
            organization_id: validOrgId,
            client_id: '550e8400-e29b-41d4-a716-446655440099',
            assigned_caregiver_id: null,
            assignment_method: null,
            service_type_id: 'svc-respite',
            service_type_name: 'Respite Care',
            visit_type: 'HOME_CARE',
            scheduled_date: '2026-10-20',
            scheduled_start_time: '14:00:00',
            scheduled_end_time: '16:00:00',
            scheduled_duration: 120,
            status: 'UNASSIGNED',
            actual_start_time: null,
            internal_notes: null,
            client_instructions: null,
          }],
        } as any)
        // Mock caregiver lookup
        .mockResolvedValueOnce({
          rows: [{ id: validCaregiverId, status: 'ACTIVE' }],
        } as any)
        // Mock visit update
        .mockResolvedValueOnce({
          rows: [{
            id: validVisitId,
            organization_id: validOrgId,
            client_id: '550e8400-e29b-41d4-a716-446655440099',
            assigned_caregiver_id: validCaregiverId,
            assignment_method: 'MANUAL',
            service_type_id: 'svc-respite',
            service_type_name: 'Respite Care',
            visit_type: 'CONCIERGE',
            scheduled_date: '2026-10-25',
            scheduled_start_time: '18:10',
            scheduled_end_time: '21:10',
            scheduled_duration: 180,
            status: 'ASSIGNED',
            internal_notes: 'Concierge visit - Margaret Thompson',
          }],
        } as any)
        // Mock audit event insert
        .mockResolvedValueOnce({ rows: [] } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) {
        throw new Error('Handler not found');
      }

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: validVisitId,
            visit_type: 'CONCIERGE',
            scheduled_duration: 180,
            status: 'ASSIGNED',
          }),
        })
      );
    });

    it('writes notes to visits.internal_notes only (visits has no `notes` column)', async () => {
      // Regression: the UPDATE also set `notes = $9`; Postgres rejects it with
      // `column "notes" of relation "visits" does not exist`, so every save of the
      // Edit Scheduled Visit modal returned 500. Mocked db.query never ran the SQL.
      const existingRow = {
        id: validVisitId,
        organization_id: validOrgId,
        client_id: '550e8400-e29b-41d4-a716-446655440099',
        assigned_caregiver_id: null,
        assignment_method: null,
        service_type_id: 'svc-respite',
        service_type_name: 'Respite Care',
        visit_type: 'HOME_CARE',
        scheduled_date: '2026-10-20',
        scheduled_start_time: '14:00:00',
        scheduled_end_time: '16:00:00',
        scheduled_duration: 120,
        status: 'UNASSIGNED',
        actual_start_time: null,
        internal_notes: null,
        client_instructions: null,
      };
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({ rows: [existingRow] } as any)
        .mockResolvedValueOnce({ rows: [{ id: validCaregiverId, status: 'ACTIVE' }] } as any)
        .mockResolvedValueOnce({ rows: [{ ...existingRow, internal_notes: 'n' }] } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;
      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      const updateCall = vi
        .mocked(mockDb.query)
        .mock.calls.find(
          ([sql]) => typeof sql === 'string' && sql.toLowerCase().includes('update visits')
        );
      expect(updateCall).toBeDefined();
      const [sql, params] = updateCall as [string, unknown[]];

      // Column on the left of each `col = ...` line of the SET list (one per line in
      // the handler's SQL; avoids splitting on the comma inside COALESCE(version, 1)).
      const lowerSql = sql.toLowerCase();
      const setClause = sql.slice(lowerSql.indexOf('set') + 3, lowerSql.indexOf('where'));
      const writtenColumns = setClause
        .split('\n')
        .map((line) => line.split('=')[0]?.trim())
        .filter((column): column is string => column !== undefined && column !== '');
      expect(writtenColumns).toContain('internal_notes');
      expect(writtenColumns).not.toContain('notes');
      expect(params).toContain('Concierge visit - Margaret Thompson');
      expect(nextMock).not.toHaveBeenCalled();
    });

    it('keeps assignment_method non-null when unassigning an already assigned visit (wdvf3ae8bb)', async () => {
      // Regression: visits.assignment_method is NOT NULL DEFAULT 'MANUAL' with a CHECK
      // constraint. Unassigning via EditVisitModal sends assignedCaregiverId: null, and
      // setting assignment_method = null caused PostgreSQL to reject the UPDATE with 23502
      // (not-null violation), returning 500 Internal Server Error.
      mockRequest.body = {
        scheduledDate: '2026-10-20',
        scheduledStartTime: '14:00',
        scheduledEndTime: '16:00',
        duration: 120,
        caregiverId: null,
        assignedCaregiverId: null,
        visitType: 'HOME_CARE',
        notes: 'Unassigning caregiver',
      };

      const existingRow = {
        id: validVisitId,
        organization_id: validOrgId,
        client_id: '550e8400-e29b-41d4-a716-446655440099',
        assigned_caregiver_id: validCaregiverId,
        assignment_method: 'MANUAL',
        service_type_id: 'svc-respite',
        service_type_name: 'Respite Care',
        visit_type: 'HOME_CARE',
        scheduled_date: '2026-10-20',
        scheduled_start_time: '14:00:00',
        scheduled_end_time: '16:00:00',
        scheduled_duration: 120,
        status: 'ASSIGNED',
        actual_start_time: null,
        internal_notes: null,
        client_instructions: null,
      };

      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({ rows: [existingRow] } as any)
        .mockResolvedValueOnce({
          rows: [
            {
              ...existingRow,
              assigned_caregiver_id: null,
              assignment_method: 'MANUAL',
              status: 'UNASSIGNED',
              internal_notes: 'Unassigning caregiver',
            },
          ],
        } as any)
        .mockResolvedValueOnce({ rows: [] } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;
      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      const updateCall = vi
        .mocked(mockDb.query)
        .mock.calls.find(
          ([sql]) => typeof sql === 'string' && sql.toLowerCase().includes('update visits')
        );
      expect(updateCall).toBeDefined();
      const [, params] = updateCall as [string, unknown[]];

      // $6 = assigned_caregiver_id, $7 = assignment_method, $8 = status
      expect(params[5]).toBeNull();
      expect(params[6]).toBe('MANUAL');
      expect(params[7]).toBe('UNASSIGNED');
      expect(nextMock).not.toHaveBeenCalled();
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            id: validVisitId,
            assigned_caregiver_id: null,
            assignment_method: 'MANUAL',
            status: 'UNASSIGNED',
          }),
        })
      );
    });

    it('should return 400 for invalid visit ID format', async () => {
      mockRequest.params = { id: 'invalid-id' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Invalid visit ID format',
        })
      );
    });

    it('should return 403 when user lacks scheduling permissions', async () => {
      mockRequest.user = {
        userId: 'user-family-1',
        email: 'family@example.com',
        tokenVersion: 0,
        organizationId: validOrgId,
        branchIds: [],
        roles: ['FAMILY'],
        permissions: ['visits:read'],
      };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(403);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'PERMISSION_DENIED',
        })
      );
    });

    it('should return 404 for non-existent visit', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({ rows: [] } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(404);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Visit not found',
        })
      );
    });

    it('should return 422 when visit is COMPLETED (locked visit)', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: validVisitId,
          organization_id: validOrgId,
          status: 'COMPLETED',
          actual_start_time: '2026-10-25T18:10:00Z',
        }],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(422);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'VISIT_LOCKED',
        })
      );
    });

    it('should return 422 when visit has recorded actual_start_time (EVV locked)', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: validVisitId,
          organization_id: validOrgId,
          status: 'IN_PROGRESS',
          actual_start_time: '2026-10-25T18:10:00Z',
        }],
      } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(422);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          code: 'VISIT_LOCKED_EVV',
        })
      );
    });

    it('should return 400 for invalid scheduledDate format', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: validVisitId,
          organization_id: validOrgId,
          status: 'SCHEDULED',
          actual_start_time: null,
        }],
      } as any);

      mockRequest.body = { scheduledDate: '25-10-2026' }; // Invalid format

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'scheduledDate must be in YYYY-MM-DD format',
        })
      );
    });

    it('should return 400 for duration out of bounds', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: validVisitId,
          organization_id: validOrgId,
          status: 'SCHEDULED',
          actual_start_time: null,
          scheduled_date: '2026-10-25',
          scheduled_start_time: '10:00',
        }],
      } as any);

      mockRequest.body = { duration: 5 }; // Minimum is 15 minutes

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: 'Scheduled duration must be between 15 and 1440 minutes',
        })
      );
    });

    it('should return 400 for invalid visitType', async () => {
      vi.mocked(mockDb.query).mockResolvedValueOnce({
        rows: [{
          id: validVisitId,
          organization_id: validOrgId,
          status: 'SCHEDULED',
          actual_start_time: null,
          scheduled_date: '2026-10-25',
          scheduled_start_time: '10:00',
        }],
      } as any);

      mockRequest.body = { visitType: 'INVALID_TYPE' };

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      if (!handler) throw new Error('Handler not found');

      await handler(mockRequest as Request, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.stringContaining('Invalid visitType'),
        })
      );
    });

    it.each(['REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT'])(
      'should return 400 when PUT /:id receives legacy visitType %s',
      async (legacyVisitType) => {
        vi.mocked(mockDb.query).mockResolvedValueOnce({
          rows: [{
            id: validVisitId,
            organization_id: validOrgId,
            status: 'SCHEDULED',
            actual_start_time: null,
            scheduled_date: '2026-10-25',
            scheduled_start_time: '10:00',
          }],
        } as any);

        mockRequest.body = { visitType: legacyVisitType };

        const router = createVisitRouter(mockDb);
        const handler = router.stack.find(
          (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
        )?.route?.stack[0]?.handle;

        if (!handler) throw new Error('Handler not found');

        await handler(mockRequest as Request, mockResponse as Response, nextMock);

        expect(statusMock).toHaveBeenCalledWith(400);
        expect(jsonMock).toHaveBeenCalledWith(
          expect.objectContaining({
            success: false,
            error: expect.stringContaining('Invalid visitType'),
          })
        );
      }
    );

    it.each(['HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT', 'CONCIERGE'])(
      'should accept canonical visitType %s on PUT /:id',
      async (canonicalVisitType) => {
        vi.mocked(mockDb.query)
          .mockResolvedValueOnce({
            rows: [{
              id: validVisitId,
              organization_id: validOrgId,
              client_id: '550e8400-e29b-41d4-a716-446655440099',
              assigned_caregiver_id: null,
              assignment_method: 'MANUAL',
              service_type_id: 'svc-respite',
              service_type_name: 'Personal Care',
              visit_type: 'HOME_CARE',
              scheduled_date: '2026-10-25',
              scheduled_start_time: '10:00',
              scheduled_end_time: '12:00',
              scheduled_duration: 120,
              status: 'SCHEDULED',
              actual_start_time: null,
              internal_notes: null,
              client_instructions: null,
            }],
          } as any)
          .mockResolvedValueOnce({
            rows: [{
              id: validVisitId,
              organization_id: validOrgId,
              visit_type: canonicalVisitType,
              scheduled_date: '2026-10-25',
              scheduled_start_time: '10:00',
              scheduled_end_time: '12:00',
              scheduled_duration: 120,
              status: 'SCHEDULED',
            }],
          } as any)
          .mockResolvedValueOnce({ rows: [] } as any);

        mockRequest.body = { visitType: canonicalVisitType };

        const router = createVisitRouter(mockDb);
        const handler = router.stack.find(
          (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
        )?.route?.stack[0]?.handle;

        if (!handler) throw new Error('Handler not found');

        await handler(mockRequest as Request, mockResponse as Response, nextMock);

        expect(statusMock).not.toHaveBeenCalledWith(400);
        expect(jsonMock).toHaveBeenCalledWith(
          expect.objectContaining({
            success: true,
            data: expect.objectContaining({
              visit_type: canonicalVisitType,
            }),
          })
        );
      }
    );
  });

  describe('POST / (Create Visit)', () => {
    it('should create visit with valid fields and client address/branch resolution', async () => {
      const mockReq = {
        body: {
          clientId: 'c1234567-0000-0000-0000-000000000001',
          serviceTypeId: 'personal-care',
          serviceTypeName: 'Personal Care / Companionship',
          visitType: 'HOME_CARE',
          scheduledDate: '2026-10-25',
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
          notes: 'Test internal notes',
          clientInstructions: 'Ring doorbell twice',
        },
        user: {
          userId: '00000000-0000-0000-0000-000000000001',
          organizationId: '00000000-0000-0000-0000-000000000001',
          branchIds: ['00000000-0000-0000-0000-000000000002'],
          roles: ['COORDINATOR'],
          permissions: ['visits:write'],
        },
      } as unknown as Request;

      // Mock client check
      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'c1234567-0000-0000-0000-000000000001',
              organization_id: '00000000-0000-0000-0000-000000000001',
              branch_id: '00000000-0000-0000-0000-000000000002',
              primary_address: { street: '100 Main St', city: 'Austin', state: 'TX', zipCode: '78701' },
              timezone: 'America/Chicago',
            },
          ],
        } as any)
        // Mock visit count check for visit number generation
        .mockResolvedValueOnce({
          rows: [{ count: '5' }],
        } as any)
        // Mock INSERT visits RETURNING *
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'v1234567-0000-0000-0000-000000000001',
              organization_id: '00000000-0000-0000-0000-000000000001',
              branch_id: '00000000-0000-0000-0000-000000000002',
              client_id: 'c1234567-0000-0000-0000-000000000001',
              visit_number: 'V2026-000006',
              scheduled_date: '2026-10-25',
              scheduled_start_time: '09:00',
              scheduled_end_time: '11:00',
              scheduled_duration: 120,
              timezone: 'America/Chicago',
              status: 'UNASSIGNED',
            },
          ],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
      )?.route?.stack[0]?.handle;

      expect(handler).toBeDefined();

      await handler!(mockReq, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(201);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            visit_number: 'V2026-000006',
          }),
        })
      );
    });

    it('should default status to ASSIGNED when caregiverId is provided on creation', async () => {
      const caregiverId = 'cg123456-0000-0000-0000-000000000001';
      const mockReq = {
        body: {
          clientId: 'c1234567-0000-0000-0000-000000000001',
          caregiverId,
          serviceTypeId: 'st-personal-care',
          scheduledDate: '2026-10-25',
          scheduledStartTime: '13:00',
          scheduledEndTime: '14:00',
        },
        user: {
          userId: 'u1234567-0000-0000-0000-000000000001',
          organizationId: '00000000-0000-0000-0000-000000000001',
          branchIds: ['00000000-0000-0000-0000-000000000002'],
          roles: ['COORDINATOR'],
          permissions: ['visits:write'],
        },
      } as unknown as Request;

      vi.mocked(mockDb.query)
        // 1. Client check
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'c1234567-0000-0000-0000-000000000001',
              organization_id: '00000000-0000-0000-0000-000000000001',
              branch_id: '00000000-0000-0000-0000-000000000002',
              primary_address: { street: '100 Main St', city: 'Austin', state: 'TX', zipCode: '78701' },
              timezone: 'America/Chicago',
            },
          ],
        } as any)
        // 2. Visit count check
        .mockResolvedValueOnce({ rows: [{ count: '6' }] } as any)
        // 3. Caregiver check
        .mockResolvedValueOnce({ rows: [{ id: caregiverId, status: 'ACTIVE' }] } as any)
        // 4. INSERT visits RETURNING *
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'v1234567-0000-0000-0000-000000000002',
              organization_id: '00000000-0000-0000-0000-000000000001',
              branch_id: '00000000-0000-0000-0000-000000000002',
              client_id: 'c1234567-0000-0000-0000-000000000001',
              assigned_caregiver_id: caregiverId,
              visit_number: 'V2026-000007',
              scheduled_date: '2026-10-25',
              scheduled_start_time: '13:00',
              scheduled_end_time: '14:00',
              scheduled_duration: 60,
              timezone: 'America/Chicago',
              status: 'ASSIGNED',
              assignment_method: 'MANUAL',
            },
          ],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
      )?.route?.stack[0]?.handle;

      expect(handler).toBeDefined();
      await handler!(mockReq, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(201);
      // Verify INSERT was called with status = 'ASSIGNED' and assignment_method = 'MANUAL'
      const insertCall = vi.mocked(mockDb.query).mock.calls[3];
      expect(insertCall?.[1]).toContain('ASSIGNED');
      expect(insertCall?.[1]).toContain('MANUAL');
      expect(insertCall?.[1]).toContain(caregiverId);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: true,
          data: expect.objectContaining({
            assigned_caregiver_id: caregiverId,
            status: 'ASSIGNED',
          }),
        })
      );
    });

    it('should return 400 when required fields are missing', async () => {
      const mockReq = {
        body: {
          clientId: 'c123',
        },
        user: {
          userId: 'u1',
          organizationId: 'o1',
          branchIds: ['b1'],
          roles: ['COORDINATOR'],
          permissions: ['visits:write'],
        },
      } as unknown as Request;

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
      )?.route?.stack[0]?.handle;

      expect(handler).toBeDefined();

      await handler!(mockReq, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.stringContaining('Missing required fields'),
        })
      );
    });

    it('should default omitted visitType to HOME_CARE on POST /', async () => {
      const mockReq = {
        body: {
          clientId: 'c1234567-0000-0000-0000-000000000001',
          serviceTypeId: 'personal-care',
          scheduledDate: '2026-10-25',
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
        },
        user: {
          userId: '00000000-0000-0000-0000-000000000001',
          organizationId: '00000000-0000-0000-0000-000000000001',
          branchIds: ['00000000-0000-0000-0000-000000000002'],
          roles: ['COORDINATOR'],
          permissions: ['visits:write'],
        },
      } as unknown as Request;

      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({
          rows: [
            {
              id: 'c1234567-0000-0000-0000-000000000001',
              organization_id: '00000000-0000-0000-0000-000000000001',
              branch_id: '00000000-0000-0000-0000-000000000002',
              primary_address: { street: '100 Main St', city: 'Austin', state: 'TX', zipCode: '78701' },
              timezone: 'America/Chicago',
            },
          ],
        } as any)
        .mockResolvedValueOnce({ rows: [{ count: '5' }] } as any)
        .mockResolvedValueOnce({
          rows: [{ id: 'v-default', visit_type: 'HOME_CARE', status: 'UNASSIGNED' }],
        } as any);

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
      )?.route?.stack[0]?.handle;

      await handler!(mockReq, mockResponse as Response, nextMock);

      expect(statusMock).toHaveBeenCalledWith(201);
      const insertCall = vi.mocked(mockDb.query).mock.calls[2];
      expect(insertCall?.[1]?.[5]).toBe('HOME_CARE');
    });

    it.each(['REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT'])(
      'should return 400 when POST / receives legacy visitType %s',
      async (legacyVisitType) => {
        const mockReq = {
          body: {
            clientId: 'c1234567-0000-0000-0000-000000000001',
            serviceTypeId: 'personal-care',
            visitType: legacyVisitType,
            scheduledDate: '2026-10-25',
            scheduledStartTime: '09:00',
            scheduledEndTime: '11:00',
          },
          user: {
            userId: '00000000-0000-0000-0000-000000000001',
            organizationId: '00000000-0000-0000-0000-000000000001',
            branchIds: ['00000000-0000-0000-0000-000000000002'],
            roles: ['COORDINATOR'],
            permissions: ['visits:write'],
          },
        } as unknown as Request;

        const router = createVisitRouter(mockDb);
        const handler = router.stack.find(
          (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
        )?.route?.stack[0]?.handle;

        await handler!(mockReq, mockResponse as Response, nextMock);

        expect(statusMock).toHaveBeenCalledWith(400);
        expect(jsonMock).toHaveBeenCalledWith(
          expect.objectContaining({
            success: false,
            error: expect.stringContaining('Invalid visitType'),
          })
        );
      }
    );

    it.each(['HOME_CARE', 'MED_CHECK', 'NURSING', 'CARE_MANAGEMENT', 'CONCIERGE'])(
      'should accept canonical visitType %s on POST /',
      async (canonicalVisitType) => {
        const mockReq = {
          body: {
            clientId: 'c1234567-0000-0000-0000-000000000001',
            serviceTypeId: 'personal-care',
            visitType: canonicalVisitType,
            scheduledDate: '2026-10-25',
            scheduledStartTime: '09:00',
            scheduledEndTime: '11:00',
          },
          user: {
            userId: '00000000-0000-0000-0000-000000000001',
            organizationId: '00000000-0000-0000-0000-000000000001',
            branchIds: ['00000000-0000-0000-0000-000000000002'],
            roles: ['COORDINATOR'],
            permissions: ['visits:write'],
          },
        } as unknown as Request;

        vi.mocked(mockDb.query)
          .mockResolvedValueOnce({
            rows: [
              {
                id: 'c1234567-0000-0000-0000-000000000001',
                organization_id: '00000000-0000-0000-0000-000000000001',
                branch_id: '00000000-0000-0000-0000-000000000002',
                primary_address: { street: '100 Main St', city: 'Austin', state: 'TX', zipCode: '78701' },
                timezone: 'America/Chicago',
              },
            ],
          } as any)
          .mockResolvedValueOnce({ rows: [{ count: '5' }] } as any)
          .mockResolvedValueOnce({
            rows: [{ id: 'v-canon', visit_type: canonicalVisitType, status: 'UNASSIGNED' }],
          } as any);

        const router = createVisitRouter(mockDb);
        const handler = router.stack.find(
          (layer: any) => layer.route?.path === '/' && layer.route?.methods?.post
        )?.route?.stack[0]?.handle;

        await handler!(mockReq, mockResponse as Response, nextMock);

        expect(statusMock).toHaveBeenCalledWith(201);
        const insertCall = vi.mocked(mockDb.query).mock.calls[2];
        expect(insertCall?.[1]?.[5]).toBe(canonicalVisitType);
      }
    );
  });

  describe('PUT /:id', () => {
    it('returns mapped camelCase Visit from ScheduleRepository.getVisitById', async () => {
      const visitId = '11111111-1111-4111-8111-111111111111';
      const existingRow = {
        id: visitId,
        organization_id: 'org-123',
        branch_id: 'branch-123',
        client_id: 'client-1',
        visit_number: 'V2026-0001',
        scheduled_date: '2026-10-25',
        scheduled_start_time: '09:00',
        scheduled_end_time: '11:00',
        scheduled_duration: 120,
        visit_type: 'HOME_CARE',
        status: 'SCHEDULED',
        assigned_caregiver_id: null,
        internal_notes: 'old note',
        client_instructions: '',
        version: 1,
      };
      const updatedRow = {
        ...existingRow,
        internal_notes: 'updated note',
        version: 2,
      };
      const mappedVisit = {
        id: visitId,
        organizationId: 'org-123',
        branchId: 'branch-123',
        clientId: 'client-1',
        visitNumber: 'V2026-0001',
        scheduledDate: '2026-10-25',
        scheduledStartTime: '09:00',
        scheduledEndTime: '11:00',
        scheduledDuration: 120,
        visitType: 'HOME_CARE',
        status: 'SCHEDULED',
        assignedCaregiverId: null,
        internalNotes: 'updated note',
      };

      const getVisitSpy = vi
        .spyOn(ScheduleRepository.prototype, 'getVisitById')
        .mockResolvedValueOnce(mappedVisit as any);

      vi.mocked(mockDb.query)
        .mockResolvedValueOnce({ rows: [existingRow] } as any)
        .mockResolvedValueOnce({ rows: [updatedRow] } as any)
        .mockResolvedValue({ rows: [] } as any);

      const mockReq = {
        params: { id: visitId },
        body: { notes: 'updated note' },
        ip: '127.0.0.1',
        get: vi.fn().mockReturnValue('vitest'),
        user: {
          userId: 'u1',
          organizationId: 'org-123',
          branchIds: ['branch-123'],
          roles: ['COORDINATOR'],
          permissions: ['visits:write'],
        },
      } as unknown as Request;

      const router = createVisitRouter(mockDb);
      const handler = router.stack.find(
        (layer: any) => layer.route?.path === '/:id' && layer.route?.methods?.put
      )?.route?.stack[0]?.handle;

      expect(handler).toBeDefined();
      await handler!(mockReq, mockResponse as Response, nextMock);

      expect(getVisitSpy).toHaveBeenCalledWith(visitId);
      expect(jsonMock).toHaveBeenCalledWith({
        success: true,
        data: expect.objectContaining({
          id: visitId,
          visitNumber: 'V2026-0001',
          scheduledDate: '2026-10-25',
          scheduledStartTime: '09:00',
          scheduledEndTime: '11:00',
          internalNotes: 'updated note',
        }),
      });
      const payload = jsonMock.mock.calls[0]?.[0];
      expect(payload?.data?.scheduled_date).toBeUndefined();

      getVisitSpy.mockRestore();
    });
  });
});
