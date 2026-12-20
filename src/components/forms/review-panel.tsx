'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Field, Notice, Select, Textarea } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';

export function ReviewPanel({ id, canDecide, canSuspend, hasVideo }: { id: string; canDecide: boolean; canSuspend: boolean; hasVideo: boolean }) {
  const router = useRouter();
  const [url, setUrl] = useState<string | null>(null);
  const [decision, setDecision] = useState('approve');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadVideo() {
    setMsg(null);
    try { setUrl((await apiFetch<{ url: string }>(`/staff/verifications/${id}/video-url`, { method: 'POST' })).data.url); }
    catch (e) { setMsg({ tone: 'error', text: e instanceof ApiClientError ? e.message : 'Could not open the video.' }); }
  }
  async function submit() {
    setBusy(true); setMsg(null);
    try { await apiFetch(`/staff/verifications/${id}/decision`, { method: 'POST', json: { decision, note: note || undefined } }); setMsg({ tone: 'success', text: 'Decision saved.' }); router.refresh(); }
    catch (e) { setMsg({ tone: 'error', text: e instanceof ApiClientError ? e.message : 'Could not save the decision.' }); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-6">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {hasVideo && (url ? <div className="space-y-2"><video src={url} controls autoPlay playsInline className="aspect-video w-full rounded-lg bg-charcoal" /><p className="text-xs text-muted-foreground">This link expires in 60 seconds. Opening it is logged.</p></div>
        : <Button variant="secondary" onClick={loadVideo}>Watch video</Button>)}
      {canDecide && (
        <div className="space-y-4 rounded-lg border bg-card p-5">
          <Field label="Decision" htmlFor="decision"><Select id="decision" value={decision} onChange={(e) => setDecision(e.target.value)}>
            <option value="approve">Approve</option><option value="request_resubmission">Ask to record again</option><option value="reject">Reject</option>
            {canSuspend && <><option value="suspend">Suspend account</option><option value="reinstate">Reinstate account</option></>}</Select></Field>
          <Field label="Note" htmlFor="note" hint={decision === 'approve' ? 'Optional.' : 'Required. The user sees this note for reject and re-record requests.'}><Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
          <Button onClick={submit} disabled={busy} variant={decision === 'approve' ? 'default' : decision === 'reject' || decision === 'suspend' ? 'destructive' : 'secondary'}>{busy ? 'Saving…' : 'Save decision'}</Button>
        </div>)}
    </div>
  );
}
