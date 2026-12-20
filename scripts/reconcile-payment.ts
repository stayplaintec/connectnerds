/**
 * Asks the payment provider what really happened to a payment and applies it (same checks as the webhook).
 * Use when a webhook was missed. Phase 8 adds a scheduled job that does this automatically.
 *   PAYMENT_REFERENCE=cn_act_... npm run payments:reconcile
 * Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_ANON_KEY and PAYSTACK_SECRET_KEY.
 */
import { reconcilePayment } from '../src/lib/services/payments';

const ref = process.env.PAYMENT_REFERENCE;
if (!ref) { console.error('Set PAYMENT_REFERENCE.'); process.exit(1); }
reconcilePayment(ref).then((r) => console.log(JSON.stringify(r))).catch((e) => { console.error(e.message); process.exit(1); });
