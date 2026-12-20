import { describe, it, expect } from 'vitest';
import {
  isRoleEligibleForVisitType,
  getRoleIneligibilityMessage,
  normalizeStaffRole,
} from '../visit-role-eligibility.js';

describe('visit-role-eligibility (VIS-02 / wdvf3aenav)', () => {
  it('normalizes common staff role strings', () => {
    expect(normalizeStaffRole('Caregiver')).toBe('CAREGIVER');
    expect(normalizeStaffRole('CNA')).toBe('CAREGIVER');
    expect(normalizeStaffRole('RN')).toBe('NURSE');
    expect(normalizeStaffRole('Nurse')).toBe('NURSE');
    expect(normalizeStaffRole('Care Manager')).toBe('CARE_MANAGER');
    expect(normalizeStaffRole('CARE_COORDINATOR')).toBe('CARE_MANAGER');
  });

  it('allows Caregiver, Nurse, and Care Manager on HOME_CARE and CONCIERGE', () => {
    for (const visitType of ['HOME_CARE', 'CONCIERGE']) {
      expect(isRoleEligibleForVisitType(visitType, 'CAREGIVER')).toBe(true);
      expect(isRoleEligibleForVisitType(visitType, 'NURSE')).toBe(true);
      expect(isRoleEligibleForVisitType(visitType, 'CARE_MANAGER')).toBe(true);
    }
  });

  it('excludes Caregiver on NURSING, MED_CHECK, and CARE_MANAGEMENT', () => {
    for (const visitType of ['NURSING', 'MED_CHECK', 'CARE_MANAGEMENT']) {
      expect(isRoleEligibleForVisitType(visitType, 'CAREGIVER')).toBe(false);
      expect(isRoleEligibleForVisitType(visitType, 'CNA')).toBe(false);
      expect(isRoleEligibleForVisitType(visitType, 'NURSE')).toBe(true);
      expect(isRoleEligibleForVisitType(visitType, 'RN')).toBe(true);
      expect(isRoleEligibleForVisitType(visitType, 'CARE_MANAGER')).toBe(true);
    }
  });

  it('formats a clear error message for ineligible role assignments', () => {
    const msg = getRoleIneligibilityMessage('NURSING', 'Caregiver');
    expect(msg).toContain('Caregiver');
    expect(msg).toContain('NURSING');
    expect(msg).toContain('Nurse, Care Manager');
  });
});
