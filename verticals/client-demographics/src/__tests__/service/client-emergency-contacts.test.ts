import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('@folkcare/core/service/cache.service', () => ({
  getCacheService: () => ({
    getOrSet: vi.fn(async (_key: string, fetcher: () => Promise<unknown>) => fetcher()),
    del: vi.fn().mockResolvedValue(undefined),
    delPattern: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@folkcare/core', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@folkcare/core');
  return {
    ...actual,
    getCacheService: () => ({
      getOrSet: async (_key: string, fn: () => Promise<unknown>) => fn(),
      delete: async () => undefined,
      deletePattern: async () => undefined,
    }),
  };
});

import { ValidationError, NotFoundError, UserContext } from '@folkcare/core';
import { ClientService } from '../../service/client-service';
import { ClientImportService } from '../../service/client-import-service';
import type { Client, CreateClientInput, EmergencyContact } from '../../types/client';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const BRANCH_ID = '22222222-2222-4222-8222-222222222222';
const CLIENT_ID = '33333333-3333-4333-8333-333333333333';

const adminContext: UserContext = {
  userId: 'admin-1',
  organizationId: ORG_ID,
  branchIds: [BRANCH_ID],
  roles: ['ADMIN'],
  permissions: ['clients:read', 'clients:create', 'clients:update', 'clients:delete'],
};

const validContact: EmergencyContact = {
  id: 'ec-1',
  name: 'Jane Smith',
  relationship: 'Daughter',
  phone: { number: '(512) 555-0101', type: 'MOBILE', canReceiveSMS: true },
  isPrimary: true,
  canMakeHealthcareDecisions: true,
};

const secondContact: EmergencyContact = {
  id: 'ec-2',
  name: 'Bob Smith',
  relationship: 'Son',
  phone: { number: '(512) 555-0202', type: 'HOME', canReceiveSMS: false },
  isPrimary: false,
  canMakeHealthcareDecisions: false,
};

function makeClient(contacts: EmergencyContact[] = [validContact]): Client {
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

function makeBaseCreateInput(overrides: Partial<CreateClientInput> = {}): CreateClientInput {
  return {
    organizationId: ORG_ID,
    branchId: BRANCH_ID,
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
    emergencyContacts: [
      {
        id: 'ec-new',
        name: '  Jane Smith  ',
        relationship: '  Daughter  ',
        phone: { number: ' (512) 555-0101 ', type: 'MOBILE', canReceiveSMS: true },
        isPrimary: true,
        canMakeHealthcareDecisions: true,
      },
    ],
    ...overrides,
  };
}

describe('ClientService emergency contacts (wdvf3aenar)', () => {
  let mockRepo: {
    findById: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    generateClientNumber: ReturnType<typeof vi.fn>;
    findByClientNumber: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    softDelete: ReturnType<typeof vi.fn>;
    getDb: ReturnType<typeof vi.fn>;
  };
  let service: ClientService;

  beforeEach(() => {
    mockRepo = {
      findById: vi.fn(),
      create: vi.fn().mockImplementation(async (data: Partial<Client>) => ({ ...makeClient(), ...data })),
      update: vi.fn().mockImplementation(async (_id: string, data: Partial<Client>) => ({ ...makeClient(), ...data })),
      generateClientNumber: vi.fn().mockResolvedValue('CL-0001'),
      findByClientNumber: vi.fn().mockResolvedValue(null),
      findByEmail: vi.fn().mockResolvedValue(null),
      search: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, totalPages: 0 }),
      softDelete: vi.fn().mockResolvedValue(undefined),
      getDb: vi.fn().mockReturnValue({
        query: vi.fn().mockResolvedValue({ rows: [{ id: BRANCH_ID }] }),
      }),
    };
    service = new ClientService(mockRepo as never);
  });

  it('createClient persists normalized emergencyContacts and rejects missing/empty/incomplete', async () => {
    const created = await service.createClient(makeBaseCreateInput(), adminContext);
    expect(mockRepo.create).toHaveBeenCalledTimes(1);
    expect(created.emergencyContacts).toHaveLength(1);
    expect(created.emergencyContacts[0]?.name).toBe('Jane Smith');
    expect(created.emergencyContacts[0]?.relationship).toBe('Daughter');
    expect(created.emergencyContacts[0]?.id).toBeTruthy();

    await expect(
      service.createClient(makeBaseCreateInput({ emergencyContacts: [] }), adminContext)
    ).rejects.toThrow(ValidationError);

    await expect(
      service.createClient({ ...makeBaseCreateInput(), emergencyContacts: undefined as never }, adminContext)
    ).rejects.toThrow(ValidationError);
  });

  it('updateClient (PATCH) allows partial update without emergencyContacts and rejects empty array', async () => {
    mockRepo.findById.mockResolvedValue(makeClient([validContact]));
    await service.updateClient(CLIENT_ID, { notes: 'Updated note' }, adminContext);
    expect(mockRepo.update).toHaveBeenCalledTimes(1);

    await expect(
      service.updateClient(CLIENT_ID, { emergencyContacts: [] }, adminContext)
    ).rejects.toThrow(ValidationError);
  });

  it('replaceClient (PUT) requires emergencyContacts', async () => {
    mockRepo.findById.mockResolvedValue(makeClient([validContact]));
    await expect(
      service.replaceClient(
        CLIENT_ID,
        { firstName: 'John', lastName: 'Doe', dateOfBirth: new Date('1950-01-01') },
        adminContext
      )
    ).rejects.toThrow(ValidationError);
  });

  it('addEmergencyContact assigns id and maintains single primary', async () => {
    mockRepo.findById.mockResolvedValue(makeClient([validContact]));
    const updated = await service.addEmergencyContact(
      CLIENT_ID,
      {
        name: 'Bob Smith',
        relationship: 'Son',
        phone: { number: '(512) 555-0202', type: 'HOME', canReceiveSMS: false },
        isPrimary: true,
        canMakeHealthcareDecisions: false,
      },
      adminContext
    );
    expect(updated.emergencyContacts).toHaveLength(2);
    expect(updated.emergencyContacts.filter((c) => c.isPrimary)).toHaveLength(1);
    expect(updated.emergencyContacts[1]?.isPrimary).toBe(true);
  });

  it('updateEmergencyContact throws NotFoundError for unknown contactId and toggles single primary', async () => {
    mockRepo.findById.mockResolvedValue(makeClient([validContact, secondContact]));
    await expect(
      service.updateEmergencyContact(CLIENT_ID, 'missing-id', { name: 'X' }, adminContext)
    ).rejects.toThrow(NotFoundError);

    const updated = await service.updateEmergencyContact(
      CLIENT_ID,
      'ec-2',
      { isPrimary: true },
      adminContext
    );
    expect(updated.emergencyContacts.find((c) => c.id === 'ec-2')?.isPrimary).toBe(true);
    expect(updated.emergencyContacts.find((c) => c.id === 'ec-1')?.isPrimary).toBe(false);
  });

  it('removeEmergencyContact blocks removing last contact, throws 404 on unknown id, and promotes next primary', async () => {
    mockRepo.findById.mockResolvedValue(makeClient([validContact]));
    await expect(service.removeEmergencyContact(CLIENT_ID, 'ec-1', adminContext)).rejects.toThrow(
      ValidationError
    );

    mockRepo.findById.mockResolvedValue(makeClient([validContact, secondContact]));
    await expect(service.removeEmergencyContact(CLIENT_ID, 'unknown', adminContext)).rejects.toThrow(
      NotFoundError
    );

    const updated = await service.removeEmergencyContact(CLIENT_ID, 'ec-1', adminContext);
    expect(updated.emergencyContacts).toHaveLength(1);
    expect(updated.emergencyContacts[0]?.id).toBe('ec-2');
    expect(updated.emergencyContacts[0]?.isPrimary).toBe(true);
  });

  it('ClientImportService flags missing emergency contact on new rows but allows updateExisting without them', async () => {
    const mockDb = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    };
    const importService = new ClientImportService(mockDb as never);
    const row = {
      first_name: 'Jane',
      last_name: 'Doe',
      date_of_birth: '1980-01-01',
      branch_id: BRANCH_ID,
      address_line1: '123 Main St',
      address_city: 'Austin',
      address_state: 'TX',
      address_postal_code: '78701',
    };

    const createPreview = await importService.validateAndPreview([row], {
      organizationId: ORG_ID,
      userId: 'admin-1',
      updateExisting: false,
    });
    expect(createPreview.errorCount).toBe(1);

    mockDb.query.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM branches')) {
        return { rows: [{ id: BRANCH_ID }] };
      }
      return {
        rows: [
          {
            id: CLIENT_ID,
            client_number: 'CL-0001',
            first_name: 'Jane',
            last_name: 'Doe',
            date_of_birth: '1980-01-01',
            email: null,
            ssn: null,
          },
        ],
      };
    });
    const updatePreview = await importService.validateAndPreview(
      [{ ...row, client_number: 'CL-0001' }],
      {
        organizationId: ORG_ID,
        userId: 'admin-1',
        updateExisting: true,
      }
    );
    expect(updatePreview.errorCount).toBe(0);
  });
});
