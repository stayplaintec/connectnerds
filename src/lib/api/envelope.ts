import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ApiError } from './errors';

export interface Meta { next_cursor?: string | null; [k: string]: unknown }

export function ok<T>(data: T, meta?: Meta, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json({ data, ...(meta ? { meta } : {}) }, { status: init?.status ?? 200, headers: init?.headers });
}

export function fail(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: { code: 'validation_error', message: 'Some fields are invalid.', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } },
      { status: 422 }
    );
  }
  // Never leak internals to the client.
  console.error('[api] unhandled error', err);
  return NextResponse.json({ error: { code: 'internal_error', message: 'Something went wrong on our side. Try again.' } }, { status: 500 });
}
