'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';

interface Status { purpose: 'activation' | 'bytes_purchase'; status: string; is_final: boolean }

/** The redirect back from the payment page proves nothing. This page only asks OUR server what the verified webhook recorded. */
export function PaymentReturn({ reference }: { reference: string }) {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let stop = false;
    async function poll(n: number) {
      try {
        const { data } = await apiFetch<Status>(`/paystack/verify/${encodeURIComponent(reference)}`);
        if (stop) return; setS(data); setWaited(n);
        if (!data.is_final && n < 40) timer.current = setTimeout(() => poll(n + 1), 3000);
      } catch (e) { if (!stop) setErr(e instanceof ApiClientError ? e.message : 'Could not check the payment.'); }
    }
    void poll(0);
    return () => { stop = true; if (timer.current) clearTimeout(timer.current); };
  }, [reference]);

  if (err) return <Notice tone="error">{err}</Notice>;
  if (!s) return <p aria-busy="true" className="text-sm text-muted-foreground">Checking your payment…</p>;
  if (s.status === 'succeeded') return (
    <div className="space-y-4"><Notice tone="success"><p className="font-medium">Payment confirmed.</p><p className="mt-1">{s.purpose === 'activation' ? 'Your account is activated. Next, record your verification video.' : 'Your Bytes were added to your wallet.'}</p></Notice>
      <Link href={s.purpose === 'activation' ? '/dashboard/verification' : '/dashboard/bytes'} className={buttonVariants()}>{s.purpose === 'activation' ? 'Record my video' : 'View my wallet'}</Link></div>
  );
  if (s.status === 'flagged') return <Notice tone="warning"><p className="font-medium">We need to review this payment.</p><p className="mt-1">Our team has been alerted. Contact support with this reference: <code>{reference}</code></p></Notice>;
  if (s.status === 'failed' || s.status === 'abandoned') return (
    <div className="space-y-4"><Notice tone="error">The payment did not go through. You have not been charged.</Notice><Link href={s.purpose === 'activation' ? '/dashboard/activate' : '/dashboard/bytes'} className={buttonVariants({ variant: 'outline' })}>Try again</Link></div>
  );
  return (
    <div className="space-y-3"><Notice tone="info"><p className="font-medium">Confirming your payment…</p><p className="mt-1">This usually takes a few seconds. Keep this page open.</p></Notice>
      {waited >= 20 && <Notice tone="warning">This is taking longer than usual. If you were charged, your account will update as soon as the payment is confirmed. Reference: <code>{reference}</code></Notice>}</div>
  );
}
