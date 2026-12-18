import { z } from '@/lib/openapi/zod';
import { accountTypeSchema, uuid } from './common';

export const verificationStatus = z
  .enum(['unpaid', 'pending_payment', 'awaiting_verification', 'pending_verification', 'resubmission_requested', 'approved', 'rejected'])
  .openapi('VerificationStatus');

export const accountStatus = z.enum(['active', 'suspended', 'deleted']).openapi('AccountStatus');

export const registerInput = z
  .object({
    full_name: z.string().trim().min(2).max(120),
    email: z.string().email().max(254),
    password: z.string().min(10).max(128),
    country_code: z.string().length(2).toUpperCase(),
    account_type: accountTypeSchema
  })
  .openapi('RegisterInput');

export const meResponse = z
  .object({
    id: uuid,
    email: z.string().email().nullable(),
    roles: z.array(z.enum(['employer', 'freelancer', 'staff', 'admin'])),
    profile: z
      .object({
        full_name: z.string().nullable(),
        country_code: z.string().nullable(),
        account_type: accountTypeSchema.nullable(),
        verification_status: verificationStatus,
        account_status: accountStatus,
        avatar_path: z.string().nullable()
      })
      .nullable()
  })
  .openapi('Me');

export const categoryItem = z
  .object({ id: uuid, parent_id: uuid.nullable(), slug: z.string(), name: z.string(), sort_order: z.number().int() })
  .openapi('Category');

export const appConfig = z
  .object({
    api_version: z.string(),
    min_app_version: z.string(),
    force_update: z.boolean(),
    feature_flags: z.record(z.boolean()),
    supported_currencies: z.array(z.string())
  })
  .openapi('AppConfig');
