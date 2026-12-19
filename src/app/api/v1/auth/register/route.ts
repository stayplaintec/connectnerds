import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { serverEnv } from '@/lib/env';
import { anonClient } from '@/lib/supabase/admin';
import { registerInput } from '@/lib/validators/user';

export const dynamic = 'force-dynamic';

export const POST = route('public', async ({ req }) => {
  const input = await readJson(req, registerInput);
  const { error } = await anonClient().auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${serverEnv().NEXT_PUBLIC_APP_URL}/auth/callback`,
      // Only these three fields are read by the signup trigger. Roles are derived there, never from the client.
      data: { full_name: input.full_name, country_code: input.country_code, account_type: input.account_type }
    }
  });
  if (error) {
    if (/password/i.test(error.message)) throw new ApiError('validation_error', 'Choose a stronger password.', [{ path: 'password', message: error.message }]);
    if (error.status === 429) throw new ApiError('rate_limited', 'Too many attempts. Wait a few minutes and try again.');
    throw new ApiError('internal_error', 'We could not create your account. Try again.');
  }
  // Same response whether or not the email already exists, so accounts cannot be enumerated.
  return ok({ email_confirmation_required: true, message: 'Check your email to confirm your account.' }, undefined, { status: 201 });
});
