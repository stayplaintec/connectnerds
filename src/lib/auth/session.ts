import { redirect } from 'next/navigation';
import { loadPrincipal } from '@/lib/api/auth';
import type { Principal, Role } from '@/lib/api/permissions';
import { serverSupabase } from '@/lib/supabase/server';

export async function getCurrentPrincipal(): Promise<Principal | null> {
  try {
    const { data } = await serverSupabase().auth.getUser();
    return data.user ? await loadPrincipal(data.user) : null;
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

export const homeFor = (p: Principal) => (p.roles.includes('employer') ? '/dashboard/employer' : p.roles.includes('freelancer') ? '/dashboard/freelancer' : '/');
