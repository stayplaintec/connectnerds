import { z } from 'zod';
import { ApiError } from './errors';

export const paginationQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional()
});

/** Opaque cursor: base64url(JSON). Clients must treat it as a black box. */
export function encodeCursor(payload: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}
export function decodeCursor(cursor: string): Record<string, string | number> {
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (v && typeof v === 'object') return v;
  } catch { /* fallthrough */ }
  throw new ApiError('validation_error', 'Invalid cursor.');
}
