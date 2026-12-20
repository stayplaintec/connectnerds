import Link from 'next/link';
import { JobActions } from '@/components/forms/job-actions';
import { RecentUpdates } from '@/components/site/recent-updates';
import { VerificationBanner } from '@/components/site/verification-banner';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { requirePrincipal } from '@/lib/auth/session';
import { formatUsd } from '@/lib/money';
import { listEmployerJobs } from '@/lib/services/jobs';
import { getOwnProfile } from '@/lib/services/profiles';

export const metadata = { title: 'Employer dashboard' };
const tone = { published: 'success', draft: 'outline', paused: 'warning', closed: 'outline', under_review: 'warning', removed: 'destructive' } as const;

export default async function EmployerDashboard() {
  const p = await requirePrincipal('employer');
  const [me, jobs] = await Promise.all([getOwnProfile(p), listEmployerJobs(p.id)]);
  const count = (s: string) => jobs.filter((j) => j.status === s).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold text-primary">Hello, {me.full_name?.split(' ')[0] ?? 'there'}</h1>
        <Link href="/dashboard/jobs/new" className={buttonVariants({ variant: 'secondary' })}>Post a job</Link>
      </div>
      <VerificationBanner status={me.verification_status} />
      <RecentUpdates userId={p.id} />
      <dl className="grid gap-4 sm:grid-cols-3">
        {[['Published', count('published')], ['Drafts', count('draft')], ['Paused or closed', count('paused') + count('closed')]].map(([k, v]) => (
          <div key={k} className="rounded-lg border bg-card p-5"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-display text-3xl font-bold">{v}</dd></div>
        ))}
      </dl>
      <section aria-labelledby="myjobs">
        <h2 id="myjobs" className="font-display text-xl font-semibold">Your jobs</h2>
        <div className="mt-3 space-y-3">
          {jobs.length === 0 && <div className="rounded-lg border border-dashed bg-card p-10 text-center"><p className="font-medium">You have not posted a job yet.</p><p className="mt-1 text-sm text-muted-foreground">Describe the work and set a fixed USD price.</p><Link href="/dashboard/jobs/new" className={buttonVariants({ size: 'sm' }) + ' mt-4'}>Post your first job</Link></div>}
          {jobs.map((j) => (
            <article key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
              <div className="min-w-0 space-y-1">
                <Link href={`/jobs/${j.id}`} className="font-display font-semibold hover:text-primary">{j.title}</Link>
                <p className="text-sm text-muted-foreground">{formatUsd(j.budget_usd_cents)} · Fixed price</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant={tone[j.status as keyof typeof tone]}>{j.status.replace('_', ' ')}</Badge>
                <Link href={`/dashboard/jobs/${j.id}/edit`} className="text-sm text-primary underline underline-offset-4">Edit</Link>
                <JobActions id={j.id} status={j.status} />
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
