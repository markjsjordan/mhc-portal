// Frontend types for client demographics (simplified from backend)
export type Gender = 'MALE' | 'FEMALE' | 'NON_BINARY' | 'OTHER' | 'PREFER_NOT_TO_SAY';
export type ClientStatus = 'INQUIRY' | 'PENDING_INTAKE' | 'ACTIVE' | 'INACTIVE' | 'ON_HOLD' | 'DISCHARGED' | 'DECEASED';
export type ManualClientStatus = 'ACTIVE' | 'INACTIVE' | 'ON_HOLD' | 'DISCHARGED' | 'DECEASED';
export interface UpdateClientStatusInput {
  status: ManualClientStatus;
  reason?: string;
}
export type ContactMethod = 'PHONE' | 'EMAIL' | 'SMS' | 'MAIL' | 'IN_PERSON';

export interface Phone {
  number: string;
  type: 'MOBILE' | 'HOME' | 'WORK';
  canReceiveSMS: boolean;
}

export interface Address {
  type: 'HOME' | 'BILLING' | 'TEMPORARY';
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  county?: string;
  country: string;
}

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: Phone;
  alternatePhone?: Phone;
  email?: string;
  isPrimary: boolean;
  canMakeHealthcareDecisions: boolean;
  notes?: string;
}

export interface ClientConsents {
  careAgreement: boolean;
  hipaa: boolean;
  financialResponsibility: boolean;
  evv: boolean;
  signature: string;
  signedDate: string;
  recordedAt?: string;
  recordedBy?: string;
}

export interface ClientPrimaryPhysician {
  name: string;
  phone?: Phone | { number: string; type?: 'MOBILE' | 'HOME' | 'WORK' | 'OTHER'; isPrimary?: boolean };
}

export interface ClientInsurance {
  id?: string;
  type: 'MEDICAID' | 'MEDICARE' | 'PRIVATE' | 'VA' | 'LONG_TERM_CARE' | 'SELF_PAY' | 'OTHER';
  payerName?: string;
  policyNumber?: string;
  groupNumber?: string;
  isPrimary?: boolean;
}

export interface ClientAuthorizationInfo {
  number?: string;
  approvedHours?: number;
  validFrom?: string;
  validTo?: string;
}

export type AdlLevel = 'independent' | 'assistance' | 'dependent';

export type CodeStatus =
  | 'full_code'
  | 'dnr'
  | 'dni'
  | 'dnr_dni'
  | 'comfort_care'
  | 'unknown';

export interface MedicalDiagnosis {
  code?: string;
  description: string;
  isPrimary?: boolean;
  notes?: string;
}

export type AllergyType = 'MEDICATION' | 'FOOD' | 'ENVIRONMENTAL' | 'OTHER';
export type AllergySeverity = 'MILD' | 'MODERATE' | 'SEVERE' | 'LIFE_THREATENING';

export interface Allergy {
  id?: string;
  allergen: string;
  type: AllergyType;
  reaction: string;
  severity: AllergySeverity;
  notes?: string;
}

export interface ClientAssessmentData {
  adls?: {
    bathing?: AdlLevel;
    dressing?: AdlLevel;
    toileting?: AdlLevel;
    transferring?: AdlLevel;
    feeding?: AdlLevel;
  };
  iadls?: {
    housekeeping?: AdlLevel;
    laundry?: AdlLevel;
    mealPrep?: AdlLevel;
    medication?: AdlLevel;
    transportation?: AdlLevel;
  };
  mobility?: 'ambulatory' | 'walker' | 'wheelchair' | 'bedbound';
  cognitive?: 'normal' | 'mild' | 'moderate' | 'severe';
  conditions?: string[];
  medicalDiagnoses?: MedicalDiagnosis[];
  medications?: Array<{ name: string; dosage: string; frequency: string }>;
  allergies?: string[];
  noKnownAllergies?: boolean;
  dietaryNeeds?: string;
  codeStatus?: CodeStatus;
  codeStatusNotes?: string;
}

export interface ClientCarePlanSummary {
  serviceTypes?: string[];
  visitFrequency?: string;
  visitDuration?: string | number;
  preferredTimes?: string[];
  tasks?: string[];
  goals?: string;
}

export interface ClientVisitSchedule {
  scheduleStartDate?: string;
  visitSchedule?: Array<{ dayOfWeek: number; time: string; duration: number }>;
}

export interface Client {
  id: string;
  organizationId: string;
  branchId: string;
  clientNumber: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  preferredName?: string;
  dateOfBirth: string;
  gender?: Gender;
  primaryPhone?: Phone;
  alternatePhone?: Phone;
  email?: string;
  preferredContactMethod?: ContactMethod;
  primaryAddress: Address;
  emergencyContacts: EmergencyContact[];
  status: ClientStatus;
  intakeDate?: string;
  dischargeDate?: string;
  isDemoData?: boolean;
  primaryPhysician?: ClientPrimaryPhysician;
  insurance?: ClientInsurance[];
  allergies?: Allergy[];
  noKnownAllergies?: boolean;
  consents?: ClientConsents;
  authorizationInfo?: ClientAuthorizationInfo;
  assessmentData?: ClientAssessmentData;
  carePlanSummary?: ClientCarePlanSummary;
  visitSchedule?: ClientVisitSchedule;
  createdAt: string;
  updatedAt: string;
}

export interface CreateClientInput {
  organizationId: string;
  branchId?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  preferredName?: string;
  dateOfBirth: string;
  gender?: Gender;
  primaryPhone?: Phone;
  email?: string;
  primaryAddress?: Address;
  emergencyContacts?: EmergencyContact[];
  status?: ClientStatus;
  primaryPhysician?: ClientPrimaryPhysician;
  insurance?: ClientInsurance[];
  allergies?: Allergy[];
  noKnownAllergies?: boolean;
  consents?: ClientConsents;
  authorizationInfo?: ClientAuthorizationInfo;
  assessmentData?: ClientAssessmentData;
  carePlanSummary?: ClientCarePlanSummary;
  visitSchedule?: ClientVisitSchedule;
}

export interface UpdateClientInput {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  preferredName?: string;
  dateOfBirth?: string;
  gender?: Gender;
  primaryPhone?: Phone;
  alternatePhone?: Phone;
  email?: string;
  primaryAddress?: Address;
  emergencyContacts?: EmergencyContact[];
  status?: ClientStatus;
  primaryPhysician?: ClientPrimaryPhysician;
  insurance?: ClientInsurance[];
  allergies?: Allergy[];
  noKnownAllergies?: boolean;
  consents?: ClientConsents;
  authorizationInfo?: ClientAuthorizationInfo;
  assessmentData?: ClientAssessmentData;
  carePlanSummary?: ClientCarePlanSummary;
  visitSchedule?: ClientVisitSchedule;
}

export interface ClientSearchFilters {
  query?: string;
  status?: ClientStatus[];
  serviceLevel?: string[];
  insuranceType?: string[];
  city?: string;
  state?: string;
  createdDateFrom?: string;
  createdDateTo?: string;
}

export type ClientFiltersFilters = ClientSearchFilters;

export type PortalAccessStatus = 'NONE' | 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

export interface PortalAccessSummary {
  status: PortalAccessStatus;
  invitedAt: string | null;      // ISO
  activatedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;  // only for callers with the update permission; otherwise null
  inviteExpiresAt: string | null; // the latest PENDING invite_tokens.expires_at
  lastLoginAt: string | null;    // users.last_login_at of the linked user
  linked: boolean;               // user_id IS NOT NULL
}

export type FamilyRelationship =
  | 'SPOUSE'
  | 'PARENT'
  | 'CHILD'
  | 'SIBLING'
  | 'GRANDPARENT'
  | 'GRANDCHILD'
  | 'GUARDIAN'
  | 'POWER_OF_ATTORNEY'
  | 'HEALTHCARE_PROXY'
  | 'OTHER';

export type PortalAccessLevel =
  | 'VIEW_BASIC'
  | 'VIEW_DETAILED'
  | 'VIEW_MEDICAL'
  | 'VIEW_FINANCIAL'
  | 'FULL_ACCESS';

export type FamilyAuthorizerType = 'CLIENT' | 'LEGAL_REPRESENTATIVE';

export interface CreateFamilyMemberInput {
  firstName: string;
  lastName: string;
  relationship: FamilyRelationship;
  relationshipNote?: string | null;
  email: string;
  phoneNumber?: string;
  isPrimaryContact?: boolean;
  portalAccessLevel?: PortalAccessLevel;
  confirmElevatedAccess?: boolean;
  inviteNow?: boolean;
  consent: {
    consentGiven: true;
    authorizedBy: FamilyAuthorizerType;
    authorizerName: string;
    notes?: string;
  };
}

export interface UpdateFamilyMemberInput {
  firstName?: string;
  lastName?: string;
  relationship?: FamilyRelationship;
  relationshipNote?: string | null;
  email?: string;
  phoneNumber?: string;
  isPrimaryContact?: boolean;
  portalAccessLevel?: PortalAccessLevel;
  confirmElevatedAccess?: boolean;
}

export interface FamilyPortalAccessRow extends PortalAccessSummary {
  familyMemberId: string;
  firstName: string;
  lastName: string;
  relationship: string;          // family_members.relationship
  relationshipNote?: string | null;
  email: string;
  phoneNumber?: string;
  isPrimaryContact?: boolean;
  portalAccessLevel: PortalAccessLevel;
  emailSent?: boolean;
  emailError?: string | null;
  inviteUrl?: string | null;
}


export interface ClientPortalAccess {
  clientId: string;
  email: string;
  clientStatus: string;
  status: PortalAccessStatus;
  portalAccessLevel: string;
  portalSelfAccessAllowed: boolean;
  invitedAt: string | null;
  activatedAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  lastLoginAt: string | null;
  inviteExpiresAt: string | null;
  inviteUrl?: string;
  linked: boolean;
}

export interface ClientImportantNote {
  id: string;
  clientId: string;
  organizationId: string;
  content: string;
  createdBy: string;
  authorName: string;
  updatedBy?: string | null;
  updatedByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateClientImportantNoteInput {
  content: string;
}

export interface UpdateClientImportantNoteInput {
  content: string;
}

export type PreferredScheduleDay =
  | 'MON'
  | 'TUE'
  | 'WED'
  | 'THU'
  | 'FRI'
  | 'SAT'
  | 'SUN';

export interface PreferredScheduleWindow {
  dayOfWeek: PreferredScheduleDay;
  startTime: string;
  endTime: string;
}

export interface ClientPreferredSchedule {
  windows: PreferredScheduleWindow[];
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface UpdateClientPreferredScheduleInput {
  windows: PreferredScheduleWindow[];
  notes?: string;
}
