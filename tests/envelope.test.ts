import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { fail, ok } from '@/lib/api/envelope';
import { ApiError } from '@/lib/api/errors';
import { decodeCursor, encodeCursor } from '@/lib/api/pagination';

describe('response envelope', () => {
  it('wraps data', async () => {
    const res = ok({ a: 1 }, { next_cursor: null });
    expect(await res.json()).toEqual({ data: { a: 1 }, meta: { next_cursor: null } });
  });
  it('maps ApiError to its status and code', async () => {
    const res = fail(new ApiError('forbidden', 'No.'));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('forbidden');
  });
  it('maps Zod errors to 422 with field paths', async () => {
    const r = z.object({ email: z.string().email() }).safeParse({ email: 'x' });
    if (r.success) throw new Error('expected failure');
    const res = fail(r.error);
    expect(res.status).toBe(422);
    expect((await res.json()).error.details[0].path).toBe('email');
  });
  it('hides internal errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fail(new Error('db password is hunter2'));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('hunter2');
  });
  it('round-trips cursors and rejects garbage', () => {
    expect(decodeCursor(encodeCursor({ id: 'x', n: 2 }))).toEqual({ id: 'x', n: 2 });
    expect(() => decodeCursor('%%%')).toThrow(ApiError);
  });
});
