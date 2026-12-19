import type { z } from 'zod';
import { ApiError } from './errors';

export async function readJson<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new ApiError('validation_error', 'Send a valid JSON body.'); }
  return schema.parse(raw);
}

export function parseQuery<S extends z.ZodTypeAny>(req: Request, schema: S): z.infer<S> {
  const obj = Object.fromEntries(new URL(req.url).searchParams.entries());
  return schema.parse(obj);
}
