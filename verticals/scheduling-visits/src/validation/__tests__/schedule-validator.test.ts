import { describe, it, expect } from 'vitest';
import { visitTypeSchema, ScheduleValidator } from '../schedule-validator.js';

describe('visitTypeSchema validation', () => {
  const canonicalTypes = [
    'HOME_CARE',
    'MED_CHECK',
    'NURSING',
    'CARE_MANAGEMENT',
    'CONCIERGE',
  ] as const;

  const legacyTypes = ['REGULAR', 'INITIAL', 'SUPERVISION', 'ASSESSMENT'] as const;

  it.each(canonicalTypes)('accepts canonical visitType %s', (visitType) => {
    expect(visitTypeSchema.safeParse(visitType).success).toBe(true);
  });

  it.each(legacyTypes)('rejects legacy visitType %s', (visitType) => {
    expect(visitTypeSchema.safeParse(visitType).success).toBe(false);
  });

  it('rejects unknown visitType values in ScheduleValidator.validateVisit', () => {
    const baseInput = {
      organizationId: '11111111-1111-4111-8111-111111111111',
      branchId: '22222222-2222-4222-8222-222222222222',
      clientId: '33333333-3333-4333-8333-333333333333',
      serviceTypeId: '44444444-4444-4444-8444-444444444444',
      serviceTypeName: 'Personal Care',
      scheduledDate: '2026-12-20',
      scheduledStartTime: '09:00',
      scheduledEndTime: '11:00',
      address: {
        line1: '123 Main St',
        city: 'Austin',
        state: 'TX',
        postalCode: '78701',
        country: 'US',
      },
    };

    expect(() =>
      ScheduleValidator.validateVisit({ ...baseInput, visitType: 'HOME_CARE' })
    ).not.toThrow();

    for (const legacy of legacyTypes) {
      expect(() =>
        ScheduleValidator.validateVisit({ ...baseInput, visitType: legacy })
      ).toThrow();
    }
  });
});
