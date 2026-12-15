/**
 * Tests for ClientValidator
 */

import { vi, describe, it, expect, beforeEach } from 'vitest';
import { ClientValidator } from '../../validation/client-validator';
import { CreateClientInput, UpdateClientInput } from '../../types/client';

describe('ClientValidator', () => {
  let validator: ClientValidator;

  beforeEach(() => {
    validator = new ClientValidator();
  });

  describe('validateCreate', () => {
    it('should validate valid create input successfully', () => {
      const validInput: CreateClientInput = {
        organizationId: '123e4567-e89b-12d3-a456-426614174000',
        branchId: '123e4567-e89b-12d3-a456-426614174001',
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Anytown',
          state: 'ST',
          postalCode: '12345',
          country: 'US',
        },
      };

      const result = validator.validateCreate(validInput);

      expect(result.success).toBe(true);
    });

    it('should validate valid create input successfully even without branchId (optional in validator)', () => {
      const inputWithoutBranch: CreateClientInput = {
        organizationId: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'Jane',
        lastName: 'Doe',
        dateOfBirth: new Date('1985-05-15'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'US',
        },
      };

      const result = validator.validateCreate(inputWithoutBranch);
      expect(result.success).toBe(true);
    });

    it('should validate demo / sequential UUIDs (like 00000000-0000-0000-0000-000000000001) successfully', () => {
      const demoInput: CreateClientInput = {
        organizationId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'Demo',
        lastName: 'Client',
        dateOfBirth: new Date('1990-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'US',
        },
      };

      const result = validator.validateCreate(demoInput);
      expect(result.success).toBe(true);
    });

    it('should return a field error when primaryAddress is missing on create', () => {
      const inputWithoutAddress = {
        organizationId: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'Jane',
        lastName: 'Doe',
        dateOfBirth: new Date('1985-05-15'),
      } as CreateClientInput;

      const result = validator.validateCreate(inputWithoutAddress);
      expect(result.success).toBe(false);
      expect(result.errors?.length).toBeGreaterThan(0);
    });

    it('should return errors for invalid create input', () => {
      const invalidInput: CreateClientInput = {
        organizationId: 'invalid-uuid',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: '', // Empty first name
        lastName: 'Doe',
        dateOfBirth: new Date('2050-01-01'), // Future date
        primaryAddress: {
          type: 'INVALID_ADDRESS_TYPE', // Invalid type
          line1: '123 Main St',
          city: 'Anytown',
          state: 'ST',
          postalCode: '12345',
          country: 'US',
        } as any,
      };

      const result = validator.validateCreate(invalidInput);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'organizationId', message: expect.stringContaining('UUID') })
      );
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'firstName', message: expect.stringContaining('required') })
      );
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'dateOfBirth', message: expect.stringContaining('date') })
      );
    });

    it('should validate email format', () => {
      const inputWithInvalidEmail: CreateClientInput = {
        organizationId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Anytown',
          state: 'ST',
          postalCode: '12345',
          country: 'US',
        },
        email: 'invalid-email',
      };

      const result = validator.validateCreate(inputWithInvalidEmail);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'email', message: expect.stringContaining('email') })
      );
    });

    it('should validate state format', () => {
      const inputWithInvalidState: CreateClientInput = {
        organizationId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Anytown',
          state: 'INVALID_STATE_CODE', // Should be 2-letter code
          postalCode: '12345',
          country: 'US',
        },
      };

      const result = validator.validateCreate(inputWithInvalidState);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'primaryAddress.state', message: expect.stringContaining('2-letter') })
      );
    });

    it('should validate postal code format', () => {
      const inputWithInvalidPostalCode: CreateClientInput = {
        organizationId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Anytown',
          state: 'ST',
          postalCode: 'INVALID', // Not in the format \d{5} or \d{5}-\d{4}
          country: 'US',
        },
      };

      const result = validator.validateCreate(inputWithInvalidPostalCode);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      // Validator maps address errors to an actionable message that still names the field
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          path: 'primaryAddress.postalCode',
          message: expect.stringContaining('Invalid postal code'),
        })
      );
    });

    it('should validate phone number format', () => {
      const inputWithInvalidPhone: CreateClientInput = {
        organizationId: '00000000-0000-0000-0000-000000000001',
        branchId: '00000000-0000-0000-0000-000000000002',
        firstName: 'John',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Anytown',
          state: 'ST',
          postalCode: '12345',
          country: 'US',
        },
        primaryPhone: {
          number: 'invalid-phone-number',
          type: 'MOBILE',
          canReceiveSMS: true,
        },
      };

      const result = validator.validateCreate(inputWithInvalidPhone);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'primaryPhone.number', message: 'Invalid phone number' })
      );
    });
  });

  describe('validateUpdate', () => {
    it('should validate valid update input successfully', () => {
      const validInput: UpdateClientInput = {
        firstName: 'Jane',
        email: 'jane.doe@example.com',
      };

      const result = validator.validateUpdate(validInput);

      expect(result.success).toBe(true);
    });

    it('should allow partial updates without required fields', () => {
      const validInput: UpdateClientInput = {
        email: 'jane.doe@example.com',
      };

      const result = validator.validateUpdate(validInput);

      expect(result.success).toBe(true);
    });

    it('should return errors for invalid update input', () => {
      const invalidInput: UpdateClientInput = {
        firstName: 'x'.repeat(200), // Too long
        email: 'invalid-email',
        dateOfBirth: new Date('2050-01-01'), // Future date
      };

      const result = validator.validateUpdate(invalidInput);

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'firstName', message: expect.stringContaining('100') })
      );
      expect(result.errors).toContainEqual(
        expect.objectContaining({ path: 'email', message: expect.stringContaining('email') })
      );
    });
  });

  describe('validateSSN', () => {
    it('should return true for valid SSN format', () => {
      expect(validator.validateSSN('123-45-6789')).toBe(true);
      expect(validator.validateSSN('123456789')).toBe(true);
    });

    it('should return false for invalid SSN format', () => {
      expect(validator.validateSSN('invalid-ssn')).toBe(false);
      expect(validator.validateSSN('12-345-6789')).toBe(false);
      expect(validator.validateSSN('12-345-6789')).toBe(false);
    });
  });

  describe('validateEmail', () => {
    it('should return true for valid email format', () => {
      expect(validator.validateEmail('test@example.com')).toBe(true);
      expect(validator.validateEmail('user.name@domain.co.uk')).toBe(true);
    });

    it('should return false for invalid email format', () => {
      expect(validator.validateEmail('invalid-email')).toBe(false);
      expect(validator.validateEmail('@example.com')).toBe(false);
      expect(validator.validateEmail('test@')).toBe(false);
    });
  });

  describe('validateMinimumAge', () => {
    it('should return true when age is at or above minimum', () => {
      const dateOfBirth = new Date();
      dateOfBirth.setFullYear(dateOfBirth.getFullYear() - 25); // 25 years old
      
      expect(validator.validateMinimumAge(dateOfBirth, 18)).toBe(true);
    });

    it('should return false when age is below minimum', () => {
      const dateOfBirth = new Date();
      dateOfBirth.setFullYear(dateOfBirth.getFullYear() - 10); // 10 years old
      
      expect(validator.validateMinimumAge(dateOfBirth, 18)).toBe(false);
    });

    it('should work with default minimum age (18)', () => {
      const dateOfBirth = new Date();
      dateOfBirth.setFullYear(dateOfBirth.getFullYear() - 20); // 20 years old
      
      expect(validator.validateMinimumAge(dateOfBirth)).toBe(true);
    });
  });

  describe('calculateAge', () => {
    it('should calculate age correctly', () => {
      const dateOfBirth = new Date();
      dateOfBirth.setFullYear(dateOfBirth.getFullYear() - 25); // 25 years old
      
      const age = validator.calculateAge(dateOfBirth);
      expect(age).toBe(25);
    });

    it('should handle different months correctly', () => {
      const today = new Date('2024-03-15');
      const dateOfBirth = new Date('2000-05-15'); // Born in May 2000
      
      // Since today is March 2024, the person hasn't had their birthday yet in 2024
      // So they should be 23 years old (2024 - 2000 - 1 = 23)
      vi.useFakeTimers();
      vi.setSystemTime(today);
      
      const age = validator.calculateAge(dateOfBirth);
      expect(age).toBe(23);
      
      vi.useRealTimers();
    });

    it('should handle birthday edge case', () => {
      const today = new Date('2024-05-15');
      const dateOfBirth = new Date('2000-05-15'); // Same day and month as birth date
      
      // Since the person has their birthday today, they should be 24 years old (2024 - 2000 = 24)
      vi.useFakeTimers();
      vi.setSystemTime(today);
      
      const age = validator.calculateAge(dateOfBirth);
      expect(age).toBe(24);
      
      vi.useRealTimers();
    });
  });

  describe('carePlanSummary free-text visitFrequency and visitDuration', () => {
    it('should accept arbitrary free-text strings in validateCreate and validateUpdate', () => {
      const createInput: CreateClientInput = {
        organizationId: '123e4567-e89b-12d3-a456-426614174000',
        branchId: '123e4567-e89b-12d3-a456-426614174001',
        firstName: 'Jane',
        lastName: 'Doe',
        dateOfBirth: new Date('1980-01-01'),
        primaryAddress: {
          type: 'HOME',
          line1: '123 Main St',
          city: 'Austin',
          state: 'TX',
          postalCode: '78701',
          country: 'US',
        },
        carePlanSummary: {
          visitFrequency: '3x per week',
          visitDuration: '45-60 min',
        },
      };

      const createResult = validator.validateCreate(createInput);
      expect(createResult.success).toBe(true);

      const updateInput: UpdateClientInput = {
        carePlanSummary: {
          visitFrequency: 'Twice daily Mon-Fri',
          visitDuration: '1.5 hours',
        },
      };
      const updateResult = validator.validateUpdate(updateInput);
      expect(updateResult.success).toBe(true);
    });
  });

  describe('1.6.0 Care Assessment validation (codeStatus, medicalDiagnoses, allergies/NKDA)', () => {
    const baseCreateInput: CreateClientInput = {
      organizationId: '123e4567-e89b-12d3-a456-426614174000',
      branchId: '123e4567-e89b-12d3-a456-426614174001',
      firstName: 'Jane',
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
    };

    it('should accept valid codeStatus and codeStatusNotes on create and update', () => {
      const createRes = validator.validateCreate({
        ...baseCreateInput,
        assessmentData: {
          codeStatus: 'dnr_dni',
          codeStatusNotes: 'Signed Texas OOH-DNR on file in kitchen',
        },
      });
      expect(createRes.success).toBe(true);

      const updateRes = validator.validateUpdate({
        assessmentData: {
          codeStatus: 'comfort_care',
          codeStatusNotes: 'Hospice comfort measures only',
        },
      });
      expect(updateRes.success).toBe(true);
    });

    it('should reject invalid codeStatus value or overly long codeStatusNotes', () => {
      const invalidCode = validator.validateUpdate({
        assessmentData: {
          codeStatus: 'invalid_status' as never,
        },
      });
      expect(invalidCode.success).toBe(false);

      const longNotes = validator.validateUpdate({
        assessmentData: {
          codeStatus: 'dnr',
          codeStatusNotes: 'x'.repeat(1001),
        },
      });
      expect(longNotes.success).toBe(false);
    });

    it('should accept valid medicalDiagnoses array on create and update', () => {
      const res = validator.validateCreate({
        ...baseCreateInput,
        assessmentData: {
          medicalDiagnoses: [
            { code: 'I10', description: 'Essential (primary) hypertension', isPrimary: true },
            { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications', isPrimary: false, notes: 'Diet controlled' },
          ],
        },
      });
      expect(res.success).toBe(true);
    });

    it('should reject medicalDiagnosis with empty description or oversized ICD-10 code', () => {
      const emptyDesc = validator.validateUpdate({
        assessmentData: {
          medicalDiagnoses: [{ code: 'I10', description: '   ' }],
        },
      });
      expect(emptyDesc.success).toBe(false);

      const longCode = validator.validateUpdate({
        assessmentData: {
          medicalDiagnoses: [{ code: 'X'.repeat(21), description: 'Hypertension' }],
        },
      });
      expect(longCode.success).toBe(false);
    });

    it('should accept structured allergies or NKDA independently', () => {
      const withAllergies = validator.validateCreate({
        ...baseCreateInput,
        allergies: [
          {
            id: 'alg-1',
            allergen: 'Penicillin',
            type: 'MEDICATION',
            reaction: 'Anaphylaxis',
            severity: 'LIFE_THREATENING',
          },
        ],
        noKnownAllergies: false,
      });
      expect(withAllergies.success).toBe(true);

      const withNkda = validator.validateCreate({
        ...baseCreateInput,
        allergies: [],
        noKnownAllergies: true,
      });
      expect(withNkda.success).toBe(true);
    });

    it('should reject setting NKDA=true when active allergies are present', () => {
      const createConflict = validator.validateCreate({
        ...baseCreateInput,
        noKnownAllergies: true,
        allergies: [
          {
            id: 'alg-1',
            allergen: 'Latex',
            type: 'ENVIRONMENTAL',
            reaction: 'Rash',
            severity: 'MODERATE',
          },
        ],
      });
      expect(createConflict.success).toBe(false);
      expect(createConflict.errors).toContainEqual(
        expect.objectContaining({
          path: 'noKnownAllergies',
          message: expect.stringContaining('NKDA'),
        })
      );

      const updateConflict = validator.validateUpdate({
        noKnownAllergies: true,
        allergies: [
          {
            id: 'alg-2',
            allergen: 'Peanuts',
            type: 'FOOD',
            reaction: 'Hives',
            severity: 'SEVERE',
          },
        ],
      });
      expect(updateConflict.success).toBe(false);
    });
  });
});