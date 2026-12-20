import { redirect } from 'next/navigation';
import { aalFromToken, loadPrincipal } from '@/lib/api/auth';
import { hasStaffPermission, type Principal, type Role, type StaffPermission } from '@/lib/api/permissions';
import { serverSupabase } from '@/lib/supabase/server';

export async function getCurrentPrincipal(): Promise<Principal | null> {
  try {
    const sb = serverSupabase();
    const { data } = await sb.auth.getUser();                     // validates the session with Supabase Auth
    if (!data.user) return null;
    const principal = await loadPrincipal(data.user);
    const { data: s } = await sb.auth.getSession();               // safe to read claims now: the user was just validated
    if (s.session) principal.aal = aalFromToken(s.session.access_token);
    return principal;
  } catch {
    return null;
  }
}

export async function requirePrincipal(role?: Role): Promise<Principal> {
  const p = await getCurrentPrincipal();
  if (!p) redirect('/login');
  if (role && !p.roles.includes(role)) redirect('/dashboard');
  return p;
}

export const homeFor = (p: Principal) => (p.roles.includes('admin') || p.roles.includes('staff') ? '/staff/verifications' : p.roles.includes('employer') ? '/dashboard/employer' : p.roles.includes('freelancer') ? '/dashboard/freelancer' : '/');

/** Reviewer pages: staff/admin with the permission AND a second factor, else they are sent to sign in or to set up 2FA. */
export async function requireReviewer(perm: StaffPermission = 'review_verification'): Promise<Principal> {
  const p = await getCurrentPrincipal();
  if (!p || !hasStaffPermission(p, perm)) redirect('/staff/login?error=forbidden');
  if (p.aal !== 'aal2') redirect('/staff/security');
  return p;
}
