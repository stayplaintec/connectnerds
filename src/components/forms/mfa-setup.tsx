'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice } from '@/components/ui/form';
import { browserSupabase } from '@/lib/supabase/browser';

/** Supabase TOTP MFA: enrol an authenticator app once, then confirm a code each session to reach assurance level 2. */
export function MfaSetup() {
  const router = useRouter();
  const sb = browserSupabase();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) { setError('Could not load your security settings. Is two-factor authentication enabled for this project?'); setLoading(false); return; }
      const verified = data.totp.find((f) => f.status === 'verified');
      if (verified) setFactorId(verified.id);
      else {
        for (const f of data.totp) await sb.auth.mfa.unenroll({ factorId: f.id });   // clear half-finished enrolments
        const enrol = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ConnectNerds staff' });
        if (enrol.error) setError('Could not start two-factor setup.');
        else { setFactorId(enrol.data.id); setQr(enrol.data.totp.qr_code); setSecret(enrol.data.totp.secret); }
      }
      setLoading(false);
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify() {
    if (!factorId) return;
    setBusy(true); setError(null);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    setBusy(false);
    if (error) return setError('That code did not work. Check the time on your phone and try the next code.');
    router.replace('/staff/verifications'); router.refresh();
  }
  if (loading) return <p className="text-sm text-muted-foreground" aria-busy="true">Loading…</p>;
  return (
    <div className="space-y-4">
      {error && <Notice tone="error">{error}</Notice>}
      {qr && (<div className="space-y-2"><p className="text-sm">Scan this with an authenticator app (Google Authenticator, Authy, 1Password), then enter the 6-digit code.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Two-factor setup QR code" width={180} height={180} className="rounded border bg-white p-2" />
        {secret && <p className="text-xs text-muted-foreground">Cannot scan? Enter this key manually: <code>{secret}</code></p>}</div>)}
      <Field label="6-digit code" htmlFor="code"><Input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
      <Button onClick={verify} disabled={busy || code.trim().length !== 6}>{busy ? 'Checking…' : 'Verify and continue'}</Button>
    </div>
  );
}
