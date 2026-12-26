/**
 * MVP Visit-Type × Role Eligibility Matrix (ticket wdvf3aenav / VIS-02)
 *
 * - Home Care Visit / Concierge Visit: Caregiver, Nurse, Care Manager
 * - Nursing Visit / Med Check Visit / Care Management Visit: Nurse, Care Manager (Caregiver excluded)
 *
 * Note: Nursing license gating beyond role (D1) is intentionally out of scope here.
 */

export type EligibleStaffRole = 'CAREGIVER' | 'NURSE' | 'CARE_MANAGER';

export const VISIT_TYPE_ELIGIBLE_ROLES: Record<string, readonly EligibleStaffRole[]> = {
  HOME_CARE: ['CAREGIVER', 'NURSE', 'CARE_MANAGER'],
  CONCIERGE: ['CAREGIVER', 'NURSE', 'CARE_MANAGER'],
  NURSING: ['NURSE', 'CARE_MANAGER'],
  MED_CHECK: ['NURSE', 'CARE_MANAGER'],
  CARE_MANAGEMENT: ['NURSE', 'CARE_MANAGER'],
};

/**
 * Normalize a raw role / title string into one of the canonical MVP staff roles.
 * Returns null if the role cannot be classified.
 */
export function normalizeStaffRole(rawRole?: string | null): EligibleStaffRole | null {
  if (rawRole === undefined || rawRole === null || rawRole.trim() === '') return null;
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

/**
 * Check whether a staff member with `rawRole` is eligible for `visitType`.
 * Unknown visit types default to allowing assignment so non-MVP types are not unexpectedly blocked.
 */
export function isRoleEligibleForVisitType(
  visitType?: string | null,
  rawRole?: string | null
): boolean {
  if (visitType === undefined || visitType === null || visitType.trim() === '') return true;
  const key = visitType.trim().toUpperCase();
  const allowedRoles = VISIT_TYPE_ELIGIBLE_ROLES[key];
  if (allowedRoles === undefined) return true;

  const normalizedRole = normalizeStaffRole(rawRole);
  if (normalizedRole === null) return false;

  return allowedRoles.includes(normalizedRole);
}

/**
 * Build a clear human-readable error message when a role is ineligible for a visit type.
 */
export function getRoleIneligibilityMessage(
  visitType: string,
  rawRole?: string | null
): string {
  const key = visitType.trim().toUpperCase();
  const allowedRoles = VISIT_TYPE_ELIGIBLE_ROLES[key] ?? [];
  const formattedAllowed = allowedRoles
    .map((r) => {
      if (r === 'CARE_MANAGER') return 'Care Manager';
      if (r === 'NURSE') return 'Nurse';
      return 'Caregiver';
    })
    .join(', ');
  const trimmedRole = rawRole?.trim() ?? '';
  const roleLabel = trimmedRole === '' ? 'Unknown role' : trimmedRole;
  return `Role "${roleLabel}" is not eligible for ${key} visits. Allowed roles: ${formattedAllowed}.`;
}
