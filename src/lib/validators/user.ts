import { z } from '@/lib/openapi/zod';
import { accountTypeSchema, uuid } from './common';
import { isAfrican, isKnownCountry } from '@/lib/countries';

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
  .superRefine((v, ctx) => {
    if (!isKnownCountry(v.country_code)) ctx.addIssue({ code: 'custom', path: ['country_code'], message: 'Choose a country from the list.' });
    else if (v.account_type === 'freelancer' && !isAfrican(v.country_code))
      ctx.addIssue({ code: 'custom', path: ['country_code'], message: 'Freelancers must be based in an African country.' });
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

export const profileUpdateInput = z
  .object({
    full_name: z.string().trim().min(2).max(120).optional(),
    // freelancer
    title: z.string().trim().max(100).optional(),
    bio: z.string().trim().max(2000).optional(),
    timezone: z.string().trim().max(60).optional(),
    experience_level: z.enum(['entry', 'intermediate', 'expert']).optional(),
    is_available: z.boolean().optional(),
    skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    // employer
    company_name: z.string().trim().max(120).optional(),
    website: z.string().trim().url().max(200).refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) link').optional().or(z.literal('')),
    about: z.string().trim().max(2000).optional()
  })
  .strict()
  .openapi('ProfileUpdateInput');

export const loginInput = z.object({ email: z.string().email(), password: z.string().min(1).max(128) }).openapi('LoginInput');
export const refreshInput = z.object({ refresh_token: z.string().min(10).max(2000) }).openapi('RefreshInput');
