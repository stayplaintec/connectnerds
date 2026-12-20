export const ROLES = ['employer', 'freelancer', 'staff', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Granular staff permissions, admin-configurable (C1). Admins implicitly hold all of them. */
export const STAFF_PERMISSIONS = [
  'view_users', 'review_verification', 'moderate_jobs', 'suspend_users', 'message_users', 'view_reports'
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export interface Principal {
  id: string;
  email: string | null;
  roles: Role[];
  staffPermissions: StaffPermission[];
  /** Supabase authenticator assurance level from the validated token: 'aal2' means a second factor was used. */
  aal?: 'aal1' | 'aal2';
}

export const hasRole = (p: Principal, ...roles: Role[]) => roles.some((r) => p.roles.includes(r));
export const isAdmin = (p: Principal) => p.roles.includes('admin');

export function hasStaffPermission(p: Principal, perm: StaffPermission): boolean {
  if (isAdmin(p)) return true;
  return p.roles.includes('staff') && p.staffPermissions.includes(perm);
}
