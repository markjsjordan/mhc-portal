/**
 * MVP Visit-Type × Role Eligibility Matrix (ticket wdvf3aenav / VIS-02)
 *
 * - Home Care Visit / Concierge Visit: Caregiver, Nurse, Care Manager
 * - Nursing Visit / Med Check Visit / Care Management Visit: Nurse, Care Manager (Caregiver excluded)
 */

export type EligibleStaffRole = 'CAREGIVER' | 'NURSE' | 'CARE_MANAGER';

export const VISIT_TYPE_ELIGIBLE_ROLES: Record<string, readonly EligibleStaffRole[]> = {
  HOME_CARE: ['CAREGIVER', 'NURSE', 'CARE_MANAGER'],
  CONCIERGE: ['CAREGIVER', 'NURSE', 'CARE_MANAGER'],
  NURSING: ['NURSE', 'CARE_MANAGER'],
  MED_CHECK: ['NURSE', 'CARE_MANAGER'],
  CARE_MANAGEMENT: ['NURSE', 'CARE_MANAGER'],
};

export function normalizeStaffRole(rawRole?: string | null): EligibleStaffRole | null {
  if (!rawRole) return null;
  const cleaned = rawRole.trim().toUpperCase().replace(/[\s-]+/g, '_');

  if (
    cleaned === 'NURSE' ||
    cleaned === 'RN' ||
    cleaned === 'LPN' ||
    cleaned === 'LVN' ||
    cleaned === 'NP' ||
    cleaned.includes('NURSE')
  ) {
    return 'NURSE';
  }

  if (
    cleaned === 'CARE_MANAGER' ||
    cleaned === 'CARE_COORDINATOR' ||
    cleaned === 'CLINICAL_MANAGER' ||
    cleaned.includes('CARE_MANAGER') ||
    cleaned.includes('CARE_COORDINATOR')
  ) {
    return 'CARE_MANAGER';
  }

  if (
    cleaned === 'CAREGIVER' ||
    cleaned === 'CNA' ||
    cleaned === 'HHA' ||
    cleaned === 'PCA' ||
    cleaned === 'COMPANION' ||
    cleaned === 'AIDE' ||
    cleaned.includes('CAREGIVER')
  ) {
    return 'CAREGIVER';
  }

  return null;
}

export function isRoleEligibleForVisitType(
  visitType?: string | null,
  rawRole?: string | null
): boolean {
  if (!visitType) return true;
  const key = visitType.trim().toUpperCase();
  const allowedRoles = VISIT_TYPE_ELIGIBLE_ROLES[key];
  if (!allowedRoles) return true;

  const normalizedRole = normalizeStaffRole(rawRole);
  if (!normalizedRole) return false;

  return allowedRoles.includes(normalizedRole);
}
