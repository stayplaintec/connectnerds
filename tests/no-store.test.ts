import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Supabase clients never use the Next.js fetch cache (regression: stale public lists)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('adminClient, anonClient and userClient send cache: "no-store"', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:9';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc';
    const spy = vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', spy);
    const { adminClient, anonClient, userClient } = await import('@/lib/supabase/admin');
    for (const c of [adminClient(), anonClient(), userClient('tok')]) await c.from('jobs').select('id');
    expect(spy).toHaveBeenCalledTimes(3);
    for (const call of spy.mock.calls as unknown[][]) expect((call[1] as RequestInit).cache).toBe('no-store');
  });
});
