/**
 * Minimum-necessary data projections for role-based access control (HIPAA / E5 RBAC).
 *
 * Ensures API responses return only fields the caller's role is permitted to see
 * (e.g., caregiver phone/email and internal/billing notes are hidden from family members).
 */

import type { UserContext } from '../types/base';

export const VISIT_NOTE_VISIBILITIES = ['INTERNAL', 'FAMILY_VISIBLE'] as const;
export type VisitNoteVisibility = (typeof VISIT_NOTE_VISIBILITIES)[number];

const ELEVATED_ROLES = new Set([
  'SUPER_ADMIN',
  'ORG_ADMIN',
  'BRANCH_ADMIN',
  'ADMIN',
  'COORDINATOR',
]);

const FAMILY_OR_CLIENT_ROLES = new Set(['FAMILY', 'FAMILY_MEMBER', 'CLIENT']);

const CAREGIVER_PRIVATE_FIELDS = new Set([
  'phone',
  'phoneNumber',
  'phone_number',
  'primaryPhone',
  'primary_phone',
  'alternatePhone',
  'alternate_phone',
  'email',
  'address',
  'primaryAddress',
  'primary_address',
  'ssn',
  'socialSecurityNumber',
  'social_security_number',
  'payRate',
  'pay_rate',
  'hourlyRate',
  'hourly_rate',
  'payrollInfo',
  'payroll_info',
  'backgroundCheckDetails',
  'background_check_details',
]);

const VISIT_FAMILY_REDACTED_FIELDS = new Set([
  'caregiverPhone',
  'caregiver_phone',
  'caregiverEmail',
  'caregiver_email',
  'internalNotes',
  'internal_notes',
  'completionNotes',
  'completion_notes',
  'billingNotes',
  'billing_notes',
  'caregiverInstructions',
  'caregiver_instructions',
  'locationVerification',
  'location_verification',
  'verificationData',
  'verification_data',
  'signatureData',
  'signature_data',
  'billingInfo',
  'billing_info',
  'payrollInfo',
  'payroll_info',
  'hourlyRate',
  'hourly_rate',
  'payRate',
  'pay_rate',
  'riskFlags',
  'risk_flags',
  'actualStartTime',
  'actual_start_time',
  'actualEndTime',
  'actual_end_time',
  'actualDuration',
  'actual_duration',
  'clockInTime',
  'clock_in_time',
  'clockOutTime',
  'clock_out_time',
  'mileageMiles',
  'mileage_miles',
  'staffInitials',
  'staff_initials',
  'entryInstructions',
  'entry_instructions',
]);

const VISIT_CAREGIVER_REDACTED_FIELDS = new Set([
  'billingInfo',
  'billing_info',
  'payrollInfo',
  'payroll_info',
  'clientSsn',
  'client_ssn',
  'ssn',
]);

const CLIENT_CAREGIVER_REDACTED_FIELDS = new Set([
  'ssn',
  'socialSecurityNumber',
  'social_security_number',
  'billingInfo',
  'billing_info',
  'paymentMethod',
  'payment_method',
  'financialInfo',
  'financial_info',
  'insurance',
  'insuranceInfo',
  'insurance_info',
  'insuranceNumber',
  'insurance_number',
  'medicaidNumber',
  'medicaid_number',
  'medicareNumber',
  'medicare_number',
  'payerInfo',
  'payer_info',
]);

const CLIENT_FAMILY_REDACTED_FIELDS = new Set([
  'ssn',
  'socialSecurityNumber',
  'social_security_number',
  'internalNotes',
  'internal_notes',
  'importantNotes',
  'important_notes',
  'billingInfo',
  'billing_info',
]);

function hasElevatedRole(context: UserContext): boolean {
  return context.roles.some((role) => ELEVATED_ROLES.has(role));
}

export function isFamilyOrClientOnly(context: UserContext): boolean {
  if (hasElevatedRole(context)) {
    return false;
  }
  return context.roles.some((role) => FAMILY_OR_CLIENT_ROLES.has(role));
}

function isCaregiverOnly(context: UserContext): boolean {
  if (hasElevatedRole(context)) {
    return false;
  }
  return context.roles.includes('CAREGIVER');
}

function omitKeys<T extends Record<string, unknown>>(
  record: T,
  keysToOmit: Set<string>
): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!keysToOmit.has(key)) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

function sanitizeStatusHistory(raw: unknown): unknown {
  if (!Array.isArray(raw)) {
    return raw;
  }
  return raw.map((entry) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      return entry;
    }
    const record = entry as Record<string, unknown>;
    return {
      id: record['id'],
      fromStatus: record['fromStatus'] ?? record['from_status'] ?? null,
      toStatus: record['toStatus'] ?? record['to_status'],
      timestamp: record['timestamp'],
      automatic: record['automatic'] ?? false,
    };
  });
}

/**
 * Project a visit record according to the caller's role.
 * - ADMIN / ORG_ADMIN / COORDINATOR: full visit fields
 * - FAMILY / FAMILY_MEMBER / CLIENT: excludes caregiver phone/email, internal/completion/billing notes, instructions, verification/signature blobs, and raw statusHistory reasons/authors
 * - CAREGIVER: excludes billing/payroll/SSN fields
 */
export function projectVisitForRole<T extends Record<string, unknown>>(
  visit: T,
  context: UserContext
): Partial<T> {
  if (hasElevatedRole(context)) {
    return { ...visit };
  }

  if (isFamilyOrClientOnly(context)) {
    const projected = omitKeys(visit, VISIT_FAMILY_REDACTED_FIELDS) as Record<string, unknown>;
    if (
      projected['caregiver'] !== null &&
      typeof projected['caregiver'] === 'object' &&
      !Array.isArray(projected['caregiver'])
    ) {
      projected['caregiver'] = omitKeys(
        projected['caregiver'] as Record<string, unknown>,
        CAREGIVER_PRIVATE_FIELDS
      );
    }
    if (Array.isArray(projected['statusHistory'])) {
      projected['statusHistory'] = sanitizeStatusHistory(projected['statusHistory']);
    }
    if (Array.isArray(projected['status_history'])) {
      projected['status_history'] = sanitizeStatusHistory(projected['status_history']);
    }
    return projected as Partial<T>;
  }

  if (isCaregiverOnly(context)) {
    return omitKeys(visit, VISIT_CAREGIVER_REDACTED_FIELDS);
  }

  return { ...visit };
}

/**
 * Project a list of visit records according to the caller's role.
 */
export function projectVisitsForRole<T extends Record<string, unknown>>(
  visits: T[],
  context: UserContext
): Partial<T>[] {
  return visits.map((visit) => projectVisitForRole(visit, context));
}

/**
 * Project a visit note record according to the caller's role.
 * - Staff / Caregiver: preserves note fields with normalized visibility ('INTERNAL' | 'FAMILY_VISIBLE')
 * - FAMILY / FAMILY_MEMBER / CLIENT: returns null unless visibility === 'FAMILY_VISIBLE' and non-incident,
 *   and strips internal clinical/incident/author-identifying/lock/signature fields.
 */
export function projectVisitNoteForRole<T extends Record<string, unknown>>(
  note: T,
  context: UserContext
): Record<string, unknown> | null {
  if (!isFamilyOrClientOnly(context)) {
    const visibility: VisitNoteVisibility =
      note['visibility'] === 'FAMILY_VISIBLE' ? 'FAMILY_VISIBLE' : 'INTERNAL';
    return {
      ...note,
      visibility,
    };
  }

  const isIncident = note['isIncident'] === true || note['is_incident'] === true;
  const noteType = note['noteType'] ?? note['note_type'];
  if (note['visibility'] !== 'FAMILY_VISIBLE' || isIncident || noteType === 'INCIDENT') {
    return null;
  }

  const projected: Record<string, unknown> = {
    visibility: 'FAMILY_VISIBLE',
  };

  const id = note['id'];
  if (id !== undefined) {
    projected['id'] = id;
  }
  const visitId = note['visitId'] ?? note['visit_id'];
  if (visitId !== undefined) {
    projected['visitId'] = visitId;
  }
  if (noteType !== undefined) {
    projected['noteType'] = noteType;
  }
  const noteText = note['noteText'] ?? note['note_text'];
  if (noteText !== undefined) {
    projected['noteText'] = noteText;
  }
  const activitiesPerformed = note['activitiesPerformed'] ?? note['activities_performed'];
  if (activitiesPerformed !== undefined) {
    projected['activitiesPerformed'] = activitiesPerformed;
  }
  const clientMood = note['clientMood'] ?? note['client_mood'];
  if (clientMood !== undefined) {
    projected['clientMood'] = clientMood;
  }
  const createdAt = note['createdAt'] ?? note['created_at'];
  if (createdAt !== undefined) {
    projected['createdAt'] = createdAt;
  }
  const updatedAt = note['updatedAt'] ?? note['updated_at'];
  if (updatedAt !== undefined) {
    projected['updatedAt'] = updatedAt;
  }
  const authorName = note['authorName'] ?? note['author_name'];
  if (authorName !== undefined) {
    projected['authorName'] = authorName;
  }
  const authorRole = note['authorRole'] ?? note['author_role'];
  if (authorRole !== undefined) {
    projected['authorRole'] = authorRole;
  }

  return projected;
}

/**
 * Project a list of visit notes according to the caller's role,
 * filtering out internal or incident notes for family/client callers.
 */
export function projectVisitNotesForRole<T extends Record<string, unknown>>(
  notes: T[],
  context: UserContext
): Record<string, unknown>[] {
  const projected: Record<string, unknown>[] = [];
  for (const note of notes) {
    const entry = projectVisitNoteForRole(note, context);
    if (entry !== null) {
      projected.push(entry);
    }
  }
  return projected;
}

/**
 * Project a caregiver record according to the caller's role.
 * - ADMIN / ORG_ADMIN / COORDINATOR / HR: full record
 * - CAREGIVER: full record only for own profile; otherwise strips private contact/payroll/SSN
 * - FAMILY / FAMILY_MEMBER / CLIENT: strips phone, email, address, SSN, payroll/payRate
 */
export function projectCaregiverForRole<T extends Record<string, unknown>>(
  caregiver: T,
  context: UserContext
): Partial<T> {
  if (hasElevatedRole(context) || context.roles.includes('HR')) {
    return { ...caregiver };
  }

  if (
    isCaregiverOnly(context) &&
    typeof caregiver['id'] === 'string' &&
    context.caregiverId !== undefined &&
    caregiver['id'] === context.caregiverId
  ) {
    return { ...caregiver };
  }

  return omitKeys(caregiver, CAREGIVER_PRIVATE_FIELDS);
}

/**
 * Project a client record according to the caller's role.
 * - ADMIN / ORG_ADMIN / COORDINATOR: full record
 * - CAREGIVER: strips SSN and billing/financial details
 * - FAMILY / FAMILY_MEMBER / CLIENT: strips SSN, internal notes, and billing details
 */
export function projectClientForRole<T extends Record<string, unknown>>(
  client: T,
  context: UserContext
): Partial<T> {
  if (hasElevatedRole(context)) {
    return { ...client };
  }

  if (isFamilyOrClientOnly(context)) {
    return omitKeys(client, CLIENT_FAMILY_REDACTED_FIELDS);
  }

  if (isCaregiverOnly(context)) {
    return omitKeys(client, CLIENT_CAREGIVER_REDACTED_FIELDS);
  }

  return { ...client };
}
