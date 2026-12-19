import { createClient } from '@supabase/supabase-js';
import { serverEnv } from '@/lib/env';

/**
 * Next.js caches fetch() responses by default, which would serve stale job and freelancer lists.
 * Every Supabase call must bypass that cache.
 */
const noStoreFetch: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });

/** Service-role client. Bypasses RLS: server-side use only, never expose or pass to the browser. */
export function adminClient() {
  const env = serverEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: noStoreFetch }
  });
}

/** Client scoped to a caller's JWT, so Postgres RLS applies as that user. */
export function userClient(accessToken: string) {
  const env = serverEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` }, fetch: noStoreFetch }
  });
}

/** Anon-key client with no session. Used for sign-up, sign-in, refresh and token validation. */
export function anonClient() {
  const env = serverEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: noStoreFetch }
  });
}

export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${serverEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${path}`;
}
