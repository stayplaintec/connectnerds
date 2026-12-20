import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/forms/login-form';
import { getCurrentPrincipal } from '@/lib/auth/session';

export const metadata = { title: 'Staff sign in' };

export default async function StaffLogin({ searchParams }: { searchParams: { error?: string; next?: string } }) {
  const p = await getCurrentPrincipal();
  if (p && (p.roles.includes('staff') || p.roles.includes('admin'))) redirect('/staff/verifications');
  return (
    <main className="mx-auto max-w-sm space-y-6 px-5 py-16">
      <h1 className="font-display text-3xl font-bold text-primary">Staff sign in</h1>
      <p className="text-sm text-muted-foreground">Authorised staff and administrators only. A second factor is required to review verifications.</p>
      <LoginForm home="/staff/verifications" allowedPrefix="/staff" next={searchParams.next}
        notice={searchParams.error === 'forbidden' ? 'This account does not have access to the staff area.' : undefined} />
    </main>
  );
}
