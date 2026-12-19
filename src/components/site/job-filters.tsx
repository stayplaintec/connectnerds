import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';
import { AFRICAN_COUNTRIES } from '@/lib/countries';

interface Cat { slug: string; name: string }

/** Plain GET form: works without JavaScript and keeps every search shareable as a URL. */
export function JobFilters({ cats, v, action = '/jobs', extra }: { cats: Cat[]; v: Record<string, string | undefined>; action?: string; extra?: React.ReactNode }) {
  return (
    <form action={action} method="get" className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Search jobs">
      {extra}
      <Input name="q" defaultValue={v.q} placeholder="Search jobs" aria-label="Search jobs" className="lg:col-span-2" />
      <Select name="category" defaultValue={v.category ?? ''} aria-label="Category">
        <option value="">All categories</option>{cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </Select>
      <Select name="level" defaultValue={v.level ?? ''} aria-label="Experience level">
        <option value="">Any level</option><option value="entry">Entry level</option><option value="intermediate">Intermediate</option><option value="expert">Expert</option>
      </Select>
      <Select name="country" defaultValue={v.country ?? ''} aria-label="Preferred country">
        <option value="">Any country</option>{Object.entries(AFRICAN_COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
      </Select>
      <Select name="sort" defaultValue={v.sort ?? 'newest'} aria-label="Sort by">
        <option value="newest">Newest</option><option value="budget_desc">Budget: high to low</option><option value="budget_asc">Budget: low to high</option><option value="deadline">Deadline: soonest</option>
      </Select>
      <Button type="submit" className="sm:col-span-2 lg:col-span-6 lg:justify-self-start">Search</Button>
    </form>
  );
}
