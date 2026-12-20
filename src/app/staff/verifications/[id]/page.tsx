import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReviewPanel } from '@/components/forms/review-panel';
import { Badge } from '@/components/ui/badge';
import { ApiError } from '@/lib/api/errors';
import { hasStaffPermission } from '@/lib/api/permissions';
import { requireReviewer } from '@/lib/auth/session';
import { countryName, flagEmoji } from '@/lib/countries';
import { getReview } from '@/lib/services/verification';
import { uuid } from '@/lib/validators/common';

export const metadata = { title: 'Review verification' };

export default async function ReviewPage({ params }: { params: { id: string } }) {
  const p = await requireReviewer();
  const id = uuid.safeParse(params.id); if (!id.success) notFound();
  let v; try { v = await getReview(p, id.data); } catch (e) { if (e instanceof ApiError && e.code === 'not_found') notFound(); throw e; }
  const u = v.user as unknown as { id: string; full_name: string | null; country_code: string | null; account_type: string; account_status: string; activation_paid_at: string | null };
  const pending = v.status === 'pending_verification' && !v.superseded_at;
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-8">
      <Link href="/staff/verifications" className="text-sm text-primary underline underline-offset-4">Back to queue</Link>
      <div className="flex flex-wrap items-center gap-3"><h1 className="font-display text-3xl font-bold text-primary">{u.full_name ?? 'Unnamed'}</h1><Badge variant={pending ? 'warning' : 'outline'}>{v.status.replace('_', ' ')}</Badge></div>
      <dl className="grid gap-4 rounded-lg border bg-card p-5 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Country</dt><dd className="font-medium">{flagEmoji(u.country_code)} {countryName(u.country_code)}</dd></div>
        <div><dt className="text-muted-foreground">Account</dt><dd className="font-medium">{u.account_type}</dd></div>
        <div><dt className="text-muted-foreground">Activation paid</dt><dd className="font-medium">{u.activation_paid_at ? 'Yes' : 'No'}</dd></div>
        <div><dt className="text-muted-foreground">Video length</dt><dd className="font-medium">{((v.video_duration_ms ?? 0) / 1000).toFixed(1)} s</dd></div>
        <div><dt className="text-muted-foreground">Consent given</dt><dd className="font-medium">{v.consent_given_at ? 'Yes' : 'No'}</dd></div>
        {v.skills.length > 0 && <div><dt className="text-muted-foreground">Skills to check</dt><dd className="font-medium">{v.skills.join(', ')}</dd></div>}
      </dl>
      <p className="text-sm text-muted-foreground">Check that the person says their full name, country and skills, and that the name matches the account.</p>
      {v.reviewer_note && <p className="rounded-md bg-muted px-4 py-3 text-sm">Previous note: {v.reviewer_note}</p>}
      <ReviewPanel id={v.id} hasVideo canDecide={pending || hasStaffPermission(p, 'suspend_users')} canSuspend={hasStaffPermission(p, 'suspend_users')} />
    </main>
  );
}
