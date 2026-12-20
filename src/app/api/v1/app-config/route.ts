import { ok } from '@/lib/api/envelope';
import { adminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

// Static defaults for now; Phase 7 moves these into the admin-editable CMS. Currencies reflect what is actually enabled for payment.
export const GET = async () => {
  let currencies = ['USD'];
  try {
    const { data } = await adminClient().from('cms_settings').select('value').eq('key', 'payment_currencies').maybeSingle();
    const list = (data?.value as { charge_currencies?: string[] } | null)?.charge_currencies;
    if (list?.length) currencies = list;
  } catch { /* fall back to USD */ }
  return ok({
    api_version: '1', min_app_version: '1.0.0', force_update: false,
    feature_flags: { ai_optimize: false, voice_pitch: false, push_notifications: false },
    supported_currencies: currencies
  });
};
