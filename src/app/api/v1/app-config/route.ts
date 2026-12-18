import { ok } from '@/lib/api/envelope';

export const dynamic = 'force-dynamic';

// Static defaults for Phase 1. Phase 7 moves these into cms_settings (admin-editable, audited).
// Local currencies stay empty until Paystack support is verified per country (Decision D3).
export const GET = async () =>
  ok({
    api_version: '1',
    min_app_version: '1.0.0',
    force_update: false,
    feature_flags: { ai_optimize: false, voice_pitch: false, push_notifications: false },
    supported_currencies: ['USD']
  });
