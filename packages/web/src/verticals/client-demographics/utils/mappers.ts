import type { Allergy, Client, CodeStatus, MedicalDiagnosis } from '../types/client';

type BathingLevel = 'independent' | 'assistance' | 'dependent';

/**
 * IntakeData interface used by ClientIntakeWorkflow
 * Mirrors the form data structure used in the workflow
 */
export interface IntakeData {
  // Step 1: Demographics & Contact
  firstName: string;
  lastName: string;
  middleName?: string;
  preferredName?: string;
  dateOfBirth: string;
  gender?: string;
  address: {
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
  };
  phone: string;
  phoneType?: 'MOBILE' | 'HOME' | 'WORK';
  phoneCanReceiveSMS?: boolean;
  email: string;
  emergencyContacts: Array<{
    name: string;
    relationship: string;
    phone: string;
    id?: string;
    isPrimary?: boolean;
    canMakeHealthcareDecisions?: boolean;
    phoneType?: 'MOBILE' | 'HOME' | 'WORK';
    canReceiveSMS?: boolean;
    email?: string;
    notes?: string;
  }>;
  physician: {
    name: string;
    phone: string;
  };
  insurance: {
    type: 'medicare' | 'medicaid' | 'private' | 'other';
    memberId: string;
    groupNumber: string;
  };
  authorization: {
    number: string;
    approvedHours: number;
    validFrom: string;
    validTo: string;
  };

  // Step 2: Care Assessment
  adls: {
    bathing: BathingLevel;
    dressing: BathingLevel;
    toileting: BathingLevel;
    transferring: BathingLevel;
    feeding: BathingLevel;
  };
  iadls: {
    housekeeping: BathingLevel;
    laundry: BathingLevel;
    mealPrep: BathingLevel;
    medication: BathingLevel;
    transportation: BathingLevel;
  };
  mobility: 'ambulatory' | 'walker' | 'wheelchair' | 'bedbound';
  cognitive: 'normal' | 'mild' | 'moderate' | 'severe';
  conditions: string[];
  medicalDiagnoses: MedicalDiagnosis[];
  medications: Array<{
    name: string;
    dosage: string;
    frequency: string;
  }>;
  allergies: string[];
  allergyDetails: Allergy[];
  noKnownAllergies: boolean;
  dietaryNeeds: string;
  codeStatus: CodeStatus | '';
  codeStatusNotes: string;

  // Step 3: Care Plan
  serviceTypes: string[];
  visitFrequency: string;
  visitDuration: string;
  preferredTimes: string[];
  tasks: string[];
  goals: string;

  // Step 4: Consent
  consents: {
    careAgreement: boolean;
    hipaa: boolean;
    financialResponsibility: boolean;
    evv: boolean;
  };
  signature: string;
  signedDate: string;
}

/**
 * Map a Client database object to IntakeData form structure
 * Handles type conversions and provides sensible defaults for missing fields
 */
/**
 * What the API actually returns. `Client` declares primaryAddress and emergencyContacts
 * as always present, but a client can be saved without an address (intake allows it)
 * and older rows can lack contacts, so the mapper must not trust those two fields.
 * Widening only the mapper's input keeps the guards honest without changing `Client`,
 * which ClientCard, ClientDetail and the scheduler still dereference directly.
 */
type ClientWire = Omit<Client, 'primaryAddress' | 'emergencyContacts'> & {
  primaryAddress?: Client['primaryAddress'] | null;
  emergencyContacts?: Client['emergencyContacts'] | null;
};

export function mapClientToIntakeData(client: Client | ClientWire): Partial<IntakeData> {
  return {
    // Demographics
    firstName: client.firstName,
    lastName: client.lastName,
    middleName: client.middleName ?? '',
    preferredName: client.preferredName ?? '',
    dateOfBirth: client.dateOfBirth
      ? new Date(client.dateOfBirth).toISOString().split('T')[0]
      : '',
    gender: client.gender ?? '',

    // Address. The API can return a client saved without one (intake allows it), so
    // never dereference primaryAddress unguarded: that crashed the edit page.
    address: {
      line1: client.primaryAddress?.line1 ?? '',
      line2: client.primaryAddress?.line2 ?? '',
      city: client.primaryAddress?.city ?? '',
      state: client.primaryAddress?.state ?? '',
      postalCode: client.primaryAddress?.postalCode ?? '',
    },

    // Contact
    phone: client.primaryPhone?.number ?? '',
    ...(client.primaryPhone && {
      phoneType: client.primaryPhone.type,
      phoneCanReceiveSMS: client.primaryPhone.canReceiveSMS,
    }),
    email: client.email ?? '',

    // Saved emergency contacts. Without this the edit form opened empty and saving
    // sent emergencyContacts: [], which overwrote the stored list.
    emergencyContacts: (client.emergencyContacts ?? []).map((contact) => ({
      id: contact.id,
      name: contact.name,
      relationship: contact.relationship,
      phone: contact.phone.number,
      isPrimary: contact.isPrimary,
      canMakeHealthcareDecisions: contact.canMakeHealthcareDecisions,
      phoneType: contact.phone.type,
      canReceiveSMS: contact.phone.canReceiveSMS,
      ...(contact.email !== undefined && { email: contact.email }),
      ...(contact.notes !== undefined && { notes: contact.notes }),
    })),

    // Lane 2: Physician / Insurance / Authorization
    physician: {
      name: client.primaryPhysician?.name ?? '',
      phone: client.primaryPhysician?.phone?.number ?? '',
    },
    insurance: (() => {
      const primaryIns = client.insurance?.[0];
      const typeMap: Record<string, 'medicaid' | 'medicare' | 'private' | 'other'> = {
        MEDICAID: 'medicaid',
        MEDICARE: 'medicare',
        PRIVATE: 'private',
        OTHER: 'other',
      };
      return {
        type: (primaryIns?.type && typeMap[primaryIns.type]) ?? 'private',
        memberId: primaryIns?.policyNumber ?? '',
        groupNumber: primaryIns?.groupNumber ?? '',
      };
    })(),
    authorization: {
      number: client.authorizationInfo?.number ?? '',
      approvedHours: client.authorizationInfo?.approvedHours ?? 0,
      validFrom: client.authorizationInfo?.validFrom ?? '',
      validTo: client.authorizationInfo?.validTo ?? '',
    },
    // Lane 3: Assessment
    adls: {
      bathing: client.assessmentData?.adls?.bathing ?? 'independent',
      dressing: client.assessmentData?.adls?.dressing ?? 'independent',
      toileting: client.assessmentData?.adls?.toileting ?? 'independent',
      transferring: client.assessmentData?.adls?.transferring ?? 'independent',
      feeding: client.assessmentData?.adls?.feeding ?? 'independent',
    },
    iadls: {
      housekeeping: client.assessmentData?.iadls?.housekeeping ?? 'independent',
      laundry: client.assessmentData?.iadls?.laundry ?? 'independent',
      mealPrep: client.assessmentData?.iadls?.mealPrep ?? 'independent',
      medication: client.assessmentData?.iadls?.medication ?? 'independent',
      transportation: client.assessmentData?.iadls?.transportation ?? 'independent',
    },
    mobility: client.assessmentData?.mobility ?? 'ambulatory',
    cognitive: client.assessmentData?.cognitive ?? 'normal',
    conditions: client.assessmentData?.conditions ?? [],
    medicalDiagnoses: client.assessmentData?.medicalDiagnoses ?? [],
    medications: client.assessmentData?.medications ?? [],
    allergies:
      client.assessmentData?.allergies ??
      (client.allergies ? client.allergies.map((a) => a.allergen) : []),
    allergyDetails: (client.allergies ?? []).map((a) => ({
      ...(a.id !== undefined ? { id: a.id } : {}),
      allergen: a.allergen,
      type: a.type ?? 'OTHER',
      reaction: a.reaction ?? '',
      severity: a.severity ?? 'MODERATE',
      ...(a.notes !== undefined ? { notes: a.notes } : {}),
    })),
    noKnownAllergies:
      client.noKnownAllergies ?? client.assessmentData?.noKnownAllergies ?? false,
    dietaryNeeds: client.assessmentData?.dietaryNeeds ?? '',
    codeStatus: client.assessmentData?.codeStatus ?? '',
    codeStatusNotes: client.assessmentData?.codeStatusNotes ?? '',
    // Lane 4: Care Plan
    serviceTypes: client.carePlanSummary?.serviceTypes ?? [],
    visitFrequency: client.carePlanSummary?.visitFrequency ?? '',
    visitDuration:
      client.carePlanSummary?.visitDuration !== undefined
        ? String(client.carePlanSummary.visitDuration)
        : '',
    preferredTimes: client.carePlanSummary?.preferredTimes ?? [],
    tasks: client.carePlanSummary?.tasks ?? [],
    goals: client.carePlanSummary?.goals ?? '',
    // Lane 1: Consents & Signature
    consents: {
      careAgreement: client.consents?.careAgreement ?? false,
      hipaa: client.consents?.hipaa ?? false,
      financialResponsibility: client.consents?.financialResponsibility ?? false,
      evv: client.consents?.evv ?? false,
    },
    signature: client.consents?.signature ?? '',
    signedDate: client.consents?.signedDate ?? '',
  };
}
