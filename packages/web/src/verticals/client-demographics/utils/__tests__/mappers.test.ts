import { describe, it, expect } from 'vitest';
import { mapClientToIntakeData } from '../mappers';
import type { Client } from '../../types/client';

const baseClient: Client = {
  id: 'client-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientNumber: 'CL-001',
  firstName: 'John',
  lastName: 'Smith',
  dateOfBirth: '1950-05-10',
  primaryAddress: {
    type: 'HOME',
    line1: '200 Oak Ave',
    city: 'Dallas',
    state: 'TX',
    postalCode: '75201',
    country: 'US',
  },
  emergencyContacts: [],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

describe('mapClientToIntakeData', () => {
  it('maps assessmentData.codeStatus and codeStatusNotes when present', () => {
    const result = mapClientToIntakeData({
      ...baseClient,
      assessmentData: {
        codeStatus: 'dnr_dni',
        codeStatusNotes: 'POLST signed 2026-01-15',
      },
    });

    expect(result.codeStatus).toBe('dnr_dni');
    expect(result.codeStatusNotes).toBe('POLST signed 2026-01-15');
  });

  it('handles missing assessmentData gracefully', () => {
    const result = mapClientToIntakeData(baseClient);

    expect(result.codeStatus).toBeUndefined();
    expect(result.codeStatusNotes).toBe('');
  });
});
