import { writeFileSync, mkdirSync } from 'node:fs';
import { buildOpenApiDocument } from '../src/lib/openapi/registry';

mkdirSync('docs', { recursive: true });
writeFileSync('docs/openapi.json', JSON.stringify(buildOpenApiDocument(), null, 2));
console.log('Wrote docs/openapi.json');
