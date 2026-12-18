/**
 * Intake payload helpers.
 *
 * The server (verticals/client-demographics/src/validation/client-validator.ts) rejects
 * a blank string for `email` and enforces exact formats for phone, state and ZIP. The
 * intake form holds every field as a string, so a blank optional field must be omitted
 * from the payload (undefined), never sent as "".
 *
 * The format patterns below mirror the server schema. If the server pattern changes,
 * change it here too; the server stays the source of truth and still validates.
 */

/** Trimmed string, or undefined when blank/absent. */
export function blankToUndefined(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

// Mirrors phoneSchema.number in client-validator.ts (same character set, class reordered for lint)
const PHONE_PATTERN = /^\+?[\d\s()-]+$/;
// Mirrors addressSchema.postalCode
const POSTAL_CODE_PATTERN = /^\d{5}(-\d{4})?$/;
const STATE_PATTERN = /^[A-Za-z]{2}$/;

function hasTenDigits(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  const normalized = digits.startsWith('1') && digits.length === 11 ? digits.slice(1) : digits;
  return normalized.length === 10;
}

export interface IntakeFormatInput {
  phone?: string;
  address?: { state?: string; postalCode?: string };
  emergencyContacts?: ReadonlyArray<{ name?: string; relationship?: string; phone?: string }>;
}

/**
 * Returns the first format problem as { step, message }, or null when every filled-in
 * field is acceptable. Blank fields are not errors here (they are omitted from the
 * payload); only a filled-in value with a format the server will reject is reported.
 */
export function findIntakeFormatError(
  input: IntakeFormatInput
): { step: number; message: string } | null {
  const phone = blankToUndefined(input.phone);
  if (phone !== undefined && !PHONE_PATTERN.test(phone)) {
    return {
      step: 1,
      message: 'Phone number may contain only digits, spaces, dashes, parentheses and a leading +',
    };
  }

  const state = blankToUndefined(input.address?.state);
  if (state !== undefined && !STATE_PATTERN.test(state)) {
    return { step: 1, message: 'State must be a 2-letter code (for example TX)' };
  }

  const postalCode = blankToUndefined(input.address?.postalCode);
  if (postalCode !== undefined && !POSTAL_CODE_PATTERN.test(postalCode)) {
    return { step: 1, message: 'ZIP code must be 5 digits, or 5+4 (for example 78701 or 78701-1234)' };
  }

  for (const contact of input.emergencyContacts ?? []) {
    const contactPhone = blankToUndefined(contact.phone);
    if (contactPhone !== undefined && !PHONE_PATTERN.test(contactPhone)) {
      return {
        step: 1,
        message: `Emergency contact phone for ${blankToUndefined(contact.name) ?? 'contact'} may contain only digits, spaces, dashes, parentheses and a leading +`,
      };
    }
    if (contactPhone !== undefined && !hasTenDigits(contactPhone)) {
      return { step: 1, message: 'Emergency contact phone must be 10 digits' };
    }
  }

  return null;
}

export interface MissingAddressFieldError {
  field: 'line1' | 'city' | 'state' | 'postalCode';
  message: string;
}

/**
 * Returns the first missing required address field (Street, City, State, ZIP)
 * or null when all four are present. `line2` (Apt/Suite) is optional.
 */
export function findMissingRequiredAddressField(
  address?: {
    line1?: string;
    city?: string;
    state?: string;
    postalCode?: string;
  } | null
): MissingAddressFieldError | null {
  if (blankToUndefined(address?.line1) === undefined) {
    return { field: 'line1', message: 'Street address is required' };
  }
  if (blankToUndefined(address?.city) === undefined) {
    return { field: 'city', message: 'City is required' };
  }
  if (blankToUndefined(address?.state) === undefined) {
    return { field: 'state', message: 'State is required' };
  }
  if (blankToUndefined(address?.postalCode) === undefined) {
    return { field: 'postalCode', message: 'ZIP code is required' };
  }
  return null;
}

export interface IntakeCompletenessInput {
  firstName?: string | null;
  lastName?: string | null;
  dateOfBirth?: string | null;
  email?: string | null;
  phone?: string | null;
  emergencyContacts?: ReadonlyArray<unknown> | null;
}

/**
 * Required-field rule for moving a PENDING_INTAKE client to ACTIVE on edit save:
 * first name, last name, date of birth, a contact method (email OR phone) and at
 * least one emergency contact. Whitespace-only values count as missing.
 */
export function hasRequiredIntakeFields(input: IntakeCompletenessInput): boolean {
  return (
    blankToUndefined(input.firstName) !== undefined &&
    blankToUndefined(input.lastName) !== undefined &&
    blankToUndefined(input.dateOfBirth) !== undefined &&
    (blankToUndefined(input.email) !== undefined || blankToUndefined(input.phone) !== undefined) &&
    (input.emergencyContacts?.length ?? 0) >= 1
  );
}

/** True only for a PENDING_INTAKE client whose required fields are all present. */
export function shouldActivateOnEdit(
  currentStatus: string | null | undefined,
  input: IntakeCompletenessInput
): boolean {
  return currentStatus === 'PENDING_INTAKE' && hasRequiredIntakeFields(input);
}

/**
 * Returns a user-facing message when the emergency contact list does not contain at
 * least one complete (name, relationship, phone) entry, or when a partially filled row
 * is missing a required field. Entirely blank extra rows are ignored. Null when valid.
 */
export function findMissingRequiredEmergencyContactError(
  contacts?: ReadonlyArray<{ name?: string; relationship?: string; phone?: string }> | null
): string | null {
  const rows = (contacts ?? []).map((c) => ({
    name: blankToUndefined(c.name),
    relationship: blankToUndefined(c.relationship),
    phone: blankToUndefined(c.phone),
  }));
  const touched = rows.filter((r) => Boolean(r.name) || Boolean(r.relationship) || Boolean(r.phone));
  if (touched.length === 0) {
    return 'At least one emergency contact is required';
  }
  for (const row of touched) {
    if (!row.name) return 'Emergency contact name is required';
    if (!row.relationship) return 'Emergency contact relationship is required';
    if (!row.phone) return 'Emergency contact phone is required';
  }
  return null;
}
