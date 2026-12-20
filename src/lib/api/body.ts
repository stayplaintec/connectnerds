import type { z } from 'zod';
import { ApiError } from './errors';

export const MAX_JSON_BYTES = 256 * 1024;       // every JSON endpoint in this API takes small bodies
export const MAX_WEBHOOK_BYTES = 1024 * 1024;

/**
 * Reads a request body as text but stops as soon as it exceeds `max` bytes, so an oversized or endless body cannot
 * exhaust memory (also limits the cost of schema validation on huge arrays).
 */
export async function readTextLimited(req: Request, max: number): Promise<string> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) throw new ApiError('payload_too_large', 'The request is too large.');
  if (!req.body) return '';
  const reader = req.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); throw new ApiError('payload_too_large', 'The request is too large.'); }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function readJson<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  const text = await readTextLimited(req, MAX_JSON_BYTES);
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new ApiError('validation_error', 'Send a valid JSON body.'); }
  return schema.parse(raw);
}

export function parseQuery<S extends z.ZodTypeAny>(req: Request, schema: S): z.infer<S> {
  const obj = Object.fromEntries(new URL(req.url).searchParams.entries());
  return schema.parse(obj);
}
