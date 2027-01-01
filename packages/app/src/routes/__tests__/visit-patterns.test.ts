/**
 * Visit Patterns Route Integration Tests
 *
 * Spec: FC-SCHED-002-RECURRING-VISITS-TA-SPEC
 * Tests for endpoints:
 * - POST /api/visits/patterns
 * - GET /api/visits/patterns
 * - GET /api/visits/patterns/:id
 * - PUT /api/visits/patterns/:id (THIS_VISIT vs ALL_FUTURE)
 *
 * Verifies multi-tenant scoping and deterministic handling.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { Express } from 'express';
import request from 'supertest';
import type { Database } from '@folkcare/core';
import { createVisitRouter } from '../visits.js';
import { errorHandler } from '../../middleware/error-handler.js';

const FIXED_DATE = '2026-10-15';
const ORG_ID = '550e8400-e29b-41d4-a716-446655440000';
const OTHER_ORG_ID = '990e8400-e29b-41d4-a716-446655440099';
const BRANCH_ID = '660e8400-e29b-41d4-a716-446655440000';
const CLIENT_ID = 'aa0e8400-e29b-41d4-a716-446655440000';
const CAREGIVER_ID = '770e8400-e29b-41d4-a716-446655440000';
const SERVICE_TYPE_ID = '880e8400-e29b-41d4-a716-446655440000';
const PATTERN_ID = 'bb0e8400-e29b-41d4-a716-446655440000';
const VISIT_ID = 'cc0e8400-e29b-41d4-a716-446655440000';

// Mock RecurringVisitPatternEngine & VisitPatternRepository
const mockCreatePatternAndGenerateVisits = vi.fn();
const mockGetPatternWithVisits = vi.fn();
const mockUpdatePatternInstances = vi.fn();
const mockListPatterns = vi.fn();
const mockListPatternsWithDetails = vi.fn();
const mockGetPatternById = vi.fn();
const mockPausePattern = vi.fn();
const mockResumePattern = vi.fn();
const mockEndPattern = vi.fn();

vi.mock('@folkcare/scheduling-visits', async () => {
  const actual = await vi.importActual('@folkcare/scheduling-visits');
  return {
    ...actual,
    RecurringVisitPatternEngine: vi.fn().mockImplementation(function () {
      return {
        createPatternAndGenerateVisits: mockCreatePatternAndGenerateVisits,
        getPatternWithVisits: mockGetPatternWithVisits,
        updatePatternInstances: mockUpdatePatternInstances,
        pausePattern: mockPausePattern,
        resumePattern: mockResumePattern,
        endPattern: mockEndPattern,
      };
    }),
    VisitPatternRepository: vi.fn().mockImplementation(function () {
      return {
        listPatterns: mockListPatterns,
        listPatternsWithDetails: mockListPatternsWithDetails,
        getPatternById: mockGetPatternById,
      };
    }),
  };
});

// Mock AuthMiddleware & ComplianceAutopilotService in @folkcare/core
vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual('@folkcare/core');
  return {
    ...actual,
    ComplianceAutopilotService: vi.fn().mockImplementation(function () {
      return {
        canCaregiverBeScheduled: vi.fn().mockResolvedValue({
          canSchedule: true,
          blockingIssues: [],
        }),
      };
    }),
    AuthMiddleware: vi.fn().mockImplementation(function () {
      return {
        requireAuth: (req: any, _res: any, next: any) => {
          req.user = {
            userId: (req.headers['x-user-id'] as string | undefined) ?? 'user-admin-001',
            email: 'admin@folkcare.example',
            organizationId: (req.headers['x-organization-id'] as string | undefined) ?? ORG_ID,
            branchIds: req.headers['x-no-branches'] === '1' ? [] : [BRANCH_ID],
            roles: ['SUPER_ADMIN', 'COORDINATOR'],
            permissions: ['visits:read', 'visits:write'],
          };
          next();
        },
      };
    }),
  };
});

describe('Visit Patterns Endpoints (FC-SCHED-002)', () => {
  let app: Express;
  let mockDb: Database;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPatternById.mockReset();
    mockListPatternsWithDetails.mockReset();
    mockResumePattern.mockReset();
    mockPausePattern.mockReset();
    mockEndPattern.mockReset();

    mockDb = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
      getPool: vi.fn().mockReturnValue({}),
    } as unknown as Database;

    app = express();
    app.use(express.json());

    const visitRouter = createVisitRouter(mockDb);
    app.use('/api/visits', visitRouter);
    app.use(errorHandler);
  });

  describe('POST /api/visits/patterns', () => {
    it('creates pattern and generates concrete visits with 201 status', async () => {
      const mockResult = {
        pattern: {
          id: PATTERN_ID,
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
          serviceTypeId: 'svc-personal-care',
          serviceTypeName: 'Personal Care Assistance',
          frequency: 'WEEKLY',
          dayOfWeek: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
          startDate: FIXED_DATE,
          startTime: '09:00',
          duration: 120,
          status: 'ACTIVE',
        },
        generatedVisitsCount: 6,
        visits: [
          {
            id: VISIT_ID,
            scheduledDate: '2026-10-16',
            scheduledStartTime: '09:00',
            scheduledEndTime: '11:00',
            status: 'ASSIGNED',
          },
        ],
        exceptions: [],
      };

      mockCreatePatternAndGenerateVisits.mockResolvedValueOnce(mockResult);
      (mockDb.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({
          rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: BRANCH_ID }],
        })
        .mockResolvedValueOnce({
          rows: [{ id: CAREGIVER_ID, status: 'ACTIVE' }],
        });

      const payload = {
        clientId: CLIENT_ID,
        caregiverId: CAREGIVER_ID,
        serviceTypeId: SERVICE_TYPE_ID,
        serviceTypeName: 'Personal Care Assistance',
        frequency: 'WEEKLY',
        dayOfWeek: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
        startDate: FIXED_DATE,
        startTime: '09:00',
        duration: 120,
        horizonDays: 30,
        skipHolidays: true,
      };

      const res = await request(app)
        .post('/api/visits/patterns')
        .set('x-organization-id', ORG_ID)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pattern.id).toBe(PATTERN_ID);
      expect(res.body.data.generatedVisitsCount).toBe(6);

      // Verify organizationId passed from auth context
      expect(mockCreatePatternAndGenerateVisits).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
          duration: 120,
        }),
        expect.objectContaining({
          organizationId: ORG_ID,
        })
      );
    });

    it('rejects request with 400 when required fields are missing', async () => {
      const res = await request(app)
        .post('/api/visits/patterns')
        .set('x-organization-id', ORG_ID)
        .send({
          // Missing clientId, serviceTypeId, startDate, startTime, duration
          frequency: 'WEEKLY',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Validation failed');
    });

    const validPayload = {
      clientId: CLIENT_ID,
      serviceTypeId: SERVICE_TYPE_ID,
      frequency: 'WEEKLY',
      dayOfWeek: ['MONDAY'],
      startDate: FIXED_DATE,
      startTime: '09:00',
      duration: 120,
    };

    it('passes the client branch to the engine so visit rows always have a branch_id', async () => {
      const clientBranchId = 'dd0e8400-e29b-41d4-a716-446655440000';
      mockCreatePatternAndGenerateVisits.mockResolvedValueOnce({
        pattern: { id: PATTERN_ID, status: 'ACTIVE' },
        generatedVisitsCount: 0,
        visits: [],
        exceptions: [],
      });
      (mockDb.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: clientBranchId }],
      });

      const res = await request(app).post('/api/visits/patterns').send(validPayload);

      expect(res.status).toBe(201);
      expect(mockCreatePatternAndGenerateVisits).toHaveBeenCalledWith(
        expect.objectContaining({ branchId: clientBranchId }),
        expect.anything()
      );
    });

    it('coerces and passes horizonDays=90 to the pattern generator service and defaults to 60 when omitted', async () => {
      mockCreatePatternAndGenerateVisits.mockResolvedValue({
        pattern: { id: PATTERN_ID, status: 'ACTIVE' },
        generatedVisitsCount: 12,
        skippedVisitsCount: 0,
        skippedVisits: [],
        visits: [],
        exceptions: [],
      });
      (mockDb.query as ReturnType<typeof vi.fn>).mockImplementation((sql: string) => {
        if (sql.includes('FROM clients')) {
          return Promise.resolve({
            rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: BRANCH_ID }],
          });
        }
        return Promise.resolve({ rows: [] });
      });

      const res90 = await request(app)
        .post('/api/visits/patterns')
        .send({ ...validPayload, horizonDays: '90' });
      expect(res90.status).toBe(201);
      expect(mockCreatePatternAndGenerateVisits).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ horizonDays: 90 }),
        expect.anything()
      );

      const resDefault = await request(app)
        .post('/api/visits/patterns')
        .send(validPayload);
      expect(resDefault.status).toBe(201);
      expect(mockCreatePatternAndGenerateVisits).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ horizonDays: 60 }),
        expect.anything()
      );
    });

    it('returns skippedVisitsCount and skippedVisits and logs warning when partial duplicates occur', async () => {
      const skippedVisits = [
        {
          date: '2026-10-19',
          startTime: '09:00',
          clientId: CLIENT_ID,
          caregiverId: null,
          reason: 'Duplicate visit already exists for client at scheduled date and time',
        },
      ];
      mockCreatePatternAndGenerateVisits.mockResolvedValueOnce({
        pattern: { id: PATTERN_ID, status: 'ACTIVE' },
        generatedVisitsCount: 3,
        scheduledCandidateCount: 4,
        skippedVisitsCount: 1,
        skippedVisits,
        visits: [],
        exceptions: [],
      });
      (mockDb.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: BRANCH_ID }],
      });

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const res = await request(app)
        .post('/api/visits/patterns')
        .send({ ...validPayload, horizonDays: 90 });

      expect(res.status).toBe(201);
      expect(res.body.data.generatedVisitsCount).toBe(3);
      expect(res.body.data.skippedVisitsCount).toBe(1);
      expect(res.body.data.skippedVisits).toEqual(skippedVisits);
      expect(warnSpy).toHaveBeenCalledWith(
        '[POST /api/visits/patterns] Skipped duplicate visits during pattern generation',
        expect.objectContaining({
          patternId: PATTERN_ID,
          skippedVisitsCount: 1,
        })
      );
      warnSpy.mockRestore();
    });

    it('falls back to the organization first branch when client and user context have none', async () => {
      const orgBranchId = 'ee0e8400-e29b-41d4-a716-446655440000';
      mockCreatePatternAndGenerateVisits.mockResolvedValueOnce({
        pattern: { id: PATTERN_ID, status: 'ACTIVE' },
        generatedVisitsCount: 0,
        visits: [],
        exceptions: [],
      });
      (mockDb.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: null }] })
        .mockResolvedValueOnce({ rows: [{ id: orgBranchId }] });

      const res = await request(app)
        .post('/api/visits/patterns')
        .set('x-no-branches', '1')
        .send(validPayload);

      expect(res.status).toBe(201);
      expect(mockCreatePatternAndGenerateVisits).toHaveBeenCalledWith(
        expect.objectContaining({ branchId: orgBranchId }),
        expect.anything()
      );
    });

    it('returns 400 (not 500) when no branch can be determined', async () => {
      (mockDb.query as ReturnType<typeof vi.fn>)
        .mockResolvedValueOnce({ rows: [{ id: CLIENT_ID, organization_id: ORG_ID, branch_id: null }] })
        .mockResolvedValueOnce({ rows: [] });

      const res = await request(app)
        .post('/api/visits/patterns')
        .set('x-no-branches', '1')
        .send(validPayload);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Branch ID could not be determined');
      expect(mockCreatePatternAndGenerateVisits).not.toHaveBeenCalled();
    });

    it('returns 404 when the client does not exist', async () => {
      (mockDb.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ rows: [] });

      const res = await request(app).post('/api/visits/patterns').send(validPayload);

      expect(res.status).toBe(404);
      expect(mockCreatePatternAndGenerateVisits).not.toHaveBeenCalled();
    });

    it('returns 403 when the client belongs to another organization', async () => {
      (mockDb.query as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        rows: [{ id: CLIENT_ID, organization_id: OTHER_ORG_ID, branch_id: BRANCH_ID }],
      });

      const res = await request(app).post('/api/visits/patterns').send(validPayload);

      expect(res.status).toBe(403);
      expect(mockCreatePatternAndGenerateVisits).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/visits/patterns', () => {
    it('lists patterns filtered by organization', async () => {
      const mockList = [
        {
          id: PATTERN_ID,
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
          clientName: 'Jane Doe',
          caregiverId: CAREGIVER_ID,
          caregiverName: 'John Smith',
          serviceTypeId: SERVICE_TYPE_ID,
          serviceTypeName: 'Personal Care Assistance',
          frequency: 'WEEKLY',
          dayOfWeek: ['MONDAY'],
          startTime: '09:00',
          duration: 120,
          recurrenceSummary: 'Weekly Mon 09:00–11:00',
          startDate: '2026-10-15',
          endDate: null,
          status: 'ACTIVE',
          nextVisitDate: '2026-10-19',
          futureVisitCount: 4,
          updatedAt: '2026-10-15T00:00:00.000Z',
        },
      ];
      mockListPatternsWithDetails.mockResolvedValueOnce({ patterns: mockList, total: 1 });

      const res = await request(app)
        .get('/api/visits/patterns')
        .query({ client_id: CLIENT_ID })
        .set('x-organization-id', ORG_ID);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.count).toBe(1);

      expect(mockListPatternsWithDetails).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
        })
      );
    });
  });

  describe('GET /api/visits/patterns/:id', () => {
    it('returns pattern details and generated visits', async () => {
      mockGetPatternWithVisits.mockResolvedValueOnce({
        pattern: {
          id: PATTERN_ID,
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
        },
        visits: [
          { id: VISIT_ID, scheduledDate: '2026-10-16' },
        ],
      });

      const res = await request(app)
        .get(`/api/visits/patterns/${PATTERN_ID}`)
        .set('x-organization-id', ORG_ID);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pattern.id).toBe(PATTERN_ID);
      expect(res.body.data.visits).toHaveLength(1);
      expect(mockGetPatternWithVisits).toHaveBeenCalledWith(PATTERN_ID, ORG_ID);
    });

    it('returns 404 when pattern not found or access denied for tenant', async () => {
      const error: any = new Error('Visit pattern not found or access denied');
      error.name = 'NotFoundError';
      error.statusCode = 404;
      mockGetPatternWithVisits.mockRejectedValueOnce(error);

      const res = await request(app)
        .get(`/api/visits/patterns/${PATTERN_ID}`)
        .set('x-organization-id', OTHER_ORG_ID);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('Visit pattern not found');
    });
  });

  describe('PUT /api/visits/patterns/:id', () => {
    beforeEach(() => {
      mockGetPatternById.mockResolvedValue({
        id: PATTERN_ID,
        organizationId: ORG_ID,
        clientId: CLIENT_ID,
        serviceTypeId: SERVICE_TYPE_ID,
        dayOfWeek: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
        duration: 120,
        startDate: new Date('2026-10-15'),
        status: 'ACTIVE',
      });
    });

    it('updates all future instances with updateMode ALL_FUTURE', async () => {
      mockUpdatePatternInstances.mockResolvedValueOnce({
        updatedPattern: { id: PATTERN_ID, duration: 180 },
        updatedVisitsCount: 12,
        mode: 'ALL_FUTURE',
      });

      const res = await request(app)
        .put(`/api/visits/patterns/${PATTERN_ID}`)
        .set('x-organization-id', ORG_ID)
        .send({
          updateMode: 'ALL_FUTURE',
          fromDate: '2026-11-01',
          updates: {
            duration: 180,
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedVisitsCount).toBe(12);
      expect(mockUpdatePatternInstances).toHaveBeenCalledWith(
        PATTERN_ID,
        expect.objectContaining({
          updateMode: 'ALL_FUTURE',
          fromDate: '2026-11-01',
          updates: { duration: 180 },
        }),
        expect.objectContaining({ organizationId: ORG_ID })
      );
    });

    it('updates single instance when updateMode is THIS_VISIT', async () => {
      mockUpdatePatternInstances.mockResolvedValueOnce({
        updatedPattern: { id: PATTERN_ID },
        updatedVisitsCount: 1,
        mode: 'THIS_VISIT',
      });

      const res = await request(app)
        .put(`/api/visits/patterns/${PATTERN_ID}`)
        .set('x-organization-id', ORG_ID)
        .send({
          updateMode: 'THIS_VISIT',
          targetVisitId: VISIT_ID,
          updates: {
            startTime: '10:00',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.updatedVisitsCount).toBe(1);
    });

    it('rejects THIS_VISIT update when targetVisitId is omitted', async () => {
      const res = await request(app)
        .put(`/api/visits/patterns/${PATTERN_ID}`)
        .set('x-organization-id', ORG_ID)
        .send({
          updateMode: 'THIS_VISIT',
          // targetVisitId missing!
          updates: {
            startTime: '10:00',
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('targetVisitId is required when updateMode is THIS_VISIT');
    });
  });

  describe('Lifecycle operations (POST /pause, /resume, /end)', () => {
    it('pauses a pattern successfully', async () => {
      mockPausePattern.mockResolvedValueOnce({
        id: PATTERN_ID,
        organizationId: ORG_ID,
        clientId: CLIENT_ID,
        status: 'PAUSED',
        pauseReason: 'Client in hospital',
      });
      mockListPatternsWithDetails.mockResolvedValueOnce({
        patterns: [
          {
            id: PATTERN_ID,
            status: 'PAUSED',
            pauseReason: 'Client in hospital',
            clientName: 'Alice Smith',
            caregiverName: null,
          },
        ],
        total: 1,
      });

      const res = await request(app)
        .post(`/api/visits/patterns/${PATTERN_ID}/pause`)
        .set('x-organization-id', ORG_ID)
        .send({
          reason: 'Client in hospital',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('PAUSED');
      expect(mockPausePattern).toHaveBeenCalledWith(
        PATTERN_ID,
        ORG_ID,
        'Client in hospital',
        expect.anything()
      );
    });

    it('rejects pause when reason exceeds 500 characters', async () => {
      const res = await request(app)
        .post(`/api/visits/patterns/${PATTERN_ID}/pause`)
        .set('x-organization-id', ORG_ID)
        .send({
          reason: 'a'.repeat(501),
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Validation failed');
    });

    it('resumes a paused pattern successfully', async () => {
      mockGetPatternById.mockResolvedValueOnce({
        id: PATTERN_ID,
        organizationId: ORG_ID,
        clientId: CLIENT_ID,
        serviceTypeId: SERVICE_TYPE_ID,
        frequency: 'WEEKLY',
        dayOfWeek: ['MONDAY'],
        duration: 120,
        startDate: '2026-10-01',
        endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        status: 'PAUSED',
      });
      mockResumePattern.mockResolvedValueOnce({
        id: PATTERN_ID,
        organizationId: ORG_ID,
        clientId: CLIENT_ID,
        status: 'ACTIVE',
      });
      mockListPatternsWithDetails.mockResolvedValueOnce({
        patterns: [
          {
            id: PATTERN_ID,
            status: 'ACTIVE',
            clientName: 'Alice Smith',
          },
        ],
        total: 1,
      });

      const res = await request(app)
        .post(`/api/visits/patterns/${PATTERN_ID}/resume`)
        .set('x-organization-id', ORG_ID)
        .send();

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('ACTIVE');
      expect(mockResumePattern).toHaveBeenCalledWith(
        PATTERN_ID,
        ORG_ID,
        expect.anything()
      );
    });

    it('ends a pattern and retains future visits without hard delete', async () => {
      mockEndPattern.mockResolvedValueOnce({
        pattern: {
          id: PATTERN_ID,
          organizationId: ORG_ID,
          clientId: CLIENT_ID,
          status: 'CANCELLED',
          endReason: 'Discharged from service',
        },
        retainedFutureVisits: 4,
      });
      mockListPatternsWithDetails.mockResolvedValueOnce({
        patterns: [
          {
            id: PATTERN_ID,
            status: 'CANCELLED',
            endReason: 'Discharged from service',
            clientName: 'Alice Smith',
          },
        ],
        total: 1,
      });

      const res = await request(app)
        .post(`/api/visits/patterns/${PATTERN_ID}/end`)
        .set('x-organization-id', ORG_ID)
        .send({
          reason: 'Discharged from service',
          effectiveDate: '2026-10-31',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('CANCELLED');
      expect(res.body.retainedFutureVisits).toBe(4);
      expect(mockEndPattern).toHaveBeenCalledWith(
        PATTERN_ID,
        ORG_ID,
        'Discharged from service',
        '2026-10-31',
        expect.anything()
      );
    });

    it('rejects ending a pattern without reason', async () => {
      const res = await request(app)
        .post(`/api/visits/patterns/${PATTERN_ID}/end`)
        .set('x-organization-id', ORG_ID)
        .send({
          effectiveDate: '2026-10-31',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBe('Validation failed');
    });
  });
});
