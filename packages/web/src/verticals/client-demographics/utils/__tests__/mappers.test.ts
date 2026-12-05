import { describe, it, expect } from 'vitest';
import { mapClientToIntakeData } from '../mappers.js';
import type { Client } from '../../types/client.js';

const baseClient: Client = {
  id: 'client-1',
  organizationId: 'org-1',
  branchId: 'branch-1',
  clientNumber: 'CL-001',
  firstName: 'Jane',
  lastName: 'Doe',
  dateOfBirth: '1950-06-15T00:00:00.000Z',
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
  it('maps structured allergies to both allergyDetails and string[] allergies', () => {
    const client: Client = {
      ...baseClient,
      allergies: [
        {
          id: 'allergy-1',
          allergen: 'Penicillin',
          type: 'MEDICATION',
          reaction: 'Hives',
          severity: 'SEVERE',
        },
        {
          id: 'allergy-2',
          allergen: 'Peanuts',
          type: 'FOOD',
          reaction: 'Anaphylaxis',
          severity: 'LIFE_THREATENING',
        },
      ],
      noKnownAllergies: false,
    };

    const mapped = mapClientToIntakeData(client);
    expect(mapped.allergies).toEqual(['Penicillin', 'Peanuts']);
    expect(mapped.allergyDetails).toHaveLength(2);
    expect(mapped.allergyDetails?.[0]?.allergen).toBe('Penicillin');
    expect(mapped.noKnownAllergies).toBe(false);
  });

  it('maps noKnownAllergies (NKDA) flag cleanly', () => {
    const client: Client = {
      ...baseClient,
      allergies: [],
      noKnownAllergies: true,
    };

    const mapped = mapClientToIntakeData(client);
    expect(mapped.allergies).toEqual([]);
    expect(mapped.allergyDetails).toEqual([]);
    expect(mapped.noKnownAllergies).toBe(true);
  });

  it('defaults allergies and noKnownAllergies when omitted on legacy records', () => {
    const mapped = mapClientToIntakeData(baseClient);
    expect(mapped.allergies).toEqual([]);
    expect(mapped.allergyDetails).toEqual([]);
    expect(mapped.noKnownAllergies).toBe(false);
  });
});
