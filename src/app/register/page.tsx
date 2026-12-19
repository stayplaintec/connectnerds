import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/site/shell';
import { RegisterForm } from '@/components/forms/register-form';
import { getCurrentPrincipal, homeFor } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create account' };

export default async function RegisterPage({ searchParams }: { searchParams: { type?: string } }) {
  const p = await getCurrentPrincipal();
  if (p) redirect(homeFor(p));
  return (
    <Shell narrow>
      <div className="mx-auto max-w-md space-y-6">
        <h1 className="font-display text-3xl font-bold text-primary">Create your account</h1>
        <RegisterForm initialType={searchParams.type === 'freelancer' ? 'freelancer' : 'employer'} />
        <p className="text-sm text-muted-foreground">Already registered? <Link href="/login" className="text-primary underline underline-offset-4">Sign in</Link></p>
      </div>
    </Shell>
  );
}
