import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api/errors';

let impl: (r: Request) => Promise<unknown> = async () => { throw new Error('unset'); };
let authCalls = 0;
const authenticate = { mockReset() { authCalls = 0; impl = async () => { throw new Error('unset'); }; }, mockResolvedValue(v: unknown) { impl = async () => v; }, mockImplementation(f: (r: Request) => Promise<unknown>) { impl = f; } };
vi.mock('@/lib/api/auth', () => ({ authenticate: (r: Request) => { authCalls++; return impl(r); }, bearerToken: (r: Request) => (r.headers.get('authorization')?.replace(/^Bearer /i, '') ?? null) }));
import { route } from '@/lib/api/handler';

const req = (headers: Record<string, string> = {}) => new Request('http://x/api', { headers }) as unknown as NextRequest;
const principal = (roles: string[]) => ({ principal: { id: 'u1', email: null, roles, staffPermissions: [] }, token: 't' });

beforeEach(() => authenticate.mockReset());

describe('route() access control', () => {
  it('public routes never authenticate', async () => {
    const res = await route('public', async ({ principal }) => Response.json({ p: principal }))(req());
    expect(authCalls).toBe(0);
    expect((await res.json()).p).toBeNull();
  });
  it('authenticated routes return 401 without a valid token', async () => {
    authenticate.mockImplementation(async () => { throw new ApiError('unauthenticated', 'Sign in.'); });
    const res = await route('authenticated', async () => Response.json({}))(req());
    expect(res.status).toBe(401);
  });
  it('role-gated routes return 403 for the wrong role and 200 for the right one', async () => {
    authenticate.mockResolvedValue(principal(['freelancer']));
    const handler = route({ roles: ['employer'] }, async () => Response.json({ ok: true }));
    expect((await handler(req({ authorization: 'Bearer t' }))).status).toBe(403);
    authenticate.mockResolvedValue(principal(['employer']));
    expect((await handler(req({ authorization: 'Bearer t' }))).status).toBe(200);
  });
  it('optional routes allow anonymous callers but identify signed-in ones', async () => {
    const h = route('optional', async ({ principal }) => Response.json({ id: principal?.id ?? null }));
    expect((await (await h(req())).json()).id).toBeNull();
    authenticate.mockResolvedValue(principal(['employer']));
    expect((await (await h(req({ authorization: 'Bearer t' }))).json()).id).toBe('u1');
  });
  it('returns the standard error envelope for unexpected failures without leaking details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await route('public', async () => { throw new Error('secret db url'); })(req());
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});
