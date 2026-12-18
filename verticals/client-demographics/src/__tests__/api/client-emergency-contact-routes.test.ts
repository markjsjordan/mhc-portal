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

let currentPermissions = ['clients:read', 'clients:create', 'clients:update', 'clients:delete'];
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

import { createClientRouter } from '../../api/client-handlers';
import { ClientService } from '../../service/client-service';
import type { Client, EmergencyContact } from '../../types/client';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';

const ec1: EmergencyContact = {
  id: 'ec-1',
  name: 'Jane Smith',
  relationship: 'Daughter',
  phone: { number: '(512) 555-0101', type: 'MOBILE', canReceiveSMS: true },
  isPrimary: true,
  canMakeHealthcareDecisions: true,
};

const ec2: EmergencyContact = {
  id: 'ec-2',
  name: 'Bob Smith',
  relationship: 'Son',
  phone: { number: '(512) 555-0202', type: 'HOME', canReceiveSMS: false },
  isPrimary: false,
  canMakeHealthcareDecisions: false,
};

function makeClient(contacts: EmergencyContact[] = [ec1]): Client {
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
    emergencyContacts: contacts,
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

const validCreateBody = {
  organizationId: ORG_ID,
  branchId: BRANCH_ID,
  firstName: 'John',
  lastName: 'Doe',
  dateOfBirth: '1950-01-01',
  primaryAddress: {
    type: 'HOME',
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
    country: 'US',
  },
  emergencyContacts: [
    {
      name: 'Jane Smith',
      relationship: 'Daughter',
      phone: { number: '(512) 555-0101', type: 'MOBILE', canReceiveSMS: true },
      isPrimary: true,
      canMakeHealthcareDecisions: true,
    },
  ],
};

describe('Client emergency contact API routes (wdvf3aenar)', () => {
  let app: Express;
  let storedClient: Client;

  beforeEach(() => {
    currentPermissions = ['clients:read', 'clients:create', 'clients:update', 'clients:delete'];
    currentRoles = ['ADMIN'];
    storedClient = makeClient([ec1]);

    const mockRepo = {
      findById: vi.fn().mockImplementation(async () => storedClient),
      create: vi.fn().mockImplementation(async (data: Partial<Client>) => {
        storedClient = { ...makeClient(), ...data };
        return storedClient;
      }),
      update: vi.fn().mockImplementation(async (_id: string, data: Partial<Client>) => {
        storedClient = { ...storedClient, ...data };
        return storedClient;
      }),
      generateClientNumber: vi.fn().mockResolvedValue('CL-0001'),
      findByClientNumber: vi.fn().mockResolvedValue(null),
      findByEmail: vi.fn().mockResolvedValue(null),
      getDb: vi.fn().mockReturnValue({
        query: vi.fn().mockResolvedValue({ rows: [{ id: BRANCH_ID }] }),
      }),
    };

    const service = new ClientService(mockRepo as never);
    app = express();
    app.use(express.json());
    app.use('/api', createClientRouter(service, {} as never));
    app.use((err: { statusCode?: number; message?: string }, _req: Request, res: Response, _next: NextFunction) => {
      res.status(err.statusCode ?? 500).json({ success: false, error: err.message ?? 'Error' });
    });
  });

  it('POST /api/clients returns 400 when emergencyContacts missing/empty/incomplete and 201 when valid', async () => {
    const withoutEc = { ...validCreateBody, emergencyContacts: undefined };
    expect((await request(app).post('/api/clients').send(withoutEc)).status).toBe(400);
    expect((await request(app).post('/api/clients').send({ ...validCreateBody, emergencyContacts: [] })).status).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/clients')
          .send({
            ...validCreateBody,
            emergencyContacts: [{ name: 'Jane', relationship: '', phone: { number: '5125550101', type: 'MOBILE', canReceiveSMS: false } }],
          })
      ).status
    ).toBe(400);

    const ok = await request(app).post('/api/clients').send(validCreateBody);
    expect(ok.status).toBe(201);
  });

  it('PATCH /api/clients/:id allows partial update without emergencyContacts and rejects empty array', async () => {
    expect((await request(app).patch(`/api/clients/${CLIENT_ID}`).send({ notes: 'ok' })).status).toBe(200);
    expect((await request(app).patch(`/api/clients/${CLIENT_ID}`).send({ emergencyContacts: [] })).status).toBe(400);
    expect(
      (await request(app).patch(`/api/clients/${CLIENT_ID}`).send({ emergencyContacts: validCreateBody.emergencyContacts })).status
    ).toBe(200);
  });

  it('PUT /api/clients/:id rejects omitted or empty emergencyContacts and accepts full valid payload', async () => {
    const withoutEc = { ...validCreateBody, emergencyContacts: undefined };
    expect((await request(app).put(`/api/clients/${CLIENT_ID}`).send(withoutEc)).status).toBe(400);
    expect((await request(app).put(`/api/clients/${CLIENT_ID}`).send({ ...validCreateBody, emergencyContacts: [] })).status).toBe(400);
    expect((await request(app).put(`/api/clients/${CLIENT_ID}`).send(validCreateBody)).status).toBe(200);
  });

  it('sub-resource endpoints enforce validation, RBAC, 404, and last-contact protection', async () => {
    const addOk = await request(app)
      .post(`/api/clients/${CLIENT_ID}/emergency-contacts`)
      .send({
        name: 'Bob Smith',
        relationship: 'Son',
        phone: { number: '(512) 555-0202', type: 'HOME', canReceiveSMS: false },
        isPrimary: false,
        canMakeHealthcareDecisions: false,
      });
    expect(addOk.status).toBe(200);

    const addBad = await request(app)
      .post(`/api/clients/${CLIENT_ID}/emergency-contacts`)
      .send({ name: '', relationship: 'Son', phone: { number: '123', type: 'HOME', canReceiveSMS: false } });
    expect(addBad.status).toBe(400);

    currentPermissions = ['clients:read'];
    currentRoles = ['CAREGIVER'];
    const addForbidden = await request(app)
      .post(`/api/clients/${CLIENT_ID}/emergency-contacts`)
      .send(ec2);
    expect(addForbidden.status).toBe(403);
    currentPermissions = ['clients:read', 'clients:create', 'clients:update', 'clients:delete'];
    currentRoles = ['ADMIN'];

    storedClient = makeClient([ec1, ec2]);
    expect(
      (await request(app).patch(`/api/clients/${CLIENT_ID}/emergency-contacts/ec-2`).send({ relationship: 'Brother' })).status
    ).toBe(200);
    expect(
      (await request(app).patch(`/api/clients/${CLIENT_ID}/emergency-contacts/missing`).send({ relationship: 'Brother' })).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/clients/${CLIENT_ID}/emergency-contacts/ec-2`)).status
    ).toBe(200);
    expect(
      (await request(app).delete(`/api/clients/${CLIENT_ID}/emergency-contacts/ec-1`)).status
    ).toBe(400);
  });
});
