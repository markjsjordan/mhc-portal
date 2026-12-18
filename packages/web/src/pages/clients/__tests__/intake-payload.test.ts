import { describe, it, expect } from 'vitest';
import {
  blankToUndefined,
  findIntakeFormatError,
  findMissingRequiredAddressField,
  findMissingRequiredEmergencyContactError,
  hasRequiredIntakeFields,
  shouldActivateOnEdit,
} from '../intake-payload';

describe('blankToUndefined', () => {
  it('returns undefined for undefined, null, empty and whitespace-only values', () => {
    expect(blankToUndefined(undefined)).toBeUndefined();
    expect(blankToUndefined(null)).toBeUndefined();
    expect(blankToUndefined('')).toBeUndefined();
    expect(blankToUndefined('   ')).toBeUndefined();
  });

  it('returns the trimmed value otherwise', () => {
    expect(blankToUndefined('  jane@example.com ')).toBe('jane@example.com');
  });
});

describe('findIntakeFormatError', () => {
  it('accepts an entirely blank form (blank fields are omitted, not invalid)', () => {
    expect(findIntakeFormatError({})).toBeNull();
    expect(
      findIntakeFormatError({
        phone: '  ',
        address: { state: '', postalCode: '' },
        emergencyContacts: [{ name: '', phone: '' }],
      })
    ).toBeNull();
  });

  it.each(['(512) 555-1212', '512-555-1212', '+1 512 555 1212', '5125551212'])(
    'accepts phone %s',
    (phone) => {
      expect(findIntakeFormatError({ phone })).toBeNull();
    }
  );

  it.each(['512.555.1212', '512-555-1212 x2', 'call me'])('rejects phone %s on step 1', (phone) => {
    const result = findIntakeFormatError({ phone });
    expect(result?.step).toBe(1);
    expect(result?.message).toMatch(/phone/i);
  });

  it.each(['78701', '78701-1234'])('accepts ZIP %s', (postalCode) => {
    expect(findIntakeFormatError({ address: { state: 'TX', postalCode } })).toBeNull();
  });

  it.each(['7870', '787011', '78701-12', 'ABCDE'])('rejects ZIP %s', (postalCode) => {
    const result = findIntakeFormatError({ address: { state: 'TX', postalCode } });
    expect(result?.step).toBe(1);
    expect(result?.message).toMatch(/ZIP/);
  });

  it.each(['T', 'TEX', 'T1', '12'])('rejects state %s', (state) => {
    const result = findIntakeFormatError({ address: { state, postalCode: '' } });
    expect(result?.message).toMatch(/State/);
  });

  it('accepts a lower-case 2-letter state (the payload upper-cases it)', () => {
    expect(findIntakeFormatError({ address: { state: 'tx', postalCode: '' } })).toBeNull();
  });

  it('rejects an invalid emergency contact phone and names the contact', () => {
    const result = findIntakeFormatError({
      emergencyContacts: [{ name: 'Sam Smith', phone: '512.555.1212' }],
    });
    expect(result?.step).toBe(1);
    expect(result?.message).toContain('Sam Smith');
  });
});

describe('hasRequiredIntakeFields / shouldActivateOnEdit', () => {
  const full = {
    firstName: 'Jane',
    lastName: 'Doe',
    dateOfBirth: '1950-03-04',
    email: 'j@x.com',
    phone: '5125551212',
    emergencyContacts: [{ name: 'Sam', relationship: 'Son', phone: '(512) 555-1212' }],
  };

  it('passes when everything is present', () => {
    expect(hasRequiredIntakeFields(full)).toBe(true);
  });

  it.each([
    ['firstName', { firstName: '' }],
    ['lastName', { lastName: '' }],
    ['dateOfBirth', { dateOfBirth: '' }],
    ['contact method', { email: '', phone: '' }],
    ['emergency contact', { emergencyContacts: [] }],
  ])('fails when %s is missing', (_n, patch) => {
    expect(hasRequiredIntakeFields({ ...full, ...patch })).toBe(false);
  });

  it('treats whitespace-only values as missing', () => {
    expect(hasRequiredIntakeFields({ ...full, firstName: '   ' })).toBe(false);
    expect(hasRequiredIntakeFields({ ...full, lastName: ' ' })).toBe(false);
    expect(hasRequiredIntakeFields({ ...full, email: '  ', phone: ' ' })).toBe(false);
  });

  it('accepts null email when phone is present, and email without phone', () => {
    expect(hasRequiredIntakeFields({ ...full, email: null })).toBe(true);
    expect(hasRequiredIntakeFields({ ...full, phone: null })).toBe(true);
  });

  it('only activates PENDING_INTAKE', () => {
    expect(shouldActivateOnEdit('PENDING_INTAKE', full)).toBe(true);
    for (const s of ['INQUIRY', 'ACTIVE', 'INACTIVE', 'ON_HOLD', 'DISCHARGED', 'DECEASED', undefined]) {
      expect(shouldActivateOnEdit(s, full)).toBe(false);
    }
  });
});

describe('findMissingRequiredAddressField', () => {
  const validAddress = {
    line1: '123 Main St',
    city: 'Austin',
    state: 'TX',
    postalCode: '78701',
  };

  it('returns null when all four required fields are present', () => {
    expect(findMissingRequiredAddressField(validAddress)).toBeNull();
  });

  it('reports each missing field in order', () => {
    expect(findMissingRequiredAddressField(undefined)).toEqual({
      field: 'line1',
      message: 'Street address is required',
    });
    expect(findMissingRequiredAddressField({ ...validAddress, line1: '  ' })).toEqual({
      field: 'line1',
      message: 'Street address is required',
    });
    expect(findMissingRequiredAddressField({ ...validAddress, city: '' })).toEqual({
      field: 'city',
      message: 'City is required',
    });
    expect(findMissingRequiredAddressField({ ...validAddress, state: '' })).toEqual({
      field: 'state',
      message: 'State is required',
    });
    expect(findMissingRequiredAddressField({ ...validAddress, postalCode: ' ' })).toEqual({
      field: 'postalCode',
      message: 'ZIP code is required',
    });
  });
});

describe('findMissingRequiredEmergencyContactError', () => {
  it('requires at least one complete emergency contact', () => {
    expect(findMissingRequiredEmergencyContactError([])).toMatch(/at least one/i);
    expect(findMissingRequiredEmergencyContactError([{ name: ' ', relationship: '', phone: '' }])).toMatch(/at least one/i);
    expect(findMissingRequiredEmergencyContactError([{ name: 'Sam', relationship: '', phone: '(512) 555-1212' }])).toMatch(/relationship/i);
    expect(findMissingRequiredEmergencyContactError([{ name: 'Sam', relationship: 'Son', phone: '' }])).toMatch(/phone/i);
    expect(findMissingRequiredEmergencyContactError([{ name: '', relationship: 'Son', phone: '(512) 555-1212' }])).toMatch(/name/i);
    expect(
      findMissingRequiredEmergencyContactError([{ name: 'Sam', relationship: 'Son', phone: '(512) 555-1212' }])
    ).toBeNull();
  });

  it('rejects emergency contact phone with fewer than 10 digits in findIntakeFormatError', () => {
    const result = findIntakeFormatError({
      emergencyContacts: [{ name: 'Sam', relationship: 'Son', phone: '555-123' }],
    });
    expect(result?.step).toBe(1);
    expect(result?.message).toMatch(/10 digits/i);
  });
});
