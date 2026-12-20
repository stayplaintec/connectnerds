import { notFound } from 'next/navigation';
import { Shell } from '@/components/site/shell';
import { formatUsd } from '@/lib/money';
import { PAGES } from '@/lib/content';
import { getPublicSettings } from '@/lib/services/settings';

export const dynamic = 'force-dynamic';

export function generateMetadata({ params }: { params: { slug: string } }) {
  const t = params.slug === 'pricing' ? 'Pricing' : PAGES[params.slug]?.title;
  return t ? { title: t } : {};
}

export default async function StaticPage({ params }: { params: { slug: string } }) {
  if (params.slug === 'pricing') {
    const s = await getPublicSettings();
    const rows = [
      ['Account activation', formatUsd(s.activationFeeUsdCents), 'One time, non-refundable. Charged to employers and freelancers.'],
      ['Platform fee', `${s.commissionPercent}%`, 'Taken from each approved milestone. The freelancer receives the rest.'],
      [`${s.bytesPackBytes} Bytes`, formatUsd(s.bytesPackPriceUsdCents), 'Credits for sending proposals and invitations. New verified users get free Bytes once.'],
      ['Minimum withdrawal', formatUsd(s.minWithdrawalUsdCents), 'Freelancers withdraw earnings to a bank account or mobile money.']
    ];
    return (
      <Shell narrow>
        <h1 className="font-display text-3xl font-bold text-primary">Pricing</h1>
        <p className="mt-2 text-muted-foreground">All prices are in US dollars. Local-currency amounts are shown at checkout.</p>
        <dl className="mt-8 divide-y rounded-lg border">
          {rows.map(([k, v, d]) => (
            <div key={k} className="grid gap-1 p-5 sm:grid-cols-[1fr_auto]"><dt className="font-display text-lg font-semibold">{k}</dt><dd className="font-display text-lg font-bold sm:row-span-2 sm:text-right">{v}</dd><dd className="text-sm text-muted-foreground">{d}</dd></div>
          ))}
        </dl>
      </Shell>
    );
  }
  const page = PAGES[params.slug];
  if (!page) notFound();
  return (
    <Shell narrow>
      <h1 className="font-display text-3xl font-bold text-primary">{page.title}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{page.intro}</p>
      {page.sections.map((s) => (
        <section key={s.heading} className="mt-8"><h2 className="font-display text-xl font-semibold">{s.heading}</h2>{s.body.map((b) => <p key={b} className="mt-2 leading-relaxed">{b}</p>)}</section>
      ))}
    </Shell>
  );
}
