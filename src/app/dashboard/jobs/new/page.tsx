import { JobForm } from '@/components/forms/job-form';
import { VerificationBanner } from '@/components/site/verification-banner';
import { requirePrincipal } from '@/lib/auth/session';
import { listAllCategories } from '@/lib/services/categories';
import { getOwnProfile } from '@/lib/services/profiles';

export const metadata = { title: 'Post a job' };

export default async function NewJob() {
  const p = await requirePrincipal('employer');
  const [cats, me] = await Promise.all([listAllCategories(), getOwnProfile(p)]);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-bold text-primary">Post a job</h1>
      <VerificationBanner status={me.verification_status} />
      <JobForm cats={cats} />
    </div>
  );
}
