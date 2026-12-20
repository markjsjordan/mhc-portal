import { describe, it, expect } from 'vitest';
import { isRoleEligibleForVisitType } from '../visitRoleEligibility';

describe('visitRoleEligibility (VIS-02 / wdvf3aenav)', () => {
  it('allows Caregiver, Nurse, and Care Manager for HOME_CARE and CONCIERGE', () => {
    expect(isRoleEligibleForVisitType('HOME_CARE', 'Caregiver')).toBe(true);
    expect(isRoleEligibleForVisitType('HOME_CARE', 'Nurse')).toBe(true);
    expect(isRoleEligibleForVisitType('HOME_CARE', 'Care Manager')).toBe(true);
    expect(isRoleEligibleForVisitType('CONCIERGE', 'Caregiver')).toBe(true);
  });

  it('excludes Caregiver for NURSING, MED_CHECK, and CARE_MANAGEMENT', () => {
    expect(isRoleEligibleForVisitType('NURSING', 'Caregiver')).toBe(false);
    expect(isRoleEligibleForVisitType('MED_CHECK', 'Caregiver')).toBe(false);
    expect(isRoleEligibleForVisitType('CARE_MANAGEMENT', 'Caregiver')).toBe(false);
    expect(isRoleEligibleForVisitType('NURSING', 'RN')).toBe(true);
    expect(isRoleEligibleForVisitType('MED_CHECK', 'Care Manager')).toBe(true);
    expect(isRoleEligibleForVisitType('CARE_MANAGEMENT', 'Nurse')).toBe(true);
  });
});
