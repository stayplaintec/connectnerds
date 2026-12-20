import { ApiError } from './errors';
import { adminClient, anonClient } from '@/lib/supabase/admin';
import { ROLES, STAFF_PERMISSIONS, type Principal, type Role, type StaffPermission } from './permissions';

export function bearerToken(req: Request): string | null {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m?.[1] ?? null;
}

/** Reads the `aal` claim from a token that Supabase Auth has ALREADY validated. Never call this on an unvalidated token. */
export function aalFromToken(token: string): 'aal1' | 'aal2' {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return payload.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch { return 'aal1'; }
}

/** Loads roles and staff permissions from the DB for an already-validated Supabase user. Never trusts the client. */
export async function loadPrincipal(user: { id: string; email?: string | null }): Promise<Principal> {
  const db = adminClient();
  const [{ data: roleRows }, { data: profile }, { data: staff }] = await Promise.all([
    db.from('user_roles').select('role').eq('user_id', user.id),
    db.from('profiles').select('account_status').eq('id', user.id).maybeSingle(),
    db.from('staff_profiles').select('permissions').eq('user_id', user.id).maybeSingle()
  ]);
  if (profile?.account_status === 'suspended') throw new ApiError('forbidden', 'This account is suspended. Contact support.');

  const roles = (roleRows ?? []).map((r) => r.role as string).filter((r): r is Role => (ROLES as readonly string[]).includes(r));
  const staffPermissions = ((staff?.permissions as string[] | null) ?? []).filter((p): p is StaffPermission =>
    (STAFF_PERMISSIONS as readonly string[]).includes(p)
  );
  return { id: user.id, email: user.email ?? null, roles, staffPermissions };
}

/**
 * Stateless auth for web and mobile: Supabase JWT in `Authorization: Bearer`.
 * The token is validated by Supabase Auth; roles come from the DB (Rule 2).
 */
export async function authenticate(req: Request): Promise<{ principal: Principal; token: string }> {
  const token = bearerToken(req);
  if (!token) throw new ApiError('unauthenticated', 'Sign in to continue.');
  const { data, error } = await anonClient().auth.getUser(token);
  if (error || !data.user) throw new ApiError('unauthenticated', 'Your session has expired. Sign in again.');
  const principal = await loadPrincipal(data.user);
  principal.aal = aalFromToken(token);
  return { principal, token };
}
