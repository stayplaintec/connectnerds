import { z } from '@/lib/openapi/zod';
import { isKnownCountry } from '@/lib/countries';
import { uuid } from './common';

export const experienceLevel = z.enum(['entry', 'intermediate', 'expert']).openapi('ExperienceLevel');
export const jobStatus = z.enum(['draft', 'published', 'paused', 'closed', 'under_review', 'removed']).openapi('JobStatus');
const skill = z.string().trim().min(1).max(40);

export const jobInput = z
  .object({
    title: z.string().trim().min(10).max(120),
    description: z.string().trim().min(50).max(8000),
    category_id: uuid,
    skills: z.array(skill).min(1).max(15).transform((a) => [...new Map(a.map((s) => [s.toLowerCase(), s])).values()]),
    budget_usd_cents: z.number().int().min(500).max(10_000_000),
    experience_level: experienceLevel,
    country_preference: z.string().length(2).toUpperCase().refine(isKnownCountry, 'Unknown country').nullable().optional(),
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    positions: z.number().int().min(1).max(50).default(1),
    publish: z.boolean().default(false)
  })
  .openapi('JobInput');

export const jobUpdateInput = jobInput.partial().extend({ status: z.enum(['published', 'paused', 'closed', 'draft']).optional() }).openapi('JobUpdateInput');

export const jobListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  country: z.string().length(2).toUpperCase().optional(),
  skill: z.string().trim().max(40).optional(),
  level: experienceLevel.optional(),
  sort: z.enum(['newest', 'budget_desc', 'budget_asc', 'deadline']).default('newest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional()
});

export const jobItem = z
  .object({
    id: uuid, title: z.string(), summary: z.string(), budget_usd_cents: z.number().int(), experience_level: experienceLevel,
    country_preference: z.string().nullable(), deadline: z.string().nullable(), positions: z.number().int(),
    status: jobStatus, published_at: z.string().nullable(), created_at: z.string(),
    category: z.object({ id: uuid, slug: z.string(), name: z.string() }).nullable(), skills: z.array(z.string()),
    employer: z.object({ country_code: z.string().nullable(), verified: z.boolean() }).nullable()
  })
  .openapi('Job');

export const jobDetail = jobItem.extend({ description: z.string() }).openapi('JobDetail');
