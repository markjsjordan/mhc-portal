import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@folkcare/core/service/cache.service', () => ({
  getCacheService: () => ({
    getOrSet: vi.fn(async (_key: string, fetcher: () => Promise<unknown>) => fetcher()),
    del: vi.fn().mockResolvedValue(undefined),
    delPattern: vi.fn().mockResolvedValue(undefined),
  }),
}));

import express, { Express, NextFunction, Request, Response } from 'express';
import request from 'supertest';

let currentPermissions = ['clients:read', 'clients:update'];
let currentRoles = ['ADMIN'];

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@folkcare/core');
  return {
    ...actual,
    getCacheService: () => ({
      getOrSet: async (_key: string, fn: () => Promise<unknown>) => fn(),
      delete: async () => undefined,
      deletePattern: async () => undefined,
    }),
    AuthMiddleware: class {
      requireAuth = (req: Record<string, unknown>, _res: unknown, next: NextFunction) => {
        const user = {
          userId: 'user-1',
          organizationId: '11111111-1111-4111-8111-111111111111',
          branchIds: ['22222222-2222-4222-8222-222222222222'],
          roles: currentRoles,
          permissions: currentPermissions,
        };
        req['user'] = user;
        req['userContext'] = user;
        next();
      };
    },
  };
});

import { PermissionError, ValidationError, NotFoundError, UserContext } from '@folkcare/core';
import { ClientValidator } from '../../validation/client-validator.js';
import { ClientService } from '../../service/client-service.js';
import { createClientRouter } from '../../api/client-handlers.js';
import type { Client, ClientImportantNote } from '../../types/client.js';
import type { ClientRepository } from '../../repository/client-repository.js';
import type { ClientAuditService } from '../../service/client-audit-service.js';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';
const NOTE_ID = '44444444-4444-4444-8444-444444444444';
const MISSING_NOTE_ID = '55555555-5555-4555-8555-555555555555';

function makeClient(): Client {
  return {
    id: CLIENT_ID,
    organizationId: ORG_ID,
    branchId: BRANCH_ID,
    clientNumber: 'CL-0001',
    firstName: 'John',
    lastName: 'Doe',
    dateOfBirth: new Date('1950-01-01'),
    primaryAddress: {
      type: 'HOME',
      line1: '123 Main St',
      city: 'Austin',
      state: 'TX',
      postalCode: '78701',
      country: 'US',
    },
    emergencyContacts: [],
    status: 'ACTIVE',
    riskFlags: [],
    authorizedContacts: [],
    programs: [],
    serviceEligibility: {} as Client['serviceEligibility'],
    createdAt: new Date(),
    createdBy: 'admin-1',
    updatedAt: new Date(),
    updatedBy: 'admin-1',
    version: 1,
    deletedAt: null,
    deletedBy: null,
  };
}

function makeNote(overrides: Partial<ClientImportantNote> = {}): ClientImportantNote {
  const now = new Date('2026-12-19T00:00:00.000Z');
  return {
    id: NOTE_ID,
    clientId: CLIENT_ID,
    organizationId: ORG_ID,
    content: 'Use side gate; dog in backyard',
    createdBy: 'user-1',
    authorName: 'Jane Coordinator',
    updatedBy: null,
    updatedByName: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeContext(roles: string[], permissions: string[]): UserContext {
  return {
    userId: 'user-1',
    organizationId: ORG_ID,
    branchIds: [BRANCH_ID],
    roles,
    permissions,
  };
}

describe('ClientValidator.validateImportantNote', () => {
  const validator = new ClientValidator();

  it('accepts and trims valid note content', () => {
    const res = validator.validateImportantNote({ content: '  Allergic to latex  ' });
    expect(res.success).toBe(true);
    expect(res.data).toEqual({ content: 'Allergic to latex' });
  });

  it('rejects empty or whitespace-only content', () => {
    expect(validator.validateImportantNote({ content: '' }).success).toBe(false);
    expect(validator.validateImportantNote({ content: '   \n\t  ' }).success).toBe(false);
    expect(validator.validateImportantNote({}).success).toBe(false);
  });

  it('rejects content exceeding 5000 characters', () => {
    const tooLong = 'a'.repeat(5001);
    const res = validator.validateImportantNote({ content: tooLong });
    expect(res.success).toBe(false);
    expect(res.errors?.[0]?.message).toContain('5000');
  });
});

describe('ClientService — Important Notes (RBAC & HIPAA Audit)', () => {
  let repo: {
    findById: ReturnType<typeof vi.fn>;
    getConsentsByClientId: ReturnType<typeof vi.fn>;
    listImportantNotes: ReturnType<typeof vi.fn>;
    createImportantNote: ReturnType<typeof vi.fn>;
    updateImportantNote: ReturnType<typeof vi.fn>;
  };
  let auditService: { logAccess: ReturnType<typeof vi.fn> };
  let service: ClientService;

  beforeEach(() => {
    repo = {
      findById: vi.fn().mockResolvedValue(makeClient()),
      getConsentsByClientId: vi.fn().mockResolvedValue(undefined),
      listImportantNotes: vi.fn().mockResolvedValue([makeNote()]),
      createImportantNote: vi.fn().mockResolvedValue(makeNote()),
      updateImportantNote: vi
        .fn()
        .mockResolvedValue(
          makeNote({
            content: 'Updated gate code 4321',
            updatedBy: 'user-1',
            updatedByName: 'Jane Coordinator',
            updatedAt: new Date('2026-12-19T01:00:00.000Z'),
          })
        ),
    };
    auditService = {
      logAccess: vi.fn().mockResolvedValue(undefined),
    };
    service = new ClientService(
      repo as unknown as ClientRepository,
      auditService as unknown as ClientAuditService
    );
  });

  it('allows ADMIN and COORDINATOR to list, add, and update notes with HIPAA audit logging (no PHI in reason)', async () => {
    const coordinator = makeContext(['COORDINATOR'], ['clients:read', 'clients:update']);

    const notes = await service.listImportantNotes(CLIENT_ID, coordinator);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.authorName).toBe('Jane Coordinator');
    expect(auditService.logAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: CLIENT_ID,
        accessedBy: 'user-1',
        accessType: 'VIEW',
        accessReason: 'Viewed client important notes',
      })
    );

    const created = await service.addImportantNote(
      CLIENT_ID,
      { content: '  Use side gate; dog in backyard  ' },
      coordinator
    );
    expect(created.id).toBe(NOTE_ID);
    expect(repo.createImportantNote).toHaveBeenCalledWith(
      CLIENT_ID,
      ORG_ID,
      'Use side gate; dog in backyard',
      'user-1'
    );
    expect(auditService.logAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: CLIENT_ID,
        accessedBy: 'user-1',
        accessType: 'CREATE',
        accessReason: 'Added important note on client file',
      })
    );

    const updated = await service.updateImportantNote(
      CLIENT_ID,
      NOTE_ID,
      { content: 'Updated gate code 4321' },
      coordinator
    );
    expect(updated.content).toBe('Updated gate code 4321');
    expect(auditService.logAccess).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: CLIENT_ID,
        accessedBy: 'user-1',
        accessType: 'UPDATE',
        accessReason: 'Updated important note on client file',
      })
    );

    // Ensure no note content (PHI) leaked into any audit accessReason
    for (const call of auditService.logAccess.mock.calls) {
      const payload = call[0] as { accessReason?: string };
      expect(payload.accessReason).not.toContain('gate');
      expect(payload.accessReason).not.toContain('4321');
    }
  });

  it('allows CAREGIVER to read notes but denies add and update', async () => {
    const caregiver = makeContext(['CAREGIVER'], ['clients:read']);

    const notes = await service.listImportantNotes(CLIENT_ID, caregiver);
    expect(notes).toHaveLength(1);

    await expect(
      service.addImportantNote(CLIENT_ID, { content: 'Test note' }, caregiver)
    ).rejects.toThrow(PermissionError);

    await expect(
      service.updateImportantNote(CLIENT_ID, NOTE_ID, { content: 'Test note' }, caregiver)
    ).rejects.toThrow(PermissionError);
  });

  it('denies FAMILY, FAMILY_MEMBER, and CLIENT on list, add, and update', async () => {
    for (const role of ['FAMILY', 'FAMILY_MEMBER', 'CLIENT']) {
      const portalUser = makeContext([role], ['clients:read']);
      await expect(service.listImportantNotes(CLIENT_ID, portalUser)).rejects.toThrow(
        PermissionError
      );
      await expect(
        service.addImportantNote(CLIENT_ID, { content: 'Test' }, portalUser)
      ).rejects.toThrow(PermissionError);
      await expect(
        service.updateImportantNote(CLIENT_ID, NOTE_ID, { content: 'Test' }, portalUser)
      ).rejects.toThrow(PermissionError);
    }
  });

  it('throws ValidationError on blank content and NotFoundError when updating missing note', async () => {
    const admin = makeContext(['ADMIN'], ['clients:read', 'clients:update']);
    await expect(service.addImportantNote(CLIENT_ID, { content: '   ' }, admin)).rejects.toThrow(
      ValidationError
    );

    repo.updateImportantNote.mockResolvedValueOnce(null);
    await expect(
      service.updateImportantNote(CLIENT_ID, MISSING_NOTE_ID, { content: 'Valid' }, admin)
    ).rejects.toThrow(NotFoundError);
  });
});

describe('Client API Routes — /clients/:id/important-notes', () => {
  let app: Express;
  let repo: {
    findById: ReturnType<typeof vi.fn>;
    getConsentsByClientId: ReturnType<typeof vi.fn>;
    listImportantNotes: ReturnType<typeof vi.fn>;
    createImportantNote: ReturnType<typeof vi.fn>;
    updateImportantNote: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    currentRoles = ['ADMIN'];
    currentPermissions = ['clients:read', 'clients:update'];

    repo = {
      findById: vi.fn().mockResolvedValue(makeClient()),
      getConsentsByClientId: vi.fn().mockResolvedValue(undefined),
      listImportantNotes: vi.fn().mockResolvedValue([makeNote()]),
      createImportantNote: vi.fn().mockResolvedValue(makeNote()),
      updateImportantNote: vi
        .fn()
        .mockResolvedValue(makeNote({ content: 'Updated note text' })),
    };

    const service = new ClientService(repo as unknown as ClientRepository);
    app = express();
    app.use(express.json());
    app.use('/api', createClientRouter(service, {} as never));
    app.use((err: Error & { statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
      const status =
        err instanceof PermissionError
          ? 403
          : err instanceof ValidationError
            ? 400
            : err instanceof NotFoundError
              ? 404
              : err.statusCode ?? 500;
      res.status(status).json({ success: false, error: err.message });
    });
  });

  it('GET /api/clients/:id/important-notes returns 200 with notes', async () => {
    const res = await request(app).get(`/api/clients/${CLIENT_ID}/important-notes`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].content).toBe('Use side gate; dog in backyard');
  });

  it('POST /api/clients/:id/important-notes returns 201 on valid note and 400 on blank', async () => {
    const res = await request(app)
      .post(`/api/clients/${CLIENT_ID}/important-notes`)
      .send({ content: 'Use side gate; dog in backyard' });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(NOTE_ID);

    const badRes = await request(app)
      .post(`/api/clients/${CLIENT_ID}/important-notes`)
      .send({ content: '   ' });
    expect(badRes.status).toBe(400);
  });

  it('PATCH /api/clients/:id/important-notes/:noteId returns 200, 400 on invalid UUID, 404 on missing note', async () => {
    const okRes = await request(app)
      .patch(`/api/clients/${CLIENT_ID}/important-notes/${NOTE_ID}`)
      .send({ content: 'Updated note text' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.content).toBe('Updated note text');

    const badUuidRes = await request(app)
      .patch(`/api/clients/${CLIENT_ID}/important-notes/not-a-uuid`)
      .send({ content: 'Updated note text' });
    expect(badUuidRes.status).toBe(400);

    repo.updateImportantNote.mockResolvedValueOnce(null);
    const missingRes = await request(app)
      .patch(`/api/clients/${CLIENT_ID}/important-notes/${MISSING_NOTE_ID}`)
      .send({ content: 'Updated note text' });
    expect(missingRes.status).toBe(404);
  });

  it('returns 403 for FAMILY_MEMBER on GET and CAREGIVER on POST', async () => {
    currentRoles = ['FAMILY_MEMBER'];
    currentPermissions = ['clients:read'];
    const famRes = await request(app).get(`/api/clients/${CLIENT_ID}/important-notes`);
    expect(famRes.status).toBe(403);

    currentRoles = ['CAREGIVER'];
    currentPermissions = ['clients:read'];
    const cgRes = await request(app)
      .post(`/api/clients/${CLIENT_ID}/important-notes`)
      .send({ content: 'Should be denied' });
    expect(cgRes.status).toBe(403);
  });
});
