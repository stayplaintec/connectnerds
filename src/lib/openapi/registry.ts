import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from './zod';
import { envelope, errorResponse } from '@/lib/validators/common';
import { appConfig, categoryItem, loginInput, meResponse, profileUpdateInput, refreshInput, registerInput } from '@/lib/validators/user';
import { jobDetail, jobInput, jobItem, jobListQuery, jobUpdateInput } from '@/lib/validators/job';

export const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Supabase access token'
});

const errors = {
  401: { description: 'Not signed in', content: { 'application/json': { schema: errorResponse } } },
  403: { description: 'Not allowed', content: { 'application/json': { schema: errorResponse } } },
  500: { description: 'Server error', content: { 'application/json': { schema: errorResponse } } }
};

registry.registerPath({
  method: 'get', path: '/api/v1/health', tags: ['System'], summary: 'Liveness check',
  responses: { 200: { description: 'OK', content: { 'application/json': { schema: envelope(z.object({ status: z.literal('ok'), time: z.string() }), 'HealthResponse') } } } }
});

registry.registerPath({
  method: 'get', path: '/api/v1/app-config', tags: ['System'], summary: 'Mobile/web client configuration',
  responses: { 200: { description: 'Config', content: { 'application/json': { schema: envelope(appConfig, 'AppConfigResponse') } } } }
});

registry.registerPath({
  method: 'get', path: '/api/v1/categories', tags: ['Marketplace'], summary: 'List categories and subcategories',
  responses: { 200: { description: 'Categories', content: { 'application/json': { schema: envelope(z.array(categoryItem), 'CategoriesResponse') } } }, 500: errors[500] }
});

registry.registerPath({
  method: 'get', path: '/api/v1/me', tags: ['Users'], summary: 'Current user, roles and profile',
  security: [{ bearerAuth: [] }],
  responses: { 200: { description: 'Me', content: { 'application/json': { schema: envelope(meResponse, 'MeResponse') } } }, 401: errors[401], 403: errors[403] }
});

const json = (schema: z.ZodTypeAny) => ({ 'application/json': { schema } });
const bearer = [{ bearerAuth: [] }];
const body = (schema: z.ZodTypeAny) => ({ body: { content: json(schema), required: true } });
const idParam = z.object({ id: z.string().uuid() });
const tokens = envelope(z.object({ access_token: z.string(), refresh_token: z.string(), expires_at: z.number().nullable(), token_type: z.literal('bearer') }), 'TokenResponse');

registry.registerPath({ method: 'post', path: '/api/v1/auth/register', tags: ['Auth'], summary: 'Create an employer or freelancer account (email confirmation required)',
  request: body(registerInput), responses: { 201: { description: 'Created', content: json(envelope(z.object({ email_confirmation_required: z.boolean(), message: z.string() }), 'RegisterResponse')) }, 422: { description: 'Invalid input', content: json(errorResponse) } } });
registry.registerPath({ method: 'post', path: '/api/v1/auth/login', tags: ['Auth'], summary: 'Exchange email and password for tokens',
  request: body(loginInput), responses: { 200: { description: 'Tokens', content: json(tokens) }, 401: errors[401] } });
registry.registerPath({ method: 'post', path: '/api/v1/auth/refresh', tags: ['Auth'], summary: 'Refresh an access token',
  request: body(refreshInput), responses: { 200: { description: 'Tokens', content: json(tokens) }, 401: errors[401] } });
registry.registerPath({ method: 'get', path: '/api/v1/users/profile', tags: ['Users'], summary: 'Own full profile', security: bearer,
  responses: { 200: { description: 'Profile', content: json(envelope(z.record(z.unknown()), 'OwnProfileResponse')) }, 401: errors[401] } });
registry.registerPath({ method: 'patch', path: '/api/v1/users/profile', tags: ['Users'], summary: 'Update own profile fields', security: bearer,
  request: body(profileUpdateInput), responses: { 200: { description: 'Updated profile', content: json(envelope(z.record(z.unknown()), 'OwnProfileUpdated')) }, 401: errors[401], 403: errors[403], 422: { description: 'Invalid', content: json(errorResponse) } } });
registry.registerPath({ method: 'post', path: '/api/v1/users/avatar', tags: ['Users'], summary: 'Upload avatar (JPG/PNG/WebP, max 5 MB)', security: bearer,
  request: { body: { required: true, content: { 'multipart/form-data': { schema: z.object({ file: z.string().openapi({ format: 'binary' }) }) } } } },
  responses: { 200: { description: 'Avatar URL', content: json(envelope(z.object({ avatar_url: z.string().nullable() }), 'AvatarResponse')) }, 401: errors[401], 422: { description: 'Invalid file', content: json(errorResponse) } } });
registry.registerPath({ method: 'get', path: '/api/v1/freelancers', tags: ['Freelancers'], summary: 'Search verified freelancers',
  request: { query: z.object({ q: z.string().optional(), country: z.string().optional(), skill: z.string().optional(), limit: z.number().optional(), cursor: z.string().optional() }) },
  responses: { 200: { description: 'Freelancers', content: json(envelope(z.array(z.record(z.unknown())), 'FreelancerList')) } } });
registry.registerPath({ method: 'get', path: '/api/v1/freelancers/{id}', tags: ['Freelancers'], summary: 'Public freelancer profile', request: { params: idParam },
  responses: { 200: { description: 'Profile', content: json(envelope(z.record(z.unknown()), 'FreelancerProfile')) }, 404: { description: 'Not found', content: json(errorResponse) } } });
registry.registerPath({ method: 'get', path: '/api/v1/jobs', tags: ['Jobs'], summary: 'Browse and search published jobs', request: { query: jobListQuery },
  responses: { 200: { description: 'Jobs', content: json(envelope(z.array(jobItem), 'JobList')) } } });
registry.registerPath({ method: 'post', path: '/api/v1/jobs', tags: ['Jobs'], summary: 'Create a fixed-price job (draft or publish)', security: bearer, request: body(jobInput),
  responses: { 201: { description: 'Created', content: json(envelope(jobDetail, 'JobCreated')) }, 403: errors[403], 422: { description: 'Invalid', content: json(errorResponse) } } });
registry.registerPath({ method: 'get', path: '/api/v1/jobs/matched', tags: ['Jobs'], summary: 'Jobs matching the freelancer\'s skills', security: bearer, request: { query: jobListQuery },
  responses: { 200: { description: 'Jobs', content: json(envelope(z.array(jobItem), 'MatchedJobList')) }, 403: errors[403] } });
registry.registerPath({ method: 'get', path: '/api/v1/jobs/{id}', tags: ['Jobs'], summary: 'Job detail (owner/moderators can see non-published)', request: { params: idParam },
  responses: { 200: { description: 'Job', content: json(envelope(jobDetail, 'JobDetailResponse')) }, 404: { description: 'Not found', content: json(errorResponse) } } });
registry.registerPath({ method: 'patch', path: '/api/v1/jobs/{id}', tags: ['Jobs'], summary: 'Edit a job or change its status (owner only)', security: bearer,
  request: { params: idParam, ...body(jobUpdateInput) }, responses: { 200: { description: 'Updated', content: json(envelope(jobDetail, 'JobUpdated')) }, 403: errors[403], 404: { description: 'Not found', content: json(errorResponse) }, 409: { description: 'Invalid transition', content: json(errorResponse) } } });
registry.registerPath({ method: 'get', path: '/api/v1/employers/jobs', tags: ['Jobs'], summary: 'Employer\'s own jobs', security: bearer,
  responses: { 200: { description: 'Jobs', content: json(envelope(z.array(jobItem), 'EmployerJobList')) }, 403: errors[403] } });

export function buildOpenApiDocument() {
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'ConnectNerds API', version: '1.0.0', description: 'Versioned REST API for web, Android and iOS clients. Fixed-price USD only.' },
    servers: [{ url: '/' }]
  });
}
