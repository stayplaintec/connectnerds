import Link from 'next/link';
import { Shell } from '@/components/site/shell';
import { FreelancerCard } from '@/components/site/freelancer-card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { AFRICAN_COUNTRIES } from '@/lib/countries';
import { listFreelancers } from '@/lib/services/freelancers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Find freelancers' };

export default async function FreelancersPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const country = searchParams.country && /^[A-Za-z]{2}$/.test(searchParams.country) ? searchParams.country.toUpperCase() : undefined;
  const res = await listFreelancers({ q: searchParams.q?.slice(0, 100), skill: searchParams.skill?.slice(0, 60), country, limit: 20, cursor: searchParams.cursor })
    .catch(() => ({ items: [], next_cursor: null as string | null }));
  const next = res.next_cursor ? `/freelancers?${new URLSearchParams({ ...Object.fromEntries(Object.entries(searchParams).filter(([, v]) => v) as [string, string][]), cursor: res.next_cursor })}` : null;
  return (
    <Shell>
      <h1 className="font-display text-3xl font-bold text-primary">Find freelancers</h1>
      <p className="mt-1 text-muted-foreground">Only freelancers whose identity video was approved are listed.</p>
      <form method="get" role="search" aria-label="Search freelancers" className="mt-6 grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4">
        <Input name="q" defaultValue={searchParams.q} placeholder="Title or keyword" aria-label="Keyword" />
        <Input name="skill" defaultValue={searchParams.skill} placeholder="Skill, for example SEO" aria-label="Skill" />
        <Select name="country" defaultValue={country ?? ''} aria-label="Country"><option value="">Any country</option>{Object.entries(AFRICAN_COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select>
        <Button type="submit">Search</Button>
      </form>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {res.items.length ? res.items.map((f) => <FreelancerCard key={f.id} f={f} />) : (
          <div className="rounded-lg border border-dashed p-10 text-center md:col-span-2">
            <p className="font-medium">No freelancers match yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">Profiles show up here once their verification video is approved.</p>
            <Link href="/freelancers" className={buttonVariants({ variant: 'outline', size: 'sm' }) + ' mt-4'}>Clear search</Link>
          </div>
        )}
      </div>
      {next && <div className="mt-6"><Link href={next} className={buttonVariants({ variant: 'outline' })}>Load more</Link></div>}
    </Shell>
  );
}
