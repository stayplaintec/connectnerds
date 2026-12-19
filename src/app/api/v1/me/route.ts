import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { adminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const GET = route('authenticated', async ({ principal }) => {
  const { data: profile } = await adminClient()
    .from('profiles')
    .select('full_name,country_code,account_type,verification_status,account_status,avatar_path')
    .eq('id', principal.id)
    .maybeSingle();
  return ok({ id: principal.id, email: principal.email, roles: principal.roles, profile: profile ?? null });
});
