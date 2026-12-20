/**
 * Creates a staff member (admins only create staff; this runs on a trusted machine with the service-role key).
 *   STAFF_EMAIL=reviewer@example.com STAFF_PASSWORD='long-passphrase' STAFF_PERMISSIONS=review_verification,view_users npm run staff:create
 * Allowed permissions: view_users, review_verification, moderate_jobs, suspend_users, message_users, view_reports.
 * The reviewer must enrol an authenticator app (2FA) at /staff/security before opening the queue.
 */
import { createClient } from '@supabase/supabase-js';

const ALLOWED = ['view_users', 'review_verification', 'moderate_jobs', 'suspend_users', 'message_users', 'view_reports'];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const email = process.env.STAFF_EMAIL, password = process.env.STAFF_PASSWORD;
  const perms = (process.env.STAFF_PERMISSIONS ?? 'review_verification').split(',').map((s) => s.trim()).filter(Boolean);
  if (!url || !key || !email || !password) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STAFF_EMAIL and STAFF_PASSWORD.');
  if (password.length < 14) throw new Error('STAFF_PASSWORD must be at least 14 characters.');
  const bad = perms.filter((p) => !ALLOWED.includes(p)); if (bad.length) throw new Error(`Unknown permissions: ${bad.join(', ')}`);

  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: email.split('@')[0] } });
  if (error || !data.user) throw new Error(error?.message ?? 'Could not create the user');
  const id = data.user.id;
  const { error: rErr } = await db.from('user_roles').insert({ user_id: id, role: 'staff' }); if (rErr) throw new Error(rErr.message);
  const { error: sErr } = await db.from('staff_profiles').insert({ user_id: id, display_name: email.split('@')[0], permissions: perms }); if (sErr) throw new Error(sErr.message);
  await db.from('audit_logs').insert({ actor_id: null, action: 'staff.create', target_type: 'user', target_id: id, metadata: { permissions: perms, via: 'scripts/create-staff.ts' } });
  console.log(`Staff created: ${email} (${perms.join(', ')}). Next: sign in at /staff/login and enrol 2FA.`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
