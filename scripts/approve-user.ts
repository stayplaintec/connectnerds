/**
 * Interim admin tool until the verification queue ships (Phase 3). Marks a user as verified, with an audit entry.
 *   TARGET_EMAIL=person@example.com npm run admin:approve
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Not reachable from the public API.
 */
import { createClient } from '@supabase/supabase-js';

async function main() {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_MANUAL_APPROVE !== 'yes') throw new Error('Dev-only tool. Set ALLOW_MANUAL_APPROVE=yes on a NON-production project. Real approvals go through the staff queue after paid activation.');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, email = process.env.TARGET_EMAIL;
  if (!url || !key || !email) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and TARGET_EMAIL.');
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: list, error } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(error.message);
  const user = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error(`No user with email ${email}`);
  const { error: uErr } = await db.from('profiles').update({ verification_status: 'approved', verified_at: new Date().toISOString() }).eq('id', user.id);
  if (uErr) throw new Error(uErr.message);
  await db.from('audit_logs').insert({ actor_id: null, action: 'verification.manual_approve', target_type: 'user', target_id: user.id, metadata: { via: 'scripts/approve-user.ts' } });
  console.log(`Approved ${email}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
