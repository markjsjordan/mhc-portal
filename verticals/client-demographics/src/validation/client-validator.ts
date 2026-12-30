/**
 * Client validation logic
 */

import { z } from 'zod';
import {
  CreateClientInput,
  CreateEmergencyContactInput,
  UpdateClientInput,
} from '../types/client.js';

const uuidRegex = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const uuidSchema = z.string().regex(uuidRegex, 'Invalid UUID');

const EMERGENCY_CONTACTS_REQUIRED_MESSAGE =
  'At least one emergency contact (name, relationship, and phone) is required';

const hasValidPhoneDigitCount = (val: string): boolean => {
  const digitCount = val.replace(/\D/g, '').length;
  return digitCount >= 10 && digitCount <= 15;
};

const phoneSchema = z.object({
  number: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .regex(/^\+?[\d\s\-()]+$/, 'Invalid phone number')
    .refine(hasValidPhoneDigitCount, 'Phone number must contain 10 to 15 digits'),
  type: z.enum(['MOBILE', 'HOME', 'WORK']),
  canReceiveSMS: z.boolean(),
});

const emergencyContactPhoneSchema = z.object(
  {
    number: z
      .string({ error: 'Emergency contact phone number is required' })
      .trim()
      .min(1, 'Emergency contact phone number is required')
      .regex(/^\+?[\d\s\-()]+$/, 'Invalid phone number')
      .refine(hasValidPhoneDigitCount, 'Phone number must contain 10 to 15 digits'),
    type: z.enum(['MOBILE', 'HOME', 'WORK']).default('MOBILE'),
    canReceiveSMS: z.boolean().default(false),
  },
  { error: 'Emergency contact phone is required' }
);

const emergencyContactEmailSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || z.string().email().safeParse(val).success,
    'Invalid emergency contact email'
  )
  .optional();

const addressSchema = z.object({
  type: z.enum(['HOME', 'BILLING', 'TEMPORARY']),
  line1: z.string().min(1, 'Address line 1 required'),
  line2: z.string().optional(),
  city: z.string().min(1, 'City required'),
  state: z.string().length(2, 'State must be 2-letter code'),
  postalCode: z.string().regex(/^\d{5}(-\d{4})?$/, 'Invalid postal code'),
  county: z.string().optional(),
  country: z.string().default('US'),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  validFrom: z.coerce.date().optional(),
  validTo: z.coerce.date().optional(),
});

const emergencyContactSchema = z.object(
  {
    id: z.string().trim().min(1).optional(),
    name: z
      .string({ error: 'Emergency contact name is required' })
      .trim()
      .min(1, 'Emergency contact name is required')
      .max(200),
    relationship: z
      .string({ error: 'Emergency contact relationship is required' })
      .trim()
      .min(1, 'Emergency contact relationship is required')
      .max(100),
    phone: emergencyContactPhoneSchema,
    alternatePhone: emergencyContactPhoneSchema.optional(),
    email: emergencyContactEmailSchema,
    isPrimary: z.boolean().default(false),
    canMakeHealthcareDecisions: z.boolean().default(false),
    notes: z.string().max(1000).optional(),
  },
  { error: 'Emergency contact entry must include name, relationship, and phone' }
);

const requiredEmergencyContactsSchema = z
  .array(emergencyContactSchema, { error: EMERGENCY_CONTACTS_REQUIRED_MESSAGE })
  .min(1, EMERGENCY_CONTACTS_REQUIRED_MESSAGE);

const consentsSchema = z.object({
  careAgreement: z.boolean(),
  hipaa: z.boolean(),
  financialResponsibility: z.boolean(),
  evv: z.boolean().optional(),
  signature: z.string(),
  signedDate: z.string(),
});

const primaryPhysicianSchema = z.object({
  name: z.string(),
  phone: z.union([
    phoneSchema,
    z.object({
      number: z.string(),
      type: z.enum(['MOBILE', 'HOME', 'WORK', 'OTHER']).optional(),
      isPrimary: z.boolean().optional(),
    }),
  ]).optional(),
  npi: z.string().optional(),
  specialty: z.string().optional(),
  clinicName: z.string().optional(),
  email: z.string().optional(),
});

const insuranceSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['MEDICAID', 'MEDICARE', 'PRIVATE', 'VA', 'LONG_TERM_CARE', 'SELF_PAY', 'OTHER']),
  payerName: z.string().optional(),
  policyNumber: z.string().optional(),
  groupNumber: z.string().optional(),
  isPrimary: z.boolean().optional(),
});

const authorizationInfoSchema = z.object({
  number: z.string().optional(),
  approvedHours: z.number().nonnegative().optional(),
  validFrom: z.string().optional(),
  validTo: z.string().optional(),
});

const adlLevelSchema = z.enum(['independent', 'assistance', 'dependent']);

export const codeStatusSchema = z.enum([
  'full_code',
  'dnr',
  'dni',
  'dnr_dni',
  'comfort_care',
  'unknown',
]);

export const medicalDiagnosisSchema = z.object({
  code: z.string().trim().max(20, 'ICD-10 code must be 20 characters or fewer').optional(),
  description: z.string().trim().min(1, 'Diagnosis description is required').max(300),
  isPrimary: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const allergySchema = z.object({
  id: z.string().min(1).optional(),
  allergen: z.string().trim().min(1, 'Allergen name required').max(200),
  type: z.enum(['MEDICATION', 'FOOD', 'ENVIRONMENTAL', 'OTHER']).default('OTHER'),
  reaction: z.string().trim().max(500).default(''),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING']).default('MODERATE'),
  notes: z.string().max(1000).optional(),
});

export const clientImportantNoteSchema = z.object({
  content: z
    .string({ error: 'Note content is required' })
    .trim()
    .min(1, 'Note content is required')
    .max(5000, 'Note must be 5000 characters or fewer'),
});

const time24HourRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const preferredScheduleDaySchema = z.enum([
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
]);

export const preferredScheduleWindowSchema = z
  .object({
    dayOfWeek: preferredScheduleDaySchema,
    startTime: z
      .string({ error: 'Start time is required' })
      .regex(time24HourRegex, 'Start time must be in HH:MM (24-hour) format'),
    endTime: z
      .string({ error: 'End time is required' })
      .regex(time24HourRegex, 'End time must be in HH:MM (24-hour) format'),
  })
  .refine((w) => w.startTime < w.endTime, {
    message: 'End time must be after start time',
    path: ['endTime'],
  });

export const clientPreferredScheduleSchema = z.object({
  windows: z
    .array(preferredScheduleWindowSchema)
    .max(21, 'At most 21 preferred time windows are allowed'),
  notes: z
    .string()
    .trim()
    .max(500, 'Preferred schedule notes must be 500 characters or fewer')
    .optional(),
});

export const assessmentDataSchema = z
  .object({
    adls: z
      .object({
        bathing: adlLevelSchema.optional(),
        dressing: adlLevelSchema.optional(),
        toileting: adlLevelSchema.optional(),
        transferring: adlLevelSchema.optional(),
        feeding: adlLevelSchema.optional(),
      })
      .optional(),
    iadls: z
      .object({
        housekeeping: adlLevelSchema.optional(),
        laundry: adlLevelSchema.optional(),
        mealPrep: adlLevelSchema.optional(),
        medication: adlLevelSchema.optional(),
        transportation: adlLevelSchema.optional(),
      })
      .optional(),
    mobility: z.enum(['ambulatory', 'walker', 'wheelchair', 'bedbound']).optional(),
    cognitive: z.enum(['normal', 'mild', 'moderate', 'severe']).optional(),
    conditions: z.array(z.string()).optional(),
    medicalDiagnoses: z.array(medicalDiagnosisSchema).optional(),
    medications: z
      .array(
        z.object({
          name: z.string(),
          dosage: z.string(),
          frequency: z.string(),
        })
      )
      .optional(),
    allergies: z.array(z.string()).optional(),
    noKnownAllergies: z.boolean().optional(),
    dietaryNeeds: z.string().optional(),
    codeStatus: codeStatusSchema.optional(),
    codeStatusNotes: z
      .string()
      .max(1000, 'Code status notes must be 1000 characters or fewer')
      .optional(),
  })
  .passthrough();

const carePlanSummarySchema = z.object({
  serviceTypes: z.array(z.string()).optional(),
  visitFrequency: z.string().optional(),
  visitDuration: z.union([z.string(), z.number().nonnegative()]).optional(),
  preferredTimes: z.array(z.string()).optional(),
  tasks: z.array(z.string()).optional(),
  goals: z.string().optional(),
});

const visitScheduleSchema = z.object({
  scheduleStartDate: z.string().optional(),
  visitSchedule: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        time: z.string(),
        duration: z.number().nonnegative(),
      })
    )
    .optional(),
});

const createClientSchema = z.object({
  organizationId: uuidSchema,
  branchId: uuidSchema.optional(),
  firstName: z.string().min(1, 'First name required').max(100),
  middleName: z.string().max(100).optional(),
  lastName: z.string().min(1, 'Last name required').max(100),
  preferredName: z.string().max(100).optional(),
  dateOfBirth: z.coerce.date().refine(
    (date) => {
      const age = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24 * 365);
      return age >= 0 && age <= 150;
    },
    { message: 'Invalid date of birth' }
  ),
  gender: z.enum(['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  primaryPhone: phoneSchema.optional(),
  email: z.string().email().optional(),
  primaryAddress: addressSchema,
  emergencyContacts: requiredEmergencyContactsSchema,
  allergies: z.array(allergySchema).optional(),
  noKnownAllergies: z.boolean().optional(),
  referralSource: z.string().max(200).optional(),
  intakeDate: z.coerce.date().optional(),
  status: z
    .enum([
      'INQUIRY',
      'PENDING_INTAKE',
      'ACTIVE',
      'INACTIVE',
      'ON_HOLD',
      'DISCHARGED',
      'DECEASED',
    ])
    .optional(),
  primaryPhysician: primaryPhysicianSchema.optional(),
  insurance: z.array(insuranceSchema).optional(),
  consents: consentsSchema.optional(),
  authorizationInfo: authorizationInfoSchema.optional(),
  assessmentData: assessmentDataSchema.optional(),
  carePlanSummary: carePlanSummarySchema.optional(),
  visitSchedule: visitScheduleSchema.optional(),
}).refine(
  (data) => !(data.noKnownAllergies === true && data.allergies && data.allergies.length > 0),
  {
    message: 'Cannot mark No Known Allergies (NKDA) while active allergies are listed',
    path: ['noKnownAllergies'],
  }
);

const fullUpdateClientSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name required').max(100),
    middleName: z.string().max(100).optional(),
    lastName: z.string().trim().min(1, 'Last name required').max(100),
    preferredName: z.string().max(100).optional(),
    dateOfBirth: z.coerce.date().refine(
      (date) => {
        const age = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24 * 365);
        return age >= 0 && age <= 150;
      },
      { message: 'Invalid date of birth' }
    ),
    gender: z.enum(['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
    primaryPhone: phoneSchema.optional(),
    alternatePhone: phoneSchema.optional(),
    email: z.string().email().optional(),
    primaryAddress: addressSchema,
    emergencyContacts: requiredEmergencyContactsSchema,
    allergies: z.array(allergySchema).optional(),
    noKnownAllergies: z.boolean().optional(),
    status: z
      .enum([
        'INQUIRY',
        'PENDING_INTAKE',
        'ACTIVE',
        'INACTIVE',
        'ON_HOLD',
        'DISCHARGED',
        'DECEASED',
      ])
      .optional(),
    primaryPhysician: primaryPhysicianSchema.optional(),
    insurance: z.array(insuranceSchema).optional(),
    consents: consentsSchema.optional(),
    authorizationInfo: authorizationInfoSchema.optional(),
    assessmentData: assessmentDataSchema.optional(),
    carePlanSummary: carePlanSummarySchema.optional(),
    visitSchedule: visitScheduleSchema.optional(),
    dischargeDate: z.coerce.date().optional(),
    dischargeReason: z.string().max(500).optional(),
    notes: z.string().optional(),
  })
  .refine(
    (data) => !(data.noKnownAllergies === true && data.allergies && data.allergies.length > 0),
    {
      message: 'Cannot mark No Known Allergies (NKDA) while active allergies are listed',
      path: ['noKnownAllergies'],
    }
  );

const updateClientSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    middleName: z.string().max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    preferredName: z.string().max(100).optional(),
    dateOfBirth: z.coerce.date().optional(),
    gender: z.enum(['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
    primaryPhone: phoneSchema.optional(),
    alternatePhone: phoneSchema.optional(),
    email: z.string().email().optional(),
    primaryAddress: addressSchema.optional(),
    emergencyContacts: z
      .array(emergencyContactSchema, { error: EMERGENCY_CONTACTS_REQUIRED_MESSAGE })
      .min(1, EMERGENCY_CONTACTS_REQUIRED_MESSAGE)
      .optional(),
    allergies: z.array(allergySchema).optional(),
    noKnownAllergies: z.boolean().optional(),
    status: z
      .enum([
        'INQUIRY',
        'PENDING_INTAKE',
        'ACTIVE',
        'INACTIVE',
        'ON_HOLD',
        'DISCHARGED',
        'DECEASED',
      ])
      .optional(),
    primaryPhysician: primaryPhysicianSchema.optional(),
    insurance: z.array(insuranceSchema).optional(),
    consents: consentsSchema.optional(),
    authorizationInfo: authorizationInfoSchema.optional(),
    assessmentData: assessmentDataSchema.optional(),
    carePlanSummary: carePlanSummarySchema.optional(),
    visitSchedule: visitScheduleSchema.optional(),
    dischargeDate: z.coerce.date().optional(),
    dischargeReason: z.string().max(500).optional(),
    notes: z.string().optional(),
  })
  .partial()
  .refine(
    (data) => !(data.noKnownAllergies === true && data.allergies && data.allergies.length > 0),
    {
      message: 'Cannot mark No Known Allergies (NKDA) while active allergies are listed',
      path: ['noKnownAllergies'],
    }
  );

function mapClientZodErrors(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((e) => {
    const fieldPath = e.path.join('.');

    if (fieldPath === 'branchId') {
      return {
        path: fieldPath,
        message: 'Branch ID must be a valid UUID. Organization must have at least one existing client or branch.',
      };
    }

    if (fieldPath === 'organizationId') {
      return {
        path: fieldPath,
        message: 'Organization ID is required and must be a valid UUID.',
      };
    }

    if (fieldPath === 'firstName' || fieldPath === 'lastName') {
      return {
        path: fieldPath,
        message: `${fieldPath.charAt(0).toUpperCase() + fieldPath.slice(1)} is required (max 100 characters).`,
      };
    }

    if (fieldPath.includes('primaryAddress')) {
      return {
        path: fieldPath,
        message: `Address field is invalid: ${e.message}. Ensure all required address fields (line1, city, state, postalCode) are populated correctly.`,
      };
    }

    if (fieldPath === 'emergencyContacts' || fieldPath.startsWith('emergencyContacts.')) {
      return {
        path: fieldPath,
        message: e.message,
      };
    }

    return {
      path: fieldPath,
      message: e.message,
    };
  });
}

export class ClientValidator {
  validateCreate(input: CreateClientInput): ValidationResult {
    try {
      createClientSchema.parse(input);
      return { success: true };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return {
          success: false,
          errors: mapClientZodErrors(error),
        };
      }
      return {
        success: false,
        errors: [{ path: 'unknown', message: 'Validation failed unexpectedly. Please contact support.' }],
      };
    }
  }

  validateFullUpdate(input: UpdateClientInput): ValidationResult {
    try {
      fullUpdateClientSchema.parse(input);
      return { success: true };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return {
          success: false,
          errors: mapClientZodErrors(error),
        };
      }
      return {
        success: false,
        errors: [{ path: 'unknown', message: 'Validation failed unexpectedly. Please contact support.' }],
      };
    }
  }

  validateUpdate(input: UpdateClientInput): ValidationResult {
    try {
      updateClientSchema.parse(input);
      return { success: true };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return {
          success: false,
          errors: error.issues.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        };
      }
      return {
        success: false,
        errors: [{ path: 'unknown', message: 'Validation failed' }],
      };
    }
  }

  validateEmergencyContact(
    input: CreateEmergencyContactInput | Record<string, unknown>
  ): ValidationResult {
    try {
      emergencyContactSchema.parse(input);
      return { success: true };
    } catch (error) {
      if (error instanceof z.ZodError) {
        return {
          success: false,
          errors: error.issues.map((e) => ({
            path: e.path.join('.'),
            message: e.message,
          })),
        };
      }
      return {
        success: false,
        errors: [{ path: 'unknown', message: 'Validation failed' }],
      };
    }
  }

  /**
   * Validate client important note input (create or update)
   */
  validateImportantNote(
    input: unknown
  ): {
    success: boolean;
    data?: { content: string };
    errors?: Array<{ path: string; message: string }>;
  } {
    const parsed = clientImportantNoteSchema.safeParse(input);
    if (parsed.success) {
      return { success: true, data: parsed.data };
    }
    return {
      success: false,
      errors: parsed.error.issues.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    };
  }

  /**
   * Validate client preferred schedule input (reference only — does NOT create visits)
   */
  validatePreferredSchedule(
    input: unknown
  ): {
    success: boolean;
    data?: z.infer<typeof clientPreferredScheduleSchema>;
    errors?: Array<{ path: string; message: string }>;
  } {
    const parsed = clientPreferredScheduleSchema.safeParse(input);
    if (parsed.success) {
      return { success: true, data: parsed.data };
    }
    return {
      success: false,
      errors: parsed.error.issues.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    };
  }

  /**
   * Validate SSN format
   */
  validateSSN(ssn: string): boolean {
    return /^\d{3}-?\d{2}-?\d{4}$/.test(ssn);
  }

  /**
   * Validate email using a ReDoS-safe pattern.
   * Uses atomic groups via possessive quantifiers simulation with length limits.
   */
  validateEmail(email: string): boolean {
    // Length check first to prevent ReDoS on long strings
    if (email.length > 254) return false;
    // Simple, safe email validation without nested quantifiers
    // Split and check parts to avoid backtracking
    const parts = email.split('@');
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    if (!local || !domain || local.length > 64 || domain.length > 253) return false;
    // Check domain has at least one dot
    if (!domain.includes('.')) return false;
    // Check no leading/trailing dots or spaces
    if (/^\s|\s$|^\.|\.$/.test(local) || /^\s|\s$|^\.|\.$/.test(domain)) return false;
    return true;
  }

  /**
   * Validate age requirement (18+ for most programs)
   */
  validateMinimumAge(dateOfBirth: Date, minimumAge: number = 18): boolean {
    const age = this.calculateAge(dateOfBirth);
    return age >= minimumAge;
  }

  /**
   * Calculate age from date of birth
   */
  calculateAge(dateOfBirth: Date): number {
    const today = new Date();
    let age = today.getFullYear() - dateOfBirth.getFullYear();
    const monthDiff = today.getMonth() - dateOfBirth.getMonth();

    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < dateOfBirth.getDate())
    ) {
      age--;
    }

    return age;
  }
}

interface ValidationResult {
  success: boolean;
  errors?: Array<{ path: string; message: string }>;
}
