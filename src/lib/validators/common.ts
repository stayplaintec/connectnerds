import { z } from '@/lib/openapi/zod';

export const uuid = z.string().uuid();

export const errorResponse = z
  .object({
    error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() })
  })
  .openapi('ErrorResponse');

export const envelope = <T extends z.ZodTypeAny>(data: T, name: string) =>
  z.object({ data, meta: z.object({ next_cursor: z.string().nullable().optional() }).optional() }).openapi(name);

export const SUPPORTED_ACCOUNT_TYPES = ['employer', 'freelancer'] as const;
export const accountTypeSchema = z.enum(SUPPORTED_ACCOUNT_TYPES).openapi('AccountType');

/** Local currencies are enabled per Decision D3 only after provider verification. Phase 1 ships config only. */
export const CANDIDATE_LOCAL_CURRENCIES = ['GHS', 'NGN', 'KES', 'ZAR', 'UGX', 'RWF'] as const;
