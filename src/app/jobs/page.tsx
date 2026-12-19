import Link from 'next/link';
import { Shell } from '@/components/site/shell';
import { JobCard } from '@/components/site/job-card';
import { JobFilters } from '@/components/site/job-filters';
import { buttonVariants } from '@/components/ui/button';
import { listPublishedJobs } from '@/lib/services/jobs';
import { listTopCategories } from '@/lib/services/categories';
import { jobListQuery } from '@/lib/validators/job';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Find jobs' };

export default async function JobsPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const parsed = jobListQuery.safeParse(searchParams);
  const q = parsed.success ? parsed.data : jobListQuery.parse({});
  const [cats, res] = await Promise.all([listTopCategories(), listPublishedJobs(q).catch(() => ({ items: [], next_cursor: null as string | null }))]);
  const next = res.next_cursor ? `/jobs?${new URLSearchParams({ ...Object.fromEntries(Object.entries(searchParams).filter(([, v]) => v) as [string, string][]), cursor: res.next_cursor })}` : null;
  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold text-primary">Find jobs</h1>
      <p className="mt-1 text-muted-foreground">Every job has a fixed price in USD.</p>
      <div className="mt-6"><JobFilters cats={cats} v={searchParams} /></div>
      <div className="mt-6 space-y-4">
        {res.items.length ? res.items.map((j) => <JobCard key={j.id} job={j} />) : (
          <div className="rounded-lg border border-dashed p-10 text-center">
            <p className="font-medium">No jobs match your search.</p>
            <p className="mt-1 text-sm text-muted-foreground">Try fewer filters or a different keyword.</p>
            <Link href="/jobs" className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' mt-4'}>Clear search</Link>
          </div>
        )}
      </div>
      {next && <div className="mt-6"><Link href={next} className={buttonVariants({ variant: 'outline' })}>Load more jobs</Link></div>}
    </Shell>
  );
}
