import { NextResponse, type NextRequest } from 'next/server';
import { readTextLimited, MAX_WEBHOOK_BYTES } from '@/lib/api/body';
import { fail } from '@/lib/api/envelope';
import { handleWebhook } from '@/lib/services/payments';

export const dynamic = 'force-dynamic';

/** Paystack calls this. The signature is computed over the RAW body, so the body is read as text and never re-serialised. */
export async function POST(req: NextRequest) {
  try {
    const raw = await readTextLimited(req, MAX_WEBHOOK_BYTES);
    const { status, body } = await handleWebhook(raw, req.headers.get('x-paystack-signature'));
    return NextResponse.json(status === 200 ? { data: body } : { error: { code: String(body.error), message: 'Rejected.' } }, { status });
  } catch (e) { return fail(e); }   // 5xx makes Paystack retry, which is what we want for transient failures
}
