import { redirect } from 'next/navigation';
import { PayPanel } from '@/components/forms/pay-panel';
import { requirePrincipal } from '@/lib/auth/session';
import { formatUsd } from '@/lib/money';
import { getOwnProfile } from '@/lib/services/profiles';
import { getPublicSettings } from '@/lib/services/settings';

export const metadata = { title: 'Activate your account' };

export default async function ActivatePage() {
  const p = await requirePrincipal();
  if (!p.roles.includes('employer') && !p.roles.includes('freelancer')) redirect('/staff/verifications');
  const [me, s] = await Promise.all([getOwnProfile(p), getPublicSettings()]);
  if (me.verification_status !== 'unpaid' && me.verification_status !== 'pending_payment') redirect('/dashboard/verification');
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-display text-3xl font-bold text-primary">Activate your account</h1>
      <p className="text-muted-foreground">A one-time {formatUsd(s.activationFeeUsdCents)} fee covers identity checks and keeps the marketplace free of fake accounts. It is non-refundable.</p>
      <PayPanel purpose="activation" label="Pay and activate" />
    </div>
  );
}
