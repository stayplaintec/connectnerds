import Link from 'next/link';
import { JobCard } from '@/components/site/job-card';
import { RecentUpdates } from '@/components/site/recent-updates';
import { VerificationBanner } from '@/components/site/verification-banner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { requirePrincipal } from '@/lib/auth/session';
import { listMatchedJobs, listPublishedJobs } from '@/lib/services/jobs';
import { getOwnProfile } from '@/lib/services/profiles';
import { jobListQuery } from '@/lib/validators/job';

export const metadata = { title: 'Freelancer dashboard' };

export default async function FreelancerDashboard({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const p = await requirePrincipal('freelancer');
  const me = await getOwnProfile(p);
  const feed = searchParams.feed === 'all' ? 'all' : 'matched';
  const parsed = jobListQuery.safeParse({ q: searchParams.q, sort: searchParams.sort, cursor: searchParams.cursor });
  const q = parsed.success ? parsed.data : jobListQuery.parse({});
  const res = feed === 'matched' ? await listMatchedJobs(p.id, q) : { ...(await listPublishedJobs(q)), has_skills: true };

  const f = me.freelancer;
  const checks = [['Photo', !!me.avatar_path], ['Title', !!f?.title], ['About you', !!f?.bio], ['Skills', (f?.skills.length ?? 0) > 0]] as const;
  const done = checks.filter(([, ok]) => ok).length;
  const tab = (id: string, label: string) => (
    <Link href={`/dashboard/freelancer?feed=${id}`} aria-current={feed === id ? 'page' : undefined}
      className={`rounded-full px-4 py-1.5 text-sm ${feed === id ? 'bg-primary text-primary-foreground' : 'border bg-card hover:border-primary'}`}>{label}</Link>
  );
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold text-primary">Hello, {me.full_name?.split(' ')[0] ?? 'there'}</h1>
      <VerificationBanner status={me.verification_status} />
      <RecentUpdates userId={p.id} />
      {done < checks.length && (
        <div className="rounded-lg border bg-card p-5">
          <p className="font-medium">Profile {done} of {checks.length} complete</p>
          <p className="mt-1 text-sm text-muted-foreground">Missing: {checks.filter(([, ok]) => !ok).map(([l]) => l.toLowerCase()).join(', ')}. Skills decide which jobs we match you with.</p>
          <Link href="/dashboard/profile" className={buttonVariants({ size: 'sm' }) + ' mt-3'}>Complete profile</Link>
        </div>
      )}
      <section aria-labelledby="feed">
        <h2 id="feed" className="sr-only">Jobs</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">{tab('matched', 'Matched jobs')}{tab('all', 'All jobs')}</div>
          <form method="get" role="search" className="flex gap-2"><input type="hidden" name="feed" value={feed} /><Input name="q" defaultValue={searchParams.q} placeholder="Search jobs" aria-label="Search jobs" className="w-56" /><Button type="submit" variant="outline">Search</Button></form>
        </div>
        <div className="mt-4 space-y-4">
          {feed === 'matched' && !res.has_skills && <div className="rounded-lg border border-dashed bg-card p-8 text-center"><p className="font-medium">Add skills to see matched jobs.</p><Link href="/dashboard/profile" className={buttonVariants({ size: 'sm' }) + ' mt-3'}>Add skills</Link></div>}
          {res.items.map((j) => <JobCard key={j.id} job={j} />)}
          {res.has_skills && res.items.length === 0 && <p className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">{feed === 'matched' ? 'No published jobs match your skills yet. Check All jobs.' : 'No jobs found.'}</p>}
        </div>
      </section>
    </div>
  );
}
