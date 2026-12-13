export const CARE_PLANS_SUPER_ADMIN_EMAIL = 'markjsjordan@gmail.com';

export function isCarePlansSuperAdmin(
  user?: { email?: string | null } | null
): boolean {
  if (!user?.email) {
    return false;
  }
  return user.email.trim().toLowerCase() === CARE_PLANS_SUPER_ADMIN_EMAIL;
}
