import { describe, it, expect } from 'vitest';
import { mapClientToIntakeData } from '../mappers';
import type { Client } from '../../types/client';

const baseClient: Client = {
  id: '00000000-0000-0000-0000-000000000001',
  organizationId: '00000000-0000-0000-0000-000000000010',
  branchId: '00000000-0000-0000-0000-000000000020',
  clientNumber: 'CL-001',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1950-05-15',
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
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('mapClientToIntakeData', () => {
  it('defaults medicalDiagnoses to an empty array when assessmentData is absent', () => {
    const result = mapClientToIntakeData(baseClient);
    expect(result.medicalDiagnoses).toEqual([]);
    expect(result.conditions).toEqual([]);
  });

  it('preserves medicalDiagnoses and care assessment fields when present', () => {
    const clientWithAssessment: Client = {
      ...baseClient,
      assessmentData: {
        mobility: 'wheelchair',
        cognitive: 'moderate',
        conditions: ['Hypertension'],
        medicalDiagnoses: [
          {
            code: 'I10',
            description: 'Essential hypertension',
            isPrimary: true,
            notes: 'Stable',
          },
        ],
        medications: [{ name: 'Lisinopril', dosage: '10mg', frequency: '1x daily' }],
      },
    };

    const result = mapClientToIntakeData(clientWithAssessment);

    expect(result.mobility).toBe('wheelchair');
    expect(result.cognitive).toBe('moderate');
    expect(result.conditions).toEqual(['Hypertension']);
    expect(result.medicalDiagnoses).toEqual([
      {
        code: 'I10',
        description: 'Essential hypertension',
        isPrimary: true,
        notes: 'Stable',
      },
    ]);
    expect(result.medications).toEqual([
      { name: 'Lisinopril', dosage: '10mg', frequency: '1x daily' },
    ]);
  });
});
