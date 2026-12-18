/**
 * Visit Note Visibility & Family Portal Leak Prevention Tests (wdvf3aenan)
 *
 * Covers:
 * - POST /api/visits/:id/notes (visibility default/explicit, incident guard, RBAC, org/caregiver scope)
 * - PATCH /api/visits/:id/notes/:noteId (visibility toggle, text edit, 24h/is_locked immutability, incident guard, RBAC, audit)
 * - GET /api/visits/:id/notes (staff sees all, family/client sees only FAMILY_VISIBLE + redacted)
 * - Sibling endpoint leak prevention (GET /api/visits, /calendar, /:id/completion, POST /api/visit-notes/autofill-suggestions)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import type { Database, UserContext } from '@folkcare/core';

let currentTestUser: UserContext;
const logEventMock = vi.fn().mockResolvedValue(null);

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual<typeof import('@folkcare/core')>('@folkcare/core');
  return {
    ...actual,
    AuthMiddleware: vi.fn().mockImplementation(function () {
      return {
        requireAuth: (req: Request, _res: Response, next: NextFunction) => {
          req.user = currentTestUser as Request['user'];
          next();
        },
        auditImpersonatedActions: (_req: Request, _res: Response, next: NextFunction) => {
          next();
        },
      };
    }),
    AuditService: vi.fn().mockImplementation(function () {
      return {
        logEvent: logEventMock,
      };
    }),
  };
});

import { createVisitRouter } from '../visits.js';
import { createVisitNotesRouter } from '../visit-notes.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const VISIT_ID = '33333333-3333-4333-8333-333333333333';
const NOTE_ID = '44444444-4444-4444-8444-444444444444';
const CLIENT_ID = '55555555-5555-4555-8555-555555555555';
const OTHER_CLIENT_ID = '66666666-6666-4666-8666-666666666666';
const CAREGIVER_ID = '77777777-7777-4777-8777-777777777777';
const OTHER_CAREGIVER_ID = '88888888-8888-4888-8888-888888888888';
const CAREGIVER_USER_ID = '99999999-9999-4999-8999-999999999999';
const OTHER_USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeUser(overrides: Partial<UserContext>): UserContext {
  return {
    userId: CAREGIVER_USER_ID,
    organizationId: ORG_ID,
    branchIds: [],
    roles: ['CAREGIVER'],
    permissions: ['notes:create', 'notes:read', 'visits:read'],
    caregiverId: CAREGIVER_ID,
    ...overrides,
  };
}

describe('Visit Note Visibility & Security (wdvf3aenan)', () => {
  let mockDb: Database;
  let queryMock: ReturnType<typeof vi.fn>;
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    currentTestUser = makeUser({});
    queryMock = vi.fn().mockResolvedValue({ rows: [] });
    mockDb = {
      query: queryMock,
      getPool: vi.fn().mockReturnValue({ query: queryMock }),
    } as unknown as Database;

    app = express();
    app.use(express.json());
    app.use('/api/visits', createVisitRouter(mockDb));
    app.use('/api/visit-notes', createVisitNotesRouter(mockDb));
  });

  describe('POST /api/visits/:id/notes', () => {
    it('creates an INTERNAL note by default for assigned CAREGIVER', async () => {
      queryMock
        .mockResolvedValueOnce({
          rows: [{ id: VISIT_ID, assigned_caregiver_id: CAREGIVER_ID, organization_id: ORG_ID, status: 'IN_PROGRESS' }],
        })
        .mockResolvedValueOnce({ rows: [{ id: CAREGIVER_ID }] })
        .mockResolvedValueOnce({
          rows: [{
            id: NOTE_ID,
            visit_id: VISIT_ID,
            caregiver_id: CAREGIVER_ID,
            note_type: 'GENERAL',
            visibility: 'INTERNAL',
            note_text: 'Internal clinical handoff',
            is_locked: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            created_by: CAREGIVER_USER_ID,
          }],
        });

      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({ noteText: 'Internal clinical handoff' });

      expect(res.status).toBe(201);
      expect(res.body.data.visibility).toBe('INTERNAL');
      expect(res.body.data.isLocked).toBe(false);
      // Verify audit log has no note text (HIPAA)
      expect(logEventMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          resource: 'VISIT_NOTES',
          action: 'CREATE',
          metadata: expect.objectContaining({ visibility: 'INTERNAL' }),
        })
      );
      expect(JSON.stringify(logEventMock.mock.calls)).not.toContain('Internal clinical handoff');
    });

    it('creates a FAMILY_VISIBLE note when requested by assigned CAREGIVER', async () => {
      queryMock
        .mockResolvedValueOnce({
          rows: [{ id: VISIT_ID, assigned_caregiver_id: CAREGIVER_ID, organization_id: ORG_ID, status: 'IN_PROGRESS' }],
        })
        .mockResolvedValueOnce({ rows: [{ id: CAREGIVER_ID }] })
        .mockResolvedValueOnce({
          rows: [{
            id: NOTE_ID,
            visit_id: VISIT_ID,
            caregiver_id: CAREGIVER_ID,
            note_type: 'GENERAL',
            visibility: 'FAMILY_VISIBLE',
            note_text: 'Enjoyed afternoon walk',
            is_locked: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            created_by: CAREGIVER_USER_ID,
          }],
        });

      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({ noteText: 'Enjoyed afternoon walk', visibility: 'FAMILY_VISIBLE' });

      expect(res.status).toBe(201);
      expect(res.body.data.visibility).toBe('FAMILY_VISIBLE');
    });

    it('rejects INCIDENT notes marked FAMILY_VISIBLE with 400 INCIDENT_NOTES_MUST_BE_INTERNAL', async () => {
      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({
          noteType: 'INCIDENT',
          noteText: 'Fall in hallway',
          visibility: 'FAMILY_VISIBLE',
          isIncident: true,
          incidentSeverity: 'HIGH',
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INCIDENT_NOTES_MUST_BE_INTERNAL');
    });

    it('rejects unassigned CAREGIVER with 403 CAREGIVER_SCOPE_VIOLATION', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{ id: VISIT_ID, assigned_caregiver_id: OTHER_CAREGIVER_ID, organization_id: ORG_ID, status: 'IN_PROGRESS' }],
      });

      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({ noteText: 'Should be blocked' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CAREGIVER_SCOPE_VIOLATION');
    });

    it('rejects cross-org visit with 404', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{ id: VISIT_ID, assigned_caregiver_id: CAREGIVER_ID, organization_id: OTHER_ORG_ID, status: 'IN_PROGRESS' }],
      });

      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({ noteText: 'Cross org attempt' });

      expect(res.status).toBe(404);
    });

    it.each(['FAMILY', 'FAMILY_MEMBER', 'CLIENT', 'READ_ONLY'])('rejects %s role with 403 PERMISSION_DENIED', async (role) => {
      currentTestUser = makeUser({ roles: [role], permissions: ['visits:read'], caregiverId: undefined });

      const res = await request(app)
        .post(`/api/visits/${VISIT_ID}/notes`)
        .send({ noteText: 'Portal user attempt' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PERMISSION_DENIED');
    });
  });

  describe('PATCH /api/visits/:id/notes/:noteId', () => {
    it('allows assigned CAREGIVER to toggle own unlocked note visibility and edit text', async () => {
      const now = new Date().toISOString();
      queryMock
        .mockResolvedValueOnce({
          rows: [{
            id: NOTE_ID,
            visit_id: VISIT_ID,
            visit_org_id: ORG_ID,
            visit_caregiver_id: CAREGIVER_ID,
            note_type: 'GENERAL',
            visibility: 'INTERNAL',
            note_text: 'Old text',
            is_incident: false,
            is_locked: false,
            created_at: now,
            created_by: CAREGIVER_USER_ID,
          }],
        })
        .mockResolvedValueOnce({
          rows: [{
            id: NOTE_ID,
            visit_id: VISIT_ID,
            caregiver_id: CAREGIVER_ID,
            note_type: 'GENERAL',
            visibility: 'FAMILY_VISIBLE',
            note_text: 'Updated family-safe summary',
            is_incident: false,
            is_locked: false,
            created_at: now,
            updated_at: now,
            created_by: CAREGIVER_USER_ID,
          }],
        });

      const res = await request(app)
        .patch(`/api/visits/${VISIT_ID}/notes/${NOTE_ID}`)
        .send({ visibility: 'FAMILY_VISIBLE', noteText: 'Updated family-safe summary' });

      expect(res.status).toBe(200);
      expect(res.body.data.visibility).toBe('FAMILY_VISIBLE');
      expect(res.body.data.noteText).toBe('Updated family-safe summary');
      expect(logEventMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          resource: 'VISIT_NOTES',
          action: 'UPDATE',
          metadata: expect.objectContaining({
            noteId: NOTE_ID,
            previousVisibility: 'INTERNAL',
            visibility: 'FAMILY_VISIBLE',
            noteTextEdited: true,
          }),
        })
      );
      expect(JSON.stringify(logEventMock.mock.calls)).not.toContain('Updated family-safe summary');
    });

    it('rejects CAREGIVER editing another author note with 403 CAREGIVER_SCOPE_VIOLATION', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{
          id: NOTE_ID,
          visit_id: VISIT_ID,
          visit_org_id: ORG_ID,
          visit_caregiver_id: CAREGIVER_ID,
          note_type: 'GENERAL',
          visibility: 'INTERNAL',
          note_text: 'Other author note',
          is_incident: false,
          is_locked: false,
          created_at: new Date().toISOString(),
          created_by: OTHER_USER_ID,
        }],
      });

      const res = await request(app)
        .patch(`/api/visits/${VISIT_ID}/notes/${NOTE_ID}`)
        .send({ visibility: 'FAMILY_VISIBLE' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('CAREGIVER_SCOPE_VIOLATION');
    });

    it('rejects locked notes and notes older than 24 hours with 409 NOTE_LOCKED', async () => {
      const oldDate = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
      queryMock.mockResolvedValueOnce({
        rows: [{
          id: NOTE_ID,
          visit_id: VISIT_ID,
          visit_org_id: ORG_ID,
          visit_caregiver_id: CAREGIVER_ID,
          note_type: 'GENERAL',
          visibility: 'INTERNAL',
          note_text: 'Old note',
          is_incident: false,
          is_locked: false,
          created_at: oldDate,
          created_by: CAREGIVER_USER_ID,
        }],
      });

      const res = await request(app)
        .patch(`/api/visits/${VISIT_ID}/notes/${NOTE_ID}`)
        .send({ visibility: 'FAMILY_VISIBLE' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOTE_LOCKED');
    });

    it('rejects switching an INCIDENT note to FAMILY_VISIBLE with 400 INCIDENT_NOTES_MUST_BE_INTERNAL', async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{
          id: NOTE_ID,
          visit_id: VISIT_ID,
          visit_org_id: ORG_ID,
          visit_caregiver_id: CAREGIVER_ID,
          note_type: 'INCIDENT',
          visibility: 'INTERNAL',
          note_text: 'Incident',
          is_incident: true,
          incident_severity: 'MODERATE',
          is_locked: false,
          created_at: new Date().toISOString(),
          created_by: CAREGIVER_USER_ID,
        }],
      });

      const res = await request(app)
        .patch(`/api/visits/${VISIT_ID}/notes/${NOTE_ID}`)
        .send({ visibility: 'FAMILY_VISIBLE' });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INCIDENT_NOTES_MUST_BE_INTERNAL');
    });

    it.each(['FAMILY', 'FAMILY_MEMBER', 'CLIENT'])('rejects %s role with 403 PERMISSION_DENIED', async (role) => {
      currentTestUser = makeUser({ roles: [role], permissions: ['visits:read'], caregiverId: undefined });

      const res = await request(app)
        .patch(`/api/visits/${VISIT_ID}/notes/${NOTE_ID}`)
        .send({ visibility: 'FAMILY_VISIBLE' });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('PERMISSION_DENIED');
    });
  });

  describe('GET /api/visits/:id/notes', () => {
    it('returns only FAMILY_VISIBLE redacted notes to linked FAMILY caller', async () => {
      currentTestUser = makeUser({
        roles: ['FAMILY'],
        permissions: ['visits:read'],
        caregiverId: undefined,
        familyClientIds: [CLIENT_ID],
      });

      queryMock
        .mockResolvedValueOnce({
          rows: [{ id: VISIT_ID, client_id: CLIENT_ID, assigned_caregiver_id: CAREGIVER_ID, organization_id: ORG_ID, status: 'COMPLETED' }],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              id: NOTE_ID,
              visit_id: VISIT_ID,
              caregiver_id: CAREGIVER_ID,
              note_type: 'GENERAL',
              visibility: 'FAMILY_VISIBLE',
              note_text: 'Enjoyed walk',
              note_html: '<p>Enjoyed walk</p>',
              client_condition_notes: 'Internal edema note',
              is_incident: false,
              is_locked: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              created_by: CAREGIVER_USER_ID,
              author_first_name: 'Jane',
              author_last_name: 'Doe',
              author_email: 'jane@agency.com',
              author_roles: ['CAREGIVER'],
            },
            {
              id: '55555555-5555-4555-8555-555555555559',
              visit_id: VISIT_ID,
              caregiver_id: CAREGIVER_ID,
              note_type: 'CLINICAL',
              visibility: 'INTERNAL',
              note_text: 'Secret internal note',
              is_incident: false,
              is_locked: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              created_by: CAREGIVER_USER_ID,
            },
          ],
        });

      const res = await request(app).get(`/api/visits/${VISIT_ID}/notes`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].noteText).toBe('Enjoyed walk');
      expect(res.body.data[0].visibility).toBe('FAMILY_VISIBLE');
      expect(res.body.data[0].clientConditionNotes).toBeUndefined();
      expect(res.body.data[0].authorEmail).toBeUndefined();
      expect(res.body.data[0].caregiverId).toBeUndefined();
      expect(res.body.data[0].isLocked).toBeUndefined();
    });

    it('rejects unlinked FAMILY caller with 403 FAMILY_SCOPE_VIOLATION', async () => {
      currentTestUser = makeUser({
        roles: ['FAMILY'],
        permissions: ['visits:read'],
        caregiverId: undefined,
        familyClientIds: [OTHER_CLIENT_ID],
      });

      queryMock.mockResolvedValueOnce({
        rows: [{ id: VISIT_ID, client_id: CLIENT_ID, assigned_caregiver_id: CAREGIVER_ID, organization_id: ORG_ID, status: 'COMPLETED' }],
      });

      const res = await request(app).get(`/api/visits/${VISIT_ID}/notes`);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FAMILY_SCOPE_VIOLATION');
    });
  });

  describe('Sibling endpoint leak prevention for FAMILY / CLIENT', () => {
    it.each(['FAMILY', 'CLIENT'])('blocks %s on GET /api/visits, /calendar, /:id/completion, and POST /api/visit-notes/autofill-suggestions', async (role) => {
      currentTestUser = makeUser({
        roles: [role],
        permissions: ['visits:read'],
        caregiverId: undefined,
        familyClientIds: [CLIENT_ID],
        directClientId: CLIENT_ID,
      });

      const listRes = await request(app).get('/api/visits');
      expect(listRes.status).toBe(403);

      const calRes = await request(app).get('/api/visits/calendar?start_date=2026-01-01&end_date=2026-01-31');
      expect(calRes.status).toBe(403);

      const compRes = await request(app).get(`/api/visits/${VISIT_ID}/completion`);
      expect(compRes.status).toBe(403);

      const aiRes = await request(app)
        .post('/api/visit-notes/autofill-suggestions')
        .send({ visitId: VISIT_ID });
      expect(aiRes.status).toBe(403);
    });
  });
});
