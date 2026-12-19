import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { anonClient } from '@/lib/supabase/admin';
import { loginInput } from '@/lib/validators/user';

export const dynamic = 'force-dynamic';

export const POST = route('public', async ({ req }) => {
  const input = await readJson(req, loginInput);
  const { data, error } = await anonClient().auth.signInWithPassword(input);
  if (error || !data.session) {
    if (error && /not confirmed/i.test(error.message)) throw new ApiError('forbidden', 'Confirm your email first. Check your inbox for the link.');
    if (error?.status === 429) throw new ApiError('rate_limited', 'Too many attempts. Wait a few minutes and try again.');
    throw new ApiError('unauthenticated', 'Email or password is incorrect.');
  }
  const s = data.session;
  return ok({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at ?? null, token_type: 'bearer' });
});
