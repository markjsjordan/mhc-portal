/**
 * Org-Wide Scheduler Availability & Capacity Range Endpoint Tests
 * Ticket: wdvf3ae5c6
 *
 * Validates GET /api/visits/caregivers/availability/range:
 * - Parameter validation (startDate, endDate, ordering, max range)
 * - Per-day availability resolution (blackoutDates > weekly override > template)
 * - Booked visits joining and capacity/overtimeRisk calculations
 * - Compliance status normalization
 * - Branch filtering
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import type { Database } from '@folkcare/core';
import { createVisitRouter } from '../visits.js';

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual<typeof import('@folkcare/core')>('@folkcare/core');
  return {
    ...actual,
    AuthMiddleware: vi.fn().mockImplementation(function () {
      return {
        requireAuth: (req: any, _res: any, next: any) => {
          req.user = {
            userId: 'user-1',
            email: 'coord@example.com',
            organizationId: '33333333-3333-3333-3333-333333333333',
            branchIds: [],
            tokenVersion: 1,
            roles: ['COORDINATOR'],
            permissions: ['visits:read', 'caregivers:read'],
          };
          next();
        },
      };
    }),
  };
});

describe('GET /api/visits/caregivers/availability/range', () => {
  let app: express.Express;
  let queryMock: ReturnType<typeof vi.fn>;

  const ORG_ID = '33333333-3333-3333-3333-333333333333';
  const CG_MARIA = '11111111-1111-1111-1111-111111111111';
  const CG_DAVID = '22222222-2222-2222-2222-222222222222';
  const CG_ELENA = '44444444-4444-4444-4444-444444444444';

  const setupApp = (mockQueryFn: ReturnType<typeof vi.fn>): express.Express => {
    const mockDb: Partial<Database> = {
      query: mockQueryFn as unknown as Database['query'],
      getPool: vi.fn().mockReturnValue({ query: vi.fn() }),
    };

    const instance = express();
    instance.use(express.json());
    instance.use((req, _res, next) => {
      req.user = {
        userId: 'user-1',
        email: 'coord@example.com',
        organizationId: ORG_ID,
        branchIds: [],
        tokenVersion: 1,
        roles: ['COORDINATOR'],
        permissions: ['visits:read', 'caregivers:read'],
      };
      next();
    });
    instance.use('/api/visits', createVisitRouter(mockDb as Database));
    return instance;
  };

  beforeEach(() => {
    queryMock = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes('FROM caregivers cg')) {
        return Promise.resolve({
          rows: [
            {
              caregiver_id: CG_MARIA,
              first_name: 'Maria',
              last_name: 'Santos',
              caregiver_status: 'ACTIVE',
              max_hours_per_week: 40,
              compliance_status: 'COMPLIANT',
              credentials: [],
              availability: {
                blackoutDates: [
                  { startDate: '2026-10-13', endDate: '2026-10-13', reason: 'Doctor Appointment' },
                ],
                schedule: {
                  monday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
                  tuesday: { available: true, timeSlots: [{ startTime: '08:00', endTime: '16:00' }] },
                  wednesday: { available: false, timeSlots: [] },
                },
              },
            },
            {
              caregiver_id: CG_DAVID,
              first_name: 'David',
              last_name: 'Kim',
              caregiver_status: 'ACTIVE',
              max_hours_per_week: null, // defaults to 40
              compliance_status: 'PENDING_VERIFICATION',
              credentials: [],
              availability: {
                blackoutDates: [
                  { startDate: '2026-10-12', endDate: '2026-10-12' }, // no reason -> default label
                ],
                schedule: {
                  monday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
                  tuesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
                  wednesday: { available: true, timeSlots: [{ startTime: '09:00', endTime: '17:00' }] },
                },
              },
            },
            {
              caregiver_id: CG_ELENA,
              first_name: 'Elena',
              last_name: 'Ruiz',
              caregiver_status: 'ACTIVE',
              max_hours_per_week: 20,
              compliance_status: 'NON_COMPLIANT',
              credentials: [],
              availability: {
                schedule: {
                  monday: { available: true, timeSlots: [{ startTime: '07:00', endTime: '19:00' }] },
                  tuesday: { available: true, timeSlots: [{ startTime: '07:00', endTime: '19:00' }] },
                  wednesday: { available: true, timeSlots: [{ startTime: '07:00', endTime: '19:00' }] },
                },
              },
            },
          ],
        });
      }

      if (sql.includes('FROM caregiver_availability_overrides')) {
        return Promise.resolve({
          rows: [
            {
              caregiver_id: CG_MARIA,
              week_start: '2026-10-12',
              schedule: {
                // Overrides Wednesday from unavailable to available
                wednesday: {
                  available: true,
                  timeSlots: [{ startTime: '10:00', endTime: '14:00' }],
                  notes: 'Half day override',
                },
              },
            },
          ],
        });
      }

      if (sql.includes('FROM visits v')) {
        return Promise.resolve({
          rows: [
            {
              id: 'visit-1',
              caregiver_id: CG_MARIA,
              scheduled_date: '2026-10-12',
              scheduled_start_time: '09:00',
              scheduled_end_time: '13:00',
              status: 'SCHEDULED',
              client_name: 'John Doe',
            },
            {
              id: 'visit-2',
              caregiver_id: CG_ELENA,
              scheduled_date: '2026-10-12',
              scheduled_start_time: '08:00',
              scheduled_end_time: '18:00',
              status: 'SCHEDULED',
              client_name: 'Jane Smith',
            },
            {
              id: 'visit-3',
              caregiver_id: CG_ELENA,
              scheduled_date: '2026-10-13',
              scheduled_start_time: '08:00',
              scheduled_end_time: '16:00',
              status: 'IN_PROGRESS',
              client_name: 'Jane Smith',
            },
          ],
        });
      }

      return Promise.resolve({ rows: [] });
    });

    app = setupApp(queryMock);
  });

  it('returns 400 when startDate or endDate is missing', async () => {
    const res = await request(app).get('/api/visits/caregivers/availability/range?startDate=2026-10-12');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('Missing required parameters');
  });

  it('returns 400 when date format is invalid', async () => {
    const res = await request(app).get(
      '/api/visits/caregivers/availability/range?startDate=10-12-2026&endDate=2026-10-14'
    );
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('Invalid date format');
  });

  it('returns 400 when startDate is after endDate', async () => {
    const res = await request(app).get(
      '/api/visits/caregivers/availability/range?startDate=2026-10-15&endDate=2026-10-12'
    );
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('startDate must be on or before endDate');
  });

  it('returns 400 when date range exceeds 62 days', async () => {
    const res = await request(app).get(
      '/api/visits/caregivers/availability/range?startDate=2026-01-01&endDate=2026-04-01'
    );
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('62 days');
  });

  it('resolves blackoutDates, weekly overrides, templates, capacity, overtimeRisk, and complianceStatus', async () => {
    // 2026-10-12 is Monday, 2026-10-13 is Tuesday, 2026-10-14 is Wednesday
    const res = await request(app).get(
      '/api/visits/caregivers/availability/range?startDate=2026-10-12&endDate=2026-10-14'
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.meta).toEqual({
      startDate: '2026-10-12',
      endDate: '2026-10-14',
      count: 3,
    });

    const maria = res.body.data.find((c: { caregiver_id: string }) => c.caregiver_id === CG_MARIA);
    expect(maria).toBeDefined();
    // Monday: template
    expect(maria.days['2026-10-12']).toMatchObject({
      status: 'available',
      available: true,
      source: 'TEMPLATE',
      timeSlots: [{ startTime: '08:00', endTime: '16:00' }],
    });
    expect(maria.days['2026-10-12'].visits).toHaveLength(1);
    // Tuesday: blackoutDate with custom reason
    expect(maria.days['2026-10-13']).toMatchObject({
      status: 'pto',
      available: false,
      timeSlots: [],
      label: 'Doctor Appointment',
      source: 'BLACKOUT',
    });
    // Wednesday: weekly override replaces template unavailable
    expect(maria.days['2026-10-14']).toMatchObject({
      status: 'available',
      available: true,
      timeSlots: [{ startTime: '10:00', endTime: '14:00' }],
      label: 'Half day override',
      source: 'OVERRIDE',
    });
    expect(maria.bookedHours).toBe(4);
    expect(maria.maxHoursPerWeek).toBe(40);
    expect(maria.remainingHours).toBe(36);
    expect(maria.overtimeRisk).toBe(false);
    expect(maria.complianceStatus).toBe('compliant');

    const david = res.body.data.find((c: { caregiver_id: string }) => c.caregiver_id === CG_DAVID);
    expect(david).toBeDefined();
    // Monday: blackoutDate with default label
    expect(david.days['2026-10-12']).toMatchObject({
      status: 'pto',
      available: false,
      timeSlots: [],
      label: 'PTO / Unavailable',
      source: 'BLACKOUT',
    });
    expect(david.maxHoursPerWeek).toBe(40); // default
    expect(david.bookedHours).toBe(0);
    expect(david.remainingHours).toBe(40);
    expect(david.overtimeRisk).toBe(false);
    expect(david.complianceStatus).toBe('expiring');

    const elena = res.body.data.find((c: { caregiver_id: string }) => c.caregiver_id === CG_ELENA);
    expect(elena).toBeDefined();
    // 10h + 8h = 18h booked out of 20h max -> 18 >= 20 * 0.875 (17.5) => overtimeRisk true
    expect(elena.bookedHours).toBe(18);
    expect(elena.maxHoursPerWeek).toBe(20);
    expect(elena.remainingHours).toBe(2);
    expect(elena.overtimeRisk).toBe(true);
    expect(elena.complianceStatus).toBe('non_compliant');
  });

  it('passes branch_ids filter to caregiver query', async () => {
    const branchId = '55555555-5555-5555-5555-555555555555';
    const res = await request(app).get(
      `/api/visits/caregivers/availability/range?startDate=2026-10-12&endDate=2026-10-14&branch_ids=${branchId}`
    );

    expect(res.status).toBe(200);
    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('FROM caregivers cg'),
      [ORG_ID, [branchId]]
    );
  });

  it('returns empty data array without querying overrides or visits when no active caregivers exist', async () => {
    const emptyQueryMock = vi.fn().mockResolvedValue({ rows: [] });
    const emptyApp = setupApp(emptyQueryMock);

    const res = await request(emptyApp).get(
      '/api/visits/caregivers/availability/range?startDate=2026-10-12&endDate=2026-10-14'
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: [],
      meta: {
        startDate: '2026-10-12',
        endDate: '2026-10-14',
        count: 0,
      },
    });
    expect(emptyQueryMock).toHaveBeenCalledTimes(1);
  });
});
