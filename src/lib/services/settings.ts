import { adminClient } from '@/lib/supabase/admin';

export interface PublicSettings {
  commissionPercent: number;
  activationFeeUsdCents: number;
  bytesPackBytes: number;
  bytesPackPriceUsdCents: number;
  verificationVideoSeconds: number;
  minWithdrawalUsdCents: number;
}

const DEFAULTS: PublicSettings = {
  commissionPercent: 20, activationFeeUsdCents: 1000, bytesPackBytes: 50, bytesPackPriceUsdCents: 1000,
  verificationVideoSeconds: 20, minWithdrawalUsdCents: 1000
};

/** Reads admin-managed settings from cms_settings; falls back to documented defaults if the table is unreachable. */
export async function getPublicSettings(): Promise<PublicSettings> {
  try {
    const { data } = await adminClient().from('cms_settings').select('key,value').in('key', ['commission', 'activation_fee', 'bytes_rules', 'limits']);
    const m = Object.fromEntries((data ?? []).map((r) => [r.key, r.value as Record<string, number>]));
    return {
      commissionPercent: m.commission?.percent ?? DEFAULTS.commissionPercent,
      activationFeeUsdCents: m.activation_fee?.usd_cents ?? DEFAULTS.activationFeeUsdCents,
      bytesPackBytes: m.bytes_rules?.pack_bytes ?? DEFAULTS.bytesPackBytes,
      bytesPackPriceUsdCents: m.bytes_rules?.pack_price_usd_cents ?? DEFAULTS.bytesPackPriceUsdCents,
      verificationVideoSeconds: m.limits?.verification_video_seconds ?? DEFAULTS.verificationVideoSeconds,
      minWithdrawalUsdCents: m.limits?.min_withdrawal_usd_cents ?? DEFAULTS.minWithdrawalUsdCents
    };
  } catch {
    return DEFAULTS;
  }
}
