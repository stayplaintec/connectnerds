import Link from 'next/link';
import { PayPanel } from '@/components/forms/pay-panel';
import { Badge } from '@/components/ui/badge';
import { requirePrincipal } from '@/lib/auth/session';
import { getWallet, listTransactions } from '@/lib/services/bytes';
import { getOwnProfile } from '@/lib/services/profiles';
import { getPublicSettings } from '@/lib/services/settings';
import { formatUsd } from '@/lib/money';

export const metadata = { title: 'Bytes wallet' };
const LABEL: Record<string, string> = { FREE_SIGNUP_GRANT: 'Welcome Bytes', PURCHASE: 'Purchase', SPEND: 'Used', REFUND: 'Refund', ADMIN_CREDIT: 'Added by support', ADMIN_DEBIT: 'Removed by support', REVERSAL: 'Correction' };

export default async function BytesPage() {
  const p = await requirePrincipal();
  const [me, wallet, tx, s] = await Promise.all([getOwnProfile(p), getWallet(p.id), listTransactions(p.id, 25), getPublicSettings()]);
  const verified = me.verification_status === 'approved';
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="font-display text-3xl font-bold text-primary">Bytes wallet</h1>
      <div className="rounded-lg bg-primary p-6 text-primary-foreground">
        <p className="text-sm opacity-80">Available</p><p className="font-display text-5xl font-bold">{wallet.balance}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3 text-sm"><div><dt className="opacity-80">Free received</dt><dd className="font-medium">{wallet.free_received}</dd></div><div><dt className="opacity-80">Purchased</dt><dd className="font-medium">{wallet.purchased}</dd></div><div><dt className="opacity-80">Used</dt><dd className="font-medium">{wallet.used}</dd></div></dl>
      </div>
      <section aria-labelledby="buy" className="space-y-3">
        <h2 id="buy" className="font-display text-xl font-semibold">Buy {s.bytesPackBytes} Bytes for {formatUsd(s.bytesPackPriceUsdCents)}</h2>
        {verified ? <PayPanel purpose="bytes_purchase" label={`Buy ${s.bytesPackBytes} Bytes`} />
          : <p className="rounded-md bg-muted px-4 py-3 text-sm">You can buy Bytes after your account is verified. <Link href="/dashboard/verification" className="text-primary underline underline-offset-4">Check your verification</Link></p>}
      </section>
      <section aria-labelledby="hist"><h2 id="hist" className="font-display text-xl font-semibold">History</h2>
        {tx.items.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No activity yet. You receive free Bytes when your account is verified.</p> : (
          <ul className="mt-3 divide-y rounded-lg border bg-card">
            {tx.items.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 p-4 text-sm">
                <div><p className="font-medium">{LABEL[t.type] ?? t.type}</p><p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</p></div>
                <div className="text-right"><Badge variant={t.amount > 0 ? 'success' : 'outline'}>{t.amount > 0 ? `+${t.amount}` : t.amount}</Badge><p className="mt-1 text-xs text-muted-foreground">Balance {t.balance_after}</p></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
