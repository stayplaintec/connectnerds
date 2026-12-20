import { redirect } from 'next/navigation';
import { MfaSetup } from '@/components/forms/mfa-setup';
import { getCurrentPrincipal } from '@/lib/auth/session';

export const metadata = { title: 'Two-factor authentication' };

export default async function Security() {
  const p = await getCurrentPrincipal();
  if (!p || !(p.roles.includes('staff') || p.roles.includes('admin'))) redirect('/staff/login?error=forbidden');
  if (p.aal === 'aal2') redirect('/staff/verifications');
  return (
    <main className="mx-auto max-w-sm space-y-6 px-5 py-16">
      <h1 className="font-display text-3xl font-bold text-primary">Two-factor authentication</h1>
      <p className="text-sm text-muted-foreground">Reviewing identity videos requires a second factor. This protects people&apos;s personal data.</p>
      <MfaSetup />
    </main>
  );
}
