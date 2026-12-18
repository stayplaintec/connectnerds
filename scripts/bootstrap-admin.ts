/**
 * Secure first-admin bootstrap. Run on a trusted machine with the service-role key in the environment:
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='long-passphrase' npm run admin:bootstrap
 * Admins are never creatable through the public API.
 */
import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!url || !key || !email || !password) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL and ADMIN_PASSWORD.');
  if (password.length < 14) throw new Error('ADMIN_PASSWORD must be at least 14 characters.');

  const db = createClient(url, key, { auth: { persistSession: false } });
  const { count } = await db.from('user_roles').select('*', { count: 'exact', head: true }).eq('role', 'admin');
  if ((count ?? 0) > 0) throw new Error('An admin already exists. Create further admins from the admin portal.');

  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: 'Platform Admin' } });
  if (error || !data.user) throw new Error(error?.message ?? 'Could not create admin user');

  const { error: roleErr } = await db.from('user_roles').insert({ user_id: data.user.id, role: 'admin' });
  if (roleErr) throw new Error(roleErr.message);
  await db.from('audit_logs').insert({ actor_id: null, action: 'admin.bootstrap', target_type: 'user', target_id: data.user.id });
  console.log(`Admin created: ${email}. Enable 2FA before use (Phase 7 enforces it).`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
