import { describe, it, expect, vi, beforeEach } from 'vitest';
import express, { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { createUsersRouter } from '../users.js';
import type { Database } from '@folkcare/core';

let mockAuthUser: { userId: string; organizationId: string; roles: string[] } = {
  userId: 'admin-1',
  organizationId: 'org-1',
  roles: ['ADMIN'],
};

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual<typeof import('@folkcare/core')>('@folkcare/core');
  return {
    ...actual,
    AuthMiddleware: class {
      requireAuth = (req: Request, _res: Response, next: NextFunction): void => {
        (req as unknown as { user?: typeof mockAuthUser }).user = mockAuthUser;
        next();
      };
    },
  };
});

describe('TEAM-01 / wdvf3aepqu: team member status toggle & soft delete', () => {
  let mockQuery: ReturnType<typeof vi.fn>;
  let app: express.Express;

  beforeEach(() => {
    mockAuthUser = { userId: 'admin-1', organizationId: 'org-1', roles: ['ADMIN'] };
    mockQuery = vi.fn();
    app = express();
    app.use(express.json());
    app.use('/api/users', createUsersRouter({ query: mockQuery } as unknown as Database));
  });

  it('returns 403 for non-admin roles on PATCH /:id/status', async () => {
    mockAuthUser = { userId: 'cg-1', organizationId: 'org-1', roles: ['CAREGIVER'] };
    const res = await request(app)
      .patch('/api/users/user-2/status')
      .send({ isActive: false });
    expect(res.status).toBe(403);
  });

  it('returns 403 for non-admin roles on DELETE /:id', async () => {
    mockAuthUser = { userId: 'cg-1', organizationId: 'org-1', roles: ['CAREGIVER'] };
    const res = await request(app).delete('/api/users/user-2');
    expect(res.status).toBe(403);
  });

  it('prevents users from deactivating or deleting their own account', async () => {
    const patchRes = await request(app)
      .patch('/api/users/admin-1/status')
      .send({ isActive: false });
    expect(patchRes.status).toBe(400);

    const delRes = await request(app).delete('/api/users/admin-1');
    expect(delRes.status).toBe(400);
  });

  it('prevents standard admin from deactivating or deleting a super_admin', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ id: 'sa-1', role: 'SUPER_ADMIN', status: 'ACTIVE', organization_id: 'org-1' }],
    });

    const patchRes = await request(app)
      .patch('/api/users/sa-1/status')
      .send({ isActive: false });
    expect(patchRes.status).toBe(403);

    const delRes = await request(app).delete('/api/users/sa-1');
    expect(delRes.status).toBe(403);
  });

  it('allows admin to toggle another member status and logs audit', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: 'user-2', role: 'CAREGIVER', status: 'ACTIVE', organization_id: 'org-1' }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app)
      .patch('/api/users/user-2/status')
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: 'user-2', status: 'INACTIVE', isActive: false });
  });

  it('allows super_admin to soft-delete another member', async () => {
    mockAuthUser = { userId: 'sa-1', organizationId: 'org-1', roles: ['SUPER_ADMIN'] };
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: 'user-2', role: 'CAREGIVER', status: 'ACTIVE', organization_id: 'org-1' }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app).delete('/api/users/user-2');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ id: 'user-2', deleted: true, status: 'INACTIVE' });
  });
});
