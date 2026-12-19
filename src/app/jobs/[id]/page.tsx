import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/site/shell';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { ApiError } from '@/lib/api/errors';
import { getCurrentPrincipal } from '@/lib/auth/session';
import { countryName, flagEmoji } from '@/lib/countries';
import { formatUsd } from '@/lib/money';
import { getJob } from '@/lib/services/jobs';
import { uuid } from '@/lib/validators/common';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }) {
  try { const j = await getJob(uuid.parse(params.id), null); return { title: j.title }; } catch { return { title: 'Job' }; }
}

export default async function JobPage({ params }: { params: { id: string } }) {
  const id = uuid.safeParse(params.id);
  if (!id.success) notFound();
  const viewer = await getCurrentPrincipal();
  let job;
  try { job = await getJob(id.data, viewer); } catch (e) { if (e instanceof ApiError && e.code === 'not_found') notFound(); throw e; }
  return (
    <Shell narrow>
      {job.status !== 'published' && <p className="mb-4 rounded-md bg-warning/15 px-4 py-2 text-sm">This job is <strong>{job.status.replace('_', ' ')}</strong> and is not visible to the public.</p>}
      <h1 className="font-display text-3xl font-bold leading-tight text-primary">{job.title}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span className="font-display text-2xl font-bold">{formatUsd(job.budget_usd_cents)}</span>
        <span className="text-muted-foreground">Fixed price</span>
        {job.category && <Badge variant="outline">{job.category.name}</Badge>}
        <Badge variant="outline">{job.experience_level}</Badge>
        {job.employer?.verified && <Badge>Verified employer</Badge>}
      </div>
      <div className="mt-6 whitespace-pre-wrap leading-relaxed">{job.description}</div>
      <dl className="mt-8 grid gap-4 rounded-lg border p-5 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Deadline</dt><dd className="font-medium">{job.deadline ?? 'Flexible'}</dd></div>
        <div><dt className="text-muted-foreground">Freelancers needed</dt><dd className="font-medium">{job.positions}</dd></div>
        <div><dt className="text-muted-foreground">Preferred country</dt><dd className="font-medium">{job.country_preference ? `${flagEmoji(job.country_preference)} ${countryName(job.country_preference)}` : 'Anywhere in Africa'}</dd></div>
      </dl>
      <div className="mt-6 flex flex-wrap gap-2">{job.skills.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div>
      <div className="mt-8">
        {job.is_owner ? <Link href={`/dashboard/jobs/${job.id}/edit`} className={buttonVariants()}>Edit this job</Link>
          : viewer?.roles.includes('freelancer') ? <p className="text-sm text-muted-foreground">Applying with proposals opens in a later release.</p>
          : !viewer ? <Link href="/register?type=freelancer" className={buttonVariants()}>Create a freelancer account</Link> : null}
      </div>
    </Shell>
  );
}
