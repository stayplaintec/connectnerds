'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';
import { formatUsd } from '@/lib/money';

interface Quote { purpose: string; usd_cents: number; currency: string; amount_minor: number; exponent: number; fx_rate: string; fx_rate_cached_at: string; fx_is_fallback: boolean; bytes_quantity: number | null }

const local = (q: Quote) => new Intl.NumberFormat('en', { style: 'currency', currency: q.currency }).format(q.amount_minor / 10 ** q.exponent);

/** Shows exactly what will be charged (USD, local amount, rate, rate time), then sends the user to the payment page. */
export function PayPanel({ purpose, label }: { purpose: 'activation' | 'bytes_purchase'; label: string }) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const idemKey = useRef<string | null>(null);   // one key per payment attempt: a double click or network retry cannot create two payments

  const load = useCallback(async () => {
    setError(null);
    try { setQuote((await apiFetch<Quote>(`/payments/quote?purpose=${purpose}`)).data); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : 'Could not load the price. Try again.'); }
  }, [purpose]);
  useEffect(() => { void load(); }, [load]);

  async function pay() {
    if (!quote) return;
    setBusy(true); setError(null); setChanged(false);
    idemKey.current ??= crypto.randomUUID();
    try {
      const { data } = await apiFetch<{ authorization_url: string }>('/paystack/initialize', { method: 'POST', json: { purpose, rate_cached_at: quote.fx_rate_cached_at }, headers: { 'Idempotency-Key': idemKey.current } });
      window.location.assign(data.authorization_url);
    } catch (e) {
      idemKey.current = null;   // a failed or changed attempt gets a fresh key next time
      if (e instanceof ApiClientError && e.code === 'conflict' && (e as unknown as { details?: unknown }).details === undefined) { setChanged(true); await load(); }
      else setError(e instanceof ApiClientError ? e.message : 'Could not start the payment. Try again.');
      setBusy(false);
    }
  }

  if (error && !quote) return <Notice tone="error">{error}</Notice>;
  if (!quote) return <p className="text-sm text-muted-foreground" aria-busy="true">Loading the price…</p>;
  const sameCurrency = quote.currency === 'USD';
  return (
    <div className="space-y-4 rounded-lg border bg-card p-5">
      {changed && <Notice tone="warning">The exchange rate was updated. Please check the new amount before paying.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Price</dt><dd className="font-display text-2xl font-bold">{formatUsd(quote.usd_cents)}</dd></div>
        <div><dt className="text-muted-foreground">You will be charged</dt><dd className="font-display text-2xl font-bold">{sameCurrency ? formatUsd(quote.usd_cents) : local(quote)}</dd></div>
        {!sameCurrency && <div className="sm:col-span-2 text-muted-foreground">Rate: 1 USD = {Number(quote.fx_rate).toLocaleString('en', { maximumFractionDigits: 4 })} {quote.currency}. Updated {new Date(quote.fx_rate_cached_at).toLocaleString()}.</div>}
      </dl>
      {quote.fx_is_fallback && <Notice tone="warning">We could not refresh the exchange rate today, so we are using the latest confirmed rate.</Notice>}
      <Button onClick={pay} disabled={busy}>{busy ? 'Opening the payment page…' : label}</Button>
      <p className="text-xs text-muted-foreground">You will be taken to our payment partner. Your account updates only after they confirm the payment to us.</p>
    </div>
  );
}
