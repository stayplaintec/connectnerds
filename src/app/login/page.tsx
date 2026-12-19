import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/site/shell';
import { LoginForm } from '@/components/forms/login-form';
import { getCurrentPrincipal, homeFor } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: { next?: string; error?: string } }) {
  const p = await getCurrentPrincipal();
  if (p) redirect(homeFor(p));
  return (
    <Shell narrow>
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className="font-display text-3xl font-bold text-primary">Sign in</h1>
        <LoginForm next={searchParams.next} notice={searchParams.error === 'confirm' ? 'That confirmation link is invalid or has expired. Sign in, or register again.' : undefined} />
        <p className="text-sm text-muted-foreground">New here? <Link href="/register" className="text-primary underline underline-offset-4">Create an account</Link></p>
      </div>
    </Shell>
  );
}
