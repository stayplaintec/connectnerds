'use client';
import { browserSupabase } from '@/lib/supabase/browser';

export class ApiClientError extends Error {
  constructor(public code: string, message: string, public details?: { path: string; message: string }[]) { super(message); }
}

/** Calls our own /api/v1 with the Supabase access token as a Bearer token: the web app is just another API client. */
export async function apiFetch<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const { data: s } = await browserSupabase().auth.getSession();
  const headers = new Headers(init.headers);
  if (s.session) headers.set('Authorization', `Bearer ${s.session.access_token}`);
  let body = init.body;
  if (init.json !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(init.json); }
  const res = await fetch(`/api/v1${path}`, { ...init, headers, body });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const e = payload?.error;
    throw new ApiClientError(e?.code ?? 'internal_error', e?.message ?? 'Something went wrong. Try again.', Array.isArray(e?.details) ? e.details : undefined);
  }
  return payload;
}
