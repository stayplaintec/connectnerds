import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { countryName, flagEmoji } from '@/lib/countries';
import { formatUsd } from '@/lib/money';
import type { JobSummary as Job } from '@/lib/services/jobs';
const level = { entry: 'Entry level', intermediate: 'Intermediate', expert: 'Expert' } as const;

export function JobCard({ job }: { job: Job }) {
  return (
    <article className="rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <h3 className="font-display text-lg font-semibold leading-snug"><Link href={`/jobs/${job.id}`} className="hover:text-primary">{job.title}</Link></h3>
        <p className="shrink-0 font-display text-lg font-bold">{formatUsd(job.budget_usd_cents)}</p>
      </div>
      <p className="mt-2 line-clamp-2 max-w-prose text-sm text-muted-foreground">{job.summary}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {job.skills.slice(0, 5).map((s) => <Badge key={s} variant="outline">{s}</Badge>)}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        {job.category?.name} · {level[job.experience_level as keyof typeof level]} · Fixed price
        {job.country_preference ? ` · Prefers ${flagEmoji(job.country_preference)} ${countryName(job.country_preference)}` : ''}
      </p>
    </article>
  );
}
