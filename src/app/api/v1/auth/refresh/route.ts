import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { anonClient } from '@/lib/supabase/admin';
import { refreshInput } from '@/lib/validators/user';

export const dynamic = 'force-dynamic';

export const POST = route('public', async ({ req }) => {
  const { refresh_token } = await readJson(req, refreshInput);
  const { data, error } = await anonClient().auth.refreshSession({ refresh_token });
  if (error || !data.session) throw new ApiError('unauthenticated', 'Your session has expired. Sign in again.');
  const s = data.session;
  return ok({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at ?? null, token_type: 'bearer' });
});
