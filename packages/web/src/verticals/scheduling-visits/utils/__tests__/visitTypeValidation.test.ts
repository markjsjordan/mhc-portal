import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  validateVisitType,
  validateCaregiverEligibility,
  validateVisitDuration,
  validateVisitTypeChangeAfterAssignment,
  validateVisitCreation,
  getEligibleVisitTypesForCaregiver,
} from '../visitTypeValidation';
import type { VisitType } from '../../types';

describe('visitTypeValidation', () => {
  describe('validateVisitType', () => {
    test('accepts all valid visit types', () => {
      const validTypes = [
        'HOME_CARE',
        'MED_CHECK',
        'NURSING',
        'CARE_MANAGEMENT',
        'CONCIERGE',
      ];

      validTypes.forEach(type => {
        const result = validateVisitType(type);
        expect(result).toBeUndefined();
      });
    });

    test('rejects deprecated and legacy visit types', () => {
      const deprecatedTypes = [
        'DISCHARGE',
        'RESPITE',
        'EMERGENCY',
        'MAKEUP',
        'ONGOING_SUPPORT',
        'REGULAR',
        'INITIAL',
        'SUPERVISION',
        'ASSESSMENT',
      ];
      deprecatedTypes.forEach(type => {
        const result = validateVisitType(type);
        expect(result).toBeDefined();
        expect(result?.message).toContain('Invalid visit type');
      });
    });

    test('is case-insensitive', () => {
      expect(validateVisitType('home_care')).toBeUndefined();
      expect(validateVisitType('HOME_CARE')).toBeUndefined();
      expect(validateVisitType('Home_Care')).toBeUndefined();
    });

    test('rejects invalid visit types', () => {
      const result = validateVisitType('INVALID');
      expect(result).toBeDefined();
      expect(result?.message).toContain('Invalid visit type');
    });

    test('requires a visit type', () => {
      expect(validateVisitType(null)).toBeDefined();
      expect(validateVisitType(undefined)).toBeDefined();
      expect(validateVisitType('')).toBeDefined();
    });

    test('requires string type', () => {
      const result = validateVisitType(123);
      expect(result).toBeDefined();
      expect(result?.message).toContain('must be a string');
    });

    test('error message includes valid types', () => {
      const result = validateVisitType('FAKE');
      expect(result?.message).toContain('HOME_CARE');
      expect(result?.message).toContain('MED_CHECK');
    });
  });

  describe('validateCaregiverEligibility', () => {
    test('allows types with no required certifications', () => {
      const result = validateCaregiverEligibility([], 'HOME_CARE');
      expect(result).toBeUndefined();
    });

    test('allows caregiver with all required certifications', () => {
      const result = validateCaregiverEligibility(['RN', 'LPN'], 'MED_CHECK');
      expect(result).toBeUndefined();
    });

    test('rejects caregiver missing required RN certification', () => {
      const result = validateCaregiverEligibility(['LPN'], 'NURSING');
      expect(result).toBeDefined();
      expect(result?.message).toContain('Requires: RN');
    });

    test('rejects caregiver with no certifications for nurse type', () => {
      const result = validateCaregiverEligibility([], 'MED_CHECK');
      expect(result).toBeDefined();
      expect(result?.message).toContain('no certifications');
    });

    test('allows caregiver with extra certifications', () => {
      const result = validateCaregiverEligibility(['RN', 'LPN', 'CPR', 'BLS'], 'MED_CHECK');
      expect(result).toBeUndefined();
    });

    test('handles undefined certifications', () => {
      const result = validateCaregiverEligibility(undefined, 'HOME_CARE');
      expect(result).toBeUndefined(); // HOME_CARE has no required certs
    });

    test('rejects undefined certs for nurse type', () => {
      const result = validateCaregiverEligibility(undefined, 'MED_CHECK');
      expect(result).toBeDefined();
    });
  });

  describe('validateVisitDuration', () => {
    test('rejects zero or negative duration', () => {
      expect(validateVisitDuration(0, 'HOME_CARE')).toBeDefined();
      expect(validateVisitDuration(-30, 'HOME_CARE')).toBeDefined();
    });

    test('rejects duration less than 15 minutes', () => {
      const result = validateVisitDuration(10, 'HOME_CARE');
      expect(result).toBeDefined();
      expect(result?.message).toContain('at least 15 minutes');
    });

    test('rejects duration greater than 1440 minutes (24 hours)', () => {
      const result = validateVisitDuration(1441, 'HOME_CARE');
      expect(result).toBeDefined();
      expect(result?.message).toContain('exceed 24 hours');
    });

    test('accepts reasonable durations', () => {
      expect(validateVisitDuration(30, 'HOME_CARE')).toBeUndefined();
      expect(validateVisitDuration(60, 'HOME_CARE')).toBeUndefined();
      expect(validateVisitDuration(120, 'HOME_CARE')).toBeUndefined();
    });

    test('accepts long durations for concierge visits', () => {
      expect(validateVisitDuration(480, 'CONCIERGE')).toBeUndefined(); // 8 hours
      expect(validateVisitDuration(720, 'CONCIERGE')).toBeUndefined(); // 12 hours
    });

    test('handles undefined duration', () => {
      const result = validateVisitDuration(undefined, 'HOME_CARE');
      expect(result).toBeDefined();
    });
  });

  describe('validateVisitTypeChangeAfterAssignment', () => {
    test('allows change when caregiver not assigned', () => {
      const result = validateVisitTypeChangeAfterAssignment(undefined);
      expect(result).toBeUndefined();
    });

    test('allows change when no assigned caregiver ID', () => {
      const result = validateVisitTypeChangeAfterAssignment('');
      expect(result).toBeUndefined();
    });

    test('rejects change when caregiver assigned', () => {
      const result = validateVisitTypeChangeAfterAssignment('caregiver-123');
      expect(result).toBeDefined();
      expect(result?.message).toContain('Cannot change visit type');
    });
  });

  describe('validateVisitCreation', () => {
    test('validates complete valid payload', () => {
      const errors = validateVisitCreation({
        visitType: 'HOME_CARE',
        duration: 60,
        caregiverCertifications: [],
      });
      expect(errors).toHaveLength(0);
    });

    test('validates missing visit type', () => {
      const errors = validateVisitCreation({
        duration: 60,
      });
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].message).toContain('required');
    });

    test('stops validation early if visit type invalid', () => {
      const errors = validateVisitCreation({
        visitType: 'INVALID',
        duration: 5, // Also invalid
      });
      // Should only report visit type error
      expect(errors).toHaveLength(1);
    });

    test('validates multiple errors', () => {
      const errors = validateVisitCreation({
        visitType: 'MED_CHECK',
        duration: 5, // Too short
        caregiverCertifications: ['CNA'], // Missing RN/LPN
      });
      expect(errors.length).toBeGreaterThan(1);
    });

    test('validates caregiver eligibility when certs provided', () => {
      const errors = validateVisitCreation({
        visitType: 'NURSING',
        duration: 60,
        caregiverCertifications: [], // No RN
      });
      expect(errors.some(e => e.field === 'caregiver')).toBe(true);
    });
  });

  describe('getEligibleVisitTypesForCaregiver', () => {
    test('returns non-nurse types when caregiver has no certifications', () => {
      const eligible = getEligibleVisitTypesForCaregiver([]);
      expect(eligible).toContain('HOME_CARE');
      expect(eligible).toContain('CONCIERGE');
      expect(eligible).not.toContain('MED_CHECK');
      expect(eligible).not.toContain('NURSING');
    });

    // Contract: MED_CHECK and CARE_MANAGEMENT require BOTH RN and LPN (see visitTypeConfig);
    // RN alone unlocks only NURSING among the nurse-gated types.
    test('returns RN-gated types when caregiver has RN only', () => {
      const eligible = getEligibleVisitTypesForCaregiver(['RN']);
      expect(eligible).toContain('NURSING');
      expect(eligible).toContain('HOME_CARE');
      expect(eligible).not.toContain('MED_CHECK');
      expect(eligible).not.toContain('CARE_MANAGEMENT');
    });

    test('returns appropriate types for RN + other certs', () => {
      const eligible = getEligibleVisitTypesForCaregiver(['RN', 'CPR', 'BLS']);
      expect(eligible).toContain('NURSING');
      expect(eligible).not.toContain('MED_CHECK');
    });

    test('returns nurse types when caregiver has RN and LPN', () => {
      const eligible = getEligibleVisitTypesForCaregiver(['RN', 'LPN']);
      expect(eligible).toContain('MED_CHECK');
      expect(eligible).toContain('CARE_MANAGEMENT');
    });

    test('returns appropriate count of types', () => {
      const noCerts = getEligibleVisitTypesForCaregiver([]);
      const withRN = getEligibleVisitTypesForCaregiver(['RN']);
      // With RN should have more options
      expect(withRN.length).toBeGreaterThan(noCerts.length);
    });

    test('handles undefined certifications', () => {
      const eligible = getEligibleVisitTypesForCaregiver(undefined);
      // Should return non-nurse types
      expect(eligible).toContain('HOME_CARE');
      expect(eligible).not.toContain('NURSING');
    });

    test('all returned types are valid', () => {
      const eligible = getEligibleVisitTypesForCaregiver(['RN']);
      const validTypes = [
        'HOME_CARE',
        'MED_CHECK',
        'NURSING',
        'CARE_MANAGEMENT',
        'CONCIERGE',
      ];
      eligible.forEach(type => {
        expect(validTypes).toContain(type);
      });
    });

    test('RN-only caregiver gets the 3 types whose requirements RN satisfies', () => {
      // MED_CHECK/CARE_MANAGEMENT need RN+LPN, so they are excluded for RN-only.
      // Remaining: 2 no-cert types (HOME_CARE, CONCIERGE) + NURSING (RN) = 3.
      const eligible = getEligibleVisitTypesForCaregiver(['RN']);
      const expectedWithRN = [
        'HOME_CARE',
        'NURSING',
        'CONCIERGE',
      ];
      expect([...eligible].sort((a, b) => a.localeCompare(b))).toEqual([...expectedWithRN].sort((a, b) => a.localeCompare(b)));
    });

    test('exactly 2 types available without certification', () => {
      const eligible = getEligibleVisitTypesForCaregiver([]);
      expect(eligible).toEqual(
        expect.arrayContaining([
          'HOME_CARE',
          'CONCIERGE',
        ])
      );
      expect(eligible.length).toBe(2);
    });
  });

  describe('warning logs for unusual durations', () => {
    let warnSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    test('warns when duration is much less than typical', () => {
      validateVisitDuration(20, 'CONCIERGE'); // Typical is 120
      expect(warnSpy).toHaveBeenCalled();
    });

    test('warns when duration is much more than typical', () => {
      validateVisitDuration(1200, 'HOME_CARE'); // Typical is 60
      expect(warnSpy).toHaveBeenCalled();
    });

    test('does not warn for reasonable durations', () => {
      warnSpy.mockClear();
      validateVisitDuration(60, 'HOME_CARE');
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});
