import { describe, it, expect } from 'vitest';
import { projectClientForRole } from '../../permissions/data-projections.js';
import type { UserContext } from '../../permissions/permission-service.js';

describe('HIPAA Minimum-Necessary caregiver client projection (D3 / wdvf3aenam)', () => {
  const caregiverContext = {
    userId: 'cg-user-1',
    organizationId: 'org-1',
    roles: ['CAREGIVER'],
    permissions: ['clients:read'],
  } as unknown as UserContext;

  it('keeps care-relevant fields and excludes SSN, billing, and insurance for caregivers', () => {
    const fullClient = {
      id: 'client-1',
      firstName: 'Jane',
      lastName: 'Doe',
      address: '123 Main St',
      careInstructions: 'Assist with mobility',
      emergencyContacts: [{ name: 'John Doe', phone: '555-0100' }],
      importantNotes: 'Prefers quiet mornings',
      ssn: '123-45-6789',
      social_security_number: '123-45-6789',
      billingInfo: { account: 'ACCT-1' },
      paymentMethod: 'card',
      financialInfo: { balance: 100 },
      insurance: { provider: 'Acme Health' },
      insuranceInfo: { policyId: 'POL-99' },
      medicaidNumber: 'MED-123',
      medicareNumber: 'MCR-456',
      payerInfo: { name: 'State Medicaid' },
    };

    const projected = projectClientForRole(fullClient, caregiverContext);

    expect(projected.id).toBe('client-1');
    expect(projected.firstName).toBe('Jane');
    expect(projected.address).toBe('123 Main St');
    expect(projected.careInstructions).toBe('Assist with mobility');
    expect(projected.emergencyContacts).toEqual([{ name: 'John Doe', phone: '555-0100' }]);
    expect(projected.importantNotes).toBe('Prefers quiet mornings');

    expect(projected.ssn).toBeUndefined();
    expect(projected.social_security_number).toBeUndefined();
    expect(projected.billingInfo).toBeUndefined();
    expect(projected.paymentMethod).toBeUndefined();
    expect(projected.financialInfo).toBeUndefined();
    expect(projected.insurance).toBeUndefined();
    expect(projected.insuranceInfo).toBeUndefined();
    expect(projected.medicaidNumber).toBeUndefined();
    expect(projected.medicareNumber).toBeUndefined();
    expect(projected.payerInfo).toBeUndefined();
  });
});
