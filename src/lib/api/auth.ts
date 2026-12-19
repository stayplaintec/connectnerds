import { ApiError } from './errors';
import { adminClient } from '@/lib/supabase/admin';
import { ROLES, STAFF_PERMISSIONS, type Principal, type Role, type StaffPermission } from './permissions';

export function bearerToken(req: Request): string | null {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m?.[1] ?? null;
}

/**
 * Stateless auth for web and future mobile clients: Supabase JWT in `Authorization: Bearer`.
 * The token is validated by Supabase Auth; roles and permissions are loaded from the DB,
 * never taken from the request (Rule 2).
 */
export async function authenticate(req: Request): Promise<{ principal: Principal; token: string }> {
  const token = bearerToken(req);
  if (!token) throw new ApiError('unauthenticated', 'Sign in to continue.');

  const db = adminClient();
  const { data: userData, error } = await db.auth.getUser(token);
  if (error || !userData.user) throw new ApiError('unauthenticated', 'Your session has expired. Sign in again.');
  const user = userData.user;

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

  return { principal: { id: user.id, email: user.email ?? null, roles, staffPermissions }, token };
}
