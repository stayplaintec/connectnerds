import { describe, expect, it } from 'vitest';
import { hasRole, hasStaffPermission, type Principal } from '@/lib/api/permissions';

const base = { id: 'u', email: null };
const admin: Principal = { ...base, roles: ['admin'], staffPermissions: [] };
const staff: Principal = { ...base, roles: ['staff'], staffPermissions: ['review_verification'] };
const freelancer: Principal = { ...base, roles: ['freelancer'], staffPermissions: ['view_users'] };

describe('permissions', () => {
  it('admins hold every staff permission', () => {
    expect(hasStaffPermission(admin, 'moderate_jobs')).toBe(true);
  });
  it('staff only hold granted permissions', () => {
    expect(hasStaffPermission(staff, 'review_verification')).toBe(true);
    expect(hasStaffPermission(staff, 'suspend_users')).toBe(false);
  });
  it('permissions without the staff role are ignored', () => {
    expect(hasStaffPermission(freelancer, 'view_users')).toBe(false);
    expect(hasRole(freelancer, 'admin', 'staff')).toBe(false);
  });
});
