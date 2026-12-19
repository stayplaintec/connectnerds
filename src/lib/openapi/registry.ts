import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from './zod';
import { envelope, errorResponse } from '@/lib/validators/common';
import { appConfig, categoryItem, meResponse } from '@/lib/validators/user';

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

export function buildOpenApiDocument() {
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: { title: 'ConnectNerds API', version: '1.0.0', description: 'Versioned REST API for web, Android and iOS clients. Fixed-price USD only.' },
    servers: [{ url: '/' }]
  });
}
