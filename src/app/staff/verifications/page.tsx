import Link from 'next/link';
import { SignOutButton } from '@/components/forms/sign-out-button';
import { Badge } from '@/components/ui/badge';
import { requireReviewer } from '@/lib/auth/session';
import { countryName, flagEmoji } from '@/lib/countries';
import { listQueue } from '@/lib/services/verification';
import { queueQuery } from '@/lib/validators/payments';

export const metadata = { title: 'Verification queue' };

export default async function Queue({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const p = await requireReviewer();
  const q = queueQuery.safeParse({ status: searchParams.status, cursor: searchParams.cursor });
  const query = q.success ? q.data : queueQuery.parse({});
  const res = await listQueue(p, query);
  const tabs = [['pending_verification', 'Pending'], ['resubmission_requested', 'Resubmission requested'], ['approved', 'Approved'], ['rejected', 'Rejected']] as const;
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-5 py-8">
      <div className="flex items-center justify-between"><h1 className="font-display text-3xl font-bold text-primary">Verification queue</h1><SignOutButton /></div>
      <nav aria-label="Status" className="flex flex-wrap gap-2">{tabs.map(([s, l]) => (
        <Link key={s} href={`/staff/verifications?status=${s}`} aria-current={query.status === s ? 'page' : undefined}
          className={`rounded-full px-4 py-1.5 text-sm ${query.status === s ? 'bg-primary text-primary-foreground' : 'border bg-card hover:border-primary'}`}>{l}</Link>))}</nav>
      {res.items.length === 0 ? <p className="rounded-lg border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">Nothing here.</p> : (
        <ul className="space-y-3">{res.items.map((v) => {
          const u = v.user as unknown as { full_name: string | null; country_code: string | null; account_type: string };
          return (
            <li key={v.id}><Link href={`/staff/verifications/${v.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 hover:border-primary">
              <div><p className="font-display font-semibold">{u.full_name ?? 'Unnamed'}</p><p className="text-sm text-muted-foreground">{flagEmoji(u.country_code)} {countryName(u.country_code)} · {u.account_type}</p></div>
              <div className="text-right text-sm"><Badge variant="outline">{((v.video_duration_ms ?? 0) / 1000).toFixed(1)} s</Badge><p className="mt-1 text-xs text-muted-foreground">{new Date(v.created_at).toLocaleString()}</p></div></Link></li>);
        })}</ul>)}
      {res.next_cursor && <Link href={`/staff/verifications?status=${query.status}&cursor=${res.next_cursor}`} className="text-sm text-primary underline underline-offset-4">Next page</Link>}
    </main>
  );
}
