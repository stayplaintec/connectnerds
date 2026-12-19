import { notFound } from 'next/navigation';
import { JobForm } from '@/components/forms/job-form';
import { requirePrincipal } from '@/lib/auth/session';
import { ApiError } from '@/lib/api/errors';
import { uuid } from '@/lib/validators/common';
import { listAllCategories } from '@/lib/services/categories';
import { getJob } from '@/lib/services/jobs';

export const metadata = { title: 'Edit job' };

export default async function EditJob({ params }: { params: { id: string } }) {
  const p = await requirePrincipal('employer');
  const id = uuid.safeParse(params.id);
  if (!id.success) notFound();
  let job;
  try { job = await getJob(id.data, p); } catch (e) { if (e instanceof ApiError) notFound(); throw e; }
  if (!job.is_owner) notFound();
  const cats = await listAllCategories();
  const editable = ['draft', 'published', 'paused'].includes(job.status);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-bold text-primary">Edit job</h1>
      {!editable && <p className="rounded-md bg-warning/15 px-4 py-2 text-sm">This job is {job.status.replace('_', ' ')} and cannot be edited.</p>}
      <JobForm cats={cats} jobId={job.id} canEditStatus={editable} initial={{
        title: job.title, description: job.description, category_id: job.category?.id ?? '', skills: job.skills.join(', '),
        budget: (job.budget_usd_cents / 100).toString(), experience_level: job.experience_level, country_preference: job.country_preference ?? '',
        deadline: job.deadline ?? '', positions: job.positions
      }} />
    </div>
  );
}
