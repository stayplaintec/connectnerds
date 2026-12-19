import { NextResponse } from 'next/server';
import { buildOpenApiDocument } from '@/lib/openapi/registry';

export const dynamic = 'force-static';
export const GET = () => NextResponse.json(buildOpenApiDocument());
