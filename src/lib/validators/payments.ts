import { z } from '@/lib/openapi/zod';
import { paginationQuery } from '@/lib/api/pagination';

export const purposeSchema = z.enum(['activation', 'bytes_purchase']).openapi('PaymentPurpose');
export const quoteQuery = z.object({ purpose: purposeSchema });
export const initializeInput = z.object({ purpose: purposeSchema, rate_cached_at: z.string().datetime({ offset: true }).optional() }).strict().openapi('InitializePaymentInput');
export const referenceParam = z.string().regex(/^cn_(act|byt)_[0-9a-f]{32}$/);
export const txQuery = paginationQuery;

export const uploadUrlInput = z.object({ content_type: z.string().max(100), size: z.number().int().min(1) }).strict().openapi('VerificationUploadUrlInput');
export const submitInput = z.object({ path: z.string().min(10).max(200), consent: z.boolean() }).strict().openapi('VerificationSubmitInput');

export const queueQuery = z.object({
  status: z.enum(['pending_verification', 'approved', 'rejected', 'resubmission_requested']).default('pending_verification'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional()
});
export const decisionInput = z.object({
  decision: z.enum(['approve', 'reject', 'request_resubmission', 'suspend', 'reinstate']),
  note: z.string().trim().max(1000).optional()
}).strict().openapi('VerificationDecisionInput');
