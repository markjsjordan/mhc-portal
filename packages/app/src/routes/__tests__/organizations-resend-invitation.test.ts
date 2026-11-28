/**
 * Route-Level Tests: POST /api/organizations/:id/invitations/:invitationId/resend
 *
 * Proves that the resend invitation route dispatches an invitation email via
 * the email service. These tests target the real route handler with the real
 * OrganizationService wired to a mocked database and mocked email service.
 *
 * Ticket: wdvf3adnz7 — fix: resend invite emails now dispatch via email service
 *
 * NOTE ON MOCKING STRATEGY:
 * OrganizationService (dist) imports createEmailService from its own relative
 * './email-service.js' (not from the @folkcare/core barrel). We mock that exact
 * resolved dist path so the real OrganizationService picks up our mock.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { type Express } from 'express';
import request from 'supertest';
import type { Database } from '@folkcare/core';

// ------------------------------------------------------------------ mocks ---

const mockSendInvitation = vi.fn<(...args: any[]) => Promise<void>>();

// Mock the actual dist path that organization-service.js imports from.
vi.mock(
  '/Users/markjordan/mhc-portal/packages/core/dist/service/email-service.js',
  () => ({
    createEmailService: vi.fn(() => ({ sendInvitation: mockSendInvitation })),
  })
);

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual('@folkcare/core');
  return {
    ...actual,
    AuthMiddleware: vi.fn().mockImplementation(function () {
      return {
        requireAuth: (req: any, _res: any, next: any): void => {
          req.user ??= {
            userId: 'user-admin-uuid-0001',
            email: 'admin@example.com',
            organizationId: 'org-uuid-0001',
            roles: ['ORG_ADMIN'],
            permissions: ['organizations:read', 'organizations:write'],
          };
          next();
        },
        requireSameOrganization: () => (_req: any, _res: any, next: any): void => next(),
        requireRole: () => (_req: any, _res: any, next: any): void => next(),
        auditImpersonatedActions: (_req: any, _res: any, next: any): void => next(),
      };
    }),
  };
});

import { AuditService } from '@folkcare/core';

// ---------------------------------------------------------------- helpers ---

const ORG_ID = 'org-uuid-0001';
const INVITE_ID = 'invite-uuid-0001';
const USER_ID = 'user-admin-uuid-0001';
const INVITE_TOKEN = 'tok-abc-123';

function makeInviteRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: INVITE_ID,
    token: INVITE_TOKEN,
    organization_id: ORG_ID,
    email: 'recipient@example.com',
    first_name: 'Alice',
    last_name: 'Smith',
    roles: ['CAREGIVER'],
    branch_ids: [],
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    status: 'PENDING',
    accepted_user_id: null,
    accepted_at: null,
    target_type: null,
    target_id: null,
    created_at: new Date(),
    created_by: USER_ID,
    updated_at: new Date(),
    updated_by: USER_ID,
    ...overrides,
  };
}

function makeOrgRow(): Record<string, unknown> {
  return {
    id: ORG_ID,
    name: 'Acme Home Care',
    legal_name: null,
    state_code: 'TX',
    tax_id: null,
    license_number: null,
    phone: null,
    email: null,
    website: null,
    primary_address: { street: '1 Main St', city: 'Austin', state: 'TX', zip: '78701' },
    billing_address: null,
    settings: {},
    status: 'ACTIVE',
    created_at: new Date(),
    created_by: USER_ID,
    updated_at: new Date(),
    updated_by: USER_ID,
    version: 1,
    deleted_at: null,
    deleted_by: null,
  };
}

function makeUserRow(): Record<string, unknown> {
  return {
    id: USER_ID,
    organization_id: ORG_ID,
    first_name: 'Bob',
    last_name: 'Admin',
    email: 'admin@example.com',
    username: 'admin',
    roles: ['ORG_ADMIN'],
    branch_ids: [],
    status: 'ACTIVE',
  };
}

function makeDeniedAuthMiddleware(): Record<string, unknown> {
  return {
    requireAuth: (req: any, _res: any, next: any): void => {
      req.user = {
        userId: USER_ID,
        email: 'viewer@example.com',
        organizationId: ORG_ID,
        roles: ['VIEWER'],
        permissions: [],
      };
      next();
    },
    requireSameOrganization: () => (_req: any, _res: any, next: any): void => next(),
    requireRole: () => (_req: any, res: any): void => {
      res.status(403).json({ success: false, error: 'Forbidden' });
    },
    auditImpersonatedActions: (_req: any, _res: any, next: any): void => next(),
  };
}

// ------------------------------------------------------------ test suite ---

import { createOrganizationRouter } from '../organizations.js';

describe('POST /api/organizations/:id/invitations/:invitationId/resend — route-level', () => {
  let mockDb: any;
  let app: Express;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSendInvitation.mockResolvedValue();
    vi.spyOn(AuditService.prototype, 'logEvent').mockResolvedValue(undefined as never);

    mockDb = {
      query: vi.fn(),
      transaction: vi.fn((fn: any) =>
        fn({ query: vi.fn().mockResolvedValue({ rows: [] }) })
      ),
      getPool: vi.fn().mockReturnValue({}),
    };

    app = express();
    app.use(express.json());
    app.use('/api', createOrganizationRouter(mockDb as unknown as Database));
  });

  // -----------------------------------------------------------------
  // (a) Happy path: success + sendInvitation called with correct args
  // -----------------------------------------------------------------
  it('(a) 200 success — sendInvitation called once with correct payload', async () => {
    // DB call sequence inside OrganizationService.resendInvitation:
    // 1. userRepo.getOrganizationInvites  → invite row
    // 2. userRepo.resendInviteToken        → update (no rows returned)
    // 3. organizationRepo.getOrganizationById → org row
    // 4. userRepo.getUserById              → user row
    mockDb.query
      .mockResolvedValueOnce({ rows: [makeInviteRow()] })   // getOrganizationInvites
      .mockResolvedValueOnce({ rows: [] })                   // resendInviteToken
      .mockResolvedValueOnce({ rows: [makeOrgRow()] })       // getOrganizationById
      .mockResolvedValueOnce({ rows: [makeUserRow()] });     // getUserById

    const res = await request(app)
      .post(`/api/organizations/${ORG_ID}/invitations/${INVITE_ID}/resend`)
      .expect(200);

    expect(res.body).toEqual({ success: true, message: 'Invitation resent successfully' });

    expect(mockSendInvitation).toHaveBeenCalledOnce();
    const callArg = mockSendInvitation.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(callArg).toMatchObject({
      recipientEmail: 'recipient@example.com',
      recipientName: 'Alice Smith',
      inviterName: 'Bob Admin',
      organizationName: 'Acme Home Care',
      invitationToken: INVITE_TOKEN,
    });
    expect(callArg['expiresAt']).toBeInstanceOf(Date);
  });

  // -----------------------------------------------------------------
  // (b) 500 when invitation not found (route catches all errors → 500)
  // -----------------------------------------------------------------
  it('(b) 500 when invitation not found', async () => {
    // getOrganizationInvites returns empty list → NotFoundError thrown inside service
    mockDb.query.mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .post(`/api/organizations/${ORG_ID}/invitations/${INVITE_ID}/resend`)
      .expect(500);

    expect(res.body).toMatchObject({ success: false, error: 'Failed to resend invitation' });
    expect(mockSendInvitation).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------
  // (c) 500 when invitation is not PENDING (ValidationError)
  // -----------------------------------------------------------------
  it('(c) 500 when invitation status is ACCEPTED (not PENDING)', async () => {
    mockDb.query.mockResolvedValueOnce({ rows: [makeInviteRow({ status: 'ACCEPTED' })] });

    const res = await request(app)
      .post(`/api/organizations/${ORG_ID}/invitations/${INVITE_ID}/resend`)
      .expect(500);

    expect(res.body).toMatchObject({ success: false, error: 'Failed to resend invitation' });
    expect(mockSendInvitation).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------
  // (d) 403 when user lacks required role (middleware denies access)
  // -----------------------------------------------------------------
  it('(d) 403 when user has no admin role', async () => {
    const { AuthMiddleware: MockAM } = await import('@folkcare/core');
    (MockAM as any).mockImplementationOnce(function () { return makeDeniedAuthMiddleware(); });

    const restrictedApp = express();
    restrictedApp.use(express.json());
    restrictedApp.use('/api', createOrganizationRouter(mockDb as unknown as Database));

    const res = await request(restrictedApp)
      .post(`/api/organizations/${ORG_ID}/invitations/${INVITE_ID}/resend`)
      .expect(403);

    expect(res.body).toMatchObject({ error: 'Forbidden' });
    expect(mockSendInvitation).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------
  // (e) Email service failure: route currently returns 500
  // -----------------------------------------------------------------
  it('(e) 500 when email service throws', async () => {
    mockDb.query
      .mockResolvedValueOnce({ rows: [makeInviteRow()] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [makeOrgRow()] })
      .mockResolvedValueOnce({ rows: [makeUserRow()] });

    mockSendInvitation.mockRejectedValueOnce(new Error('SMTP connection refused'));

    const res = await request(app)
      .post(`/api/organizations/${ORG_ID}/invitations/${INVITE_ID}/resend`)
      .expect(500);

    expect(res.body).toMatchObject({ success: false, error: 'Failed to resend invitation' });
    // sendInvitation was called (the attempt was made)
    expect(mockSendInvitation).toHaveBeenCalledOnce();
  });
});
