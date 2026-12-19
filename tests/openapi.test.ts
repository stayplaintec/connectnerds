import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '@/lib/openapi/registry';

describe('OpenAPI', () => {
  const doc = buildOpenApiDocument();
  it('is OpenAPI 3.1 and lists the Phase 1 endpoints', () => {
    expect(doc.openapi).toBe('3.1.0');
    for (const p of ['/api/v1/health', '/api/v1/app-config', '/api/v1/categories', '/api/v1/me']) {
      expect(doc.paths).toHaveProperty([p]);
    }
  });
  it('declares bearer auth on /me', () => {
    expect(doc.paths?.['/api/v1/me']?.get?.security).toEqual([{ bearerAuth: [] }]);
  });
});
