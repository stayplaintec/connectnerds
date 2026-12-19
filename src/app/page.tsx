import Link from 'next/link';
import { Shell } from '@/components/site/shell';
import { JobCard } from '@/components/site/job-card';
import { FreelancerCard } from '@/components/site/freelancer-card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { listPublishedJobs } from '@/lib/services/jobs';
import { listFreelancers } from '@/lib/services/freelancers';
import { listTopCategories } from '@/lib/services/categories';
import { getPublicSettings } from '@/lib/services/settings';
import { formatUsd } from '@/lib/money';

export const dynamic = 'force-dynamic';

const safe = async <T,>(f: () => Promise<T>, d: T) => { try { return await f(); } catch { return d; } };

export default async function Home() {
  const [cats, jobs, freelancers, s] = await Promise.all([
    listTopCategories(),
    safe(() => listPublishedJobs({ sort: 'newest', limit: 4 }), { items: [], next_cursor: null }),
    safe(() => listFreelancers({ limit: 4 }), { items: [], next_cursor: null }),
    getPublicSettings()
  ]);
  const steps = [
    ['Post a job or create a profile', 'Employers describe the work and a fixed USD price. Freelancers list skills and a short bio.'],
    ['Get verified', 'Every freelancer records a short identity video that our team reviews before appearing in search.'],
    ['Agree and work in milestones', 'Break the price into milestones so both sides know what is delivered and when.'],
    ['Get paid', `Freelancers keep ${100 - s.commissionPercent}% of each approved milestone.`]
  ] as const;

  return (
    <Shell>
      <section className="grid gap-10 py-8 lg:grid-cols-[1.3fr_1fr] lg:items-end">
        <div className="space-y-6">
          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-primary sm:text-6xl">Hire African talent for work that ships.</h1>
          <p className="max-w-xl text-lg text-muted-foreground">Fixed-price projects quoted in USD, with freelancers who have been checked on video before you ever see their profile.</p>
          <form action="/jobs" role="search" className="flex max-w-xl gap-2">
            <Input name="q" placeholder="Search jobs, for example “logo design”" aria-label="Search jobs" className="h-12" />
            <Button type="submit" size="lg">Search</Button>
          </form>
          <div className="flex flex-wrap gap-3 text-sm">
            <Link href="/register?type=employer" className={buttonVariants({ variant: 'secondary' })}>Hire a freelancer</Link>
            <Link href="/register?type=freelancer" className={buttonVariants({ variant: 'outline' })}>Find work</Link>
          </div>
        </div>
        <aside className="rounded-lg bg-primary p-6 text-primary-foreground">
          <p className="font-display text-xl font-semibold">What it costs</p>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt>One-time account activation</dt><dd className="font-medium">{formatUsd(s.activationFeeUsdCents)}</dd></div>
            <div className="flex justify-between gap-4"><dt>Platform fee on approved work</dt><dd className="font-medium">{s.commissionPercent}%</dd></div>
            <div className="flex justify-between gap-4"><dt>{s.bytesPackBytes} Bytes for proposals and invitations</dt><dd className="font-medium">{formatUsd(s.bytesPackPriceUsdCents)}</dd></div>
          </dl>
          <Link href="/pricing" className="mt-5 inline-block text-sm font-medium text-secondary underline underline-offset-4">See how fees work</Link>
        </aside>
      </section>

      {cats.length > 0 && (
        <section aria-labelledby="cats" className="mt-14">
          <h2 id="cats" className="font-display text-2xl font-semibold">Browse by category</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {cats.map((c) => <li key={c.id}><Link href={`/jobs?category=${c.slug}`} className="inline-block rounded-full border px-4 py-2 text-sm hover:border-primary hover:text-primary">{c.name}</Link></li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="how" className="mt-16">
        <h2 id="how" className="font-display text-2xl font-semibold">How it works</h2>
        <ol className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([t, d], i) => (
            <li key={t} className="space-y-2 border-t-2 border-secondary pt-4">
              <p className="font-display text-sm font-semibold text-muted-foreground">Step {i + 1}</p>
              <h3 className="font-display text-lg font-semibold leading-snug">{t}</h3>
              <p className="text-sm text-muted-foreground">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="recent" className="mt-16">
        <div className="flex items-end justify-between"><h2 id="recent" className="font-display text-2xl font-semibold">Recent jobs</h2><Link href="/jobs" className="text-sm text-primary underline underline-offset-4">All jobs</Link></div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {jobs.items.length ? jobs.items.map((j) => <JobCard key={j.id} job={j} />) : <p className="text-sm text-muted-foreground">No jobs are published yet. Employers can post the first one.</p>}
        </div>
      </section>

      <section aria-labelledby="talent" className="mt-16">
        <div className="flex items-end justify-between"><h2 id="talent" className="font-display text-2xl font-semibold">Verified freelancers</h2><Link href="/freelancers" className="text-sm text-primary underline underline-offset-4">Browse all</Link></div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {freelancers.items.length ? freelancers.items.map((f) => <FreelancerCard key={f.id} f={f} />) : <p className="text-sm text-muted-foreground">Freelancers appear here after their identity video is approved.</p>}
        </div>
      </section>
    </Shell>
  );
}
