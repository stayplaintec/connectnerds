import Link from 'next/link';
import { Avatar } from '@/components/avatar';
import { SignOutButton } from '@/components/forms/sign-out-button';
import { requirePrincipal } from '@/lib/auth/session';
import { getOwnProfile } from '@/lib/services/profiles';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const p = await requirePrincipal();
  const me = await getOwnProfile(p).catch(() => null);
  const employer = p.roles.includes('employer');
  const verified = me?.verification_status === 'approved';
  const nav: [string, string][] = [
    ['Overview', employer ? '/dashboard/employer' : '/dashboard/freelancer'],
    ...(employer ? [['Post a job', '/dashboard/jobs/new'] as [string, string]] : []),
    ...(verified ? [] : [['Verification', '/dashboard/verification'] as [string, string]]),
    ['Bytes', '/dashboard/bytes'], ['Profile', '/dashboard/profile']
  ];
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
          <Link href="/" className="font-display text-xl font-bold text-primary">ConnectNerds</Link>
          <div className="flex items-center gap-2 sm:order-3"><Avatar name={me?.full_name} src={me?.avatar_url} size={32} /><SignOutButton /></div>
          <nav aria-label="Dashboard" className="order-last -mx-5 flex w-[calc(100%+2.5rem)] gap-5 overflow-x-auto px-5 text-sm sm:order-2 sm:mx-0 sm:w-auto sm:px-0">
            {nav.map(([l, h]) => <Link key={h} href={h} className="whitespace-nowrap py-2 hover:text-primary">{l}</Link>)}
            <Link href="/jobs" className="whitespace-nowrap py-2 hover:text-primary">Browse jobs</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
