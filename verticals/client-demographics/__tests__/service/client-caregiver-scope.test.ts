import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ClientService } from '../../src/service/client-service.js';
import type { ClientRepository } from '../../src/repository/client-repository.js';
import type { ClientAuditService } from '../../src/service/client-audit-service.js';
import type { UserContext } from '@folkcare/core';

describe('CG-06 / wdvf3aenaw: caregiver assigned-client read scope', () => {
  let mockRepo: {
    findById: ReturnType<typeof vi.fn>;
    getConsentsByClientId: ReturnType<typeof vi.fn>;
    isCaregiverAssignedToClient: ReturnType<typeof vi.fn>;
  };
  let mockAudit: { logAccess: ReturnType<typeof vi.fn> };
  let service: ClientService;

  const caregiverContext = {
    userId: 'cg-user-1',
    organizationId: 'org-1',
    roles: ['CAREGIVER'],
    permissions: ['clients:read'],
  } as unknown as UserContext;

  beforeEach(() => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 'client-1',
        organizationId: 'org-1',
        firstName: 'Jane',
        lastName: 'Doe',
        ssn: '123-45-6789',
        insurance: { provider: 'Acme' },
        billingInfo: { acct: '123' },
      }),
      getConsentsByClientId: vi.fn().mockResolvedValue([]),
      isCaregiverAssignedToClient: vi.fn(),
    };
    mockAudit = { logAccess: vi.fn().mockResolvedValue(undefined) };
    service = new ClientService(
      mockRepo as unknown as ClientRepository,
      mockAudit as unknown as ClientAuditService
    );
  });

  it('rejects caregiver reads of unassigned clients with 403 PermissionError', async () => {
    mockRepo.isCaregiverAssignedToClient.mockResolvedValue(false);

    await expect(
      service.getClientById('client-1', caregiverContext)
    ).rejects.toThrow('Caregivers can only view information for assigned clients');
  });

  it('allows caregiver reads of assigned clients and omits SSN/billing/insurance', async () => {
    mockRepo.isCaregiverAssignedToClient.mockResolvedValue(true);

    const client = await service.getClientById('client-1', caregiverContext);
    expect(client.firstName).toBe('Jane');
    expect((client as Record<string, unknown>).ssn).toBeUndefined();
    expect((client as Record<string, unknown>).insurance).toBeUndefined();
    expect((client as Record<string, unknown>).billingInfo).toBeUndefined();
    expect(mockAudit.logAccess).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'client-1', accessType: 'VIEW' })
    );
  });
});
