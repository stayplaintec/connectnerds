'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';

const ACTIONS: Record<string, { label: string; to: string; variant?: 'secondary' | 'outline' | 'destructive' }[]> = {
  draft: [{ label: 'Publish', to: 'published', variant: 'secondary' }, { label: 'Close', to: 'closed', variant: 'outline' }],
  published: [{ label: 'Pause', to: 'paused', variant: 'outline' }, { label: 'Close', to: 'closed', variant: 'outline' }],
  paused: [{ label: 'Publish again', to: 'published', variant: 'secondary' }, { label: 'Close', to: 'closed', variant: 'outline' }]
};

export function JobActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function move(to: string) {
    if (to === 'closed' && !window.confirm('Close this job? You will not be able to reopen it.')) return;
    setBusy(true); setError(null);
    try { await apiFetch(`/jobs/${id}`, { method: 'PATCH', json: { status: to } }); router.refresh(); }
    catch (e) { setError(e instanceof ApiClientError ? e.message : 'Could not update the job.'); }
    finally { setBusy(false); }
  }
  const actions = ACTIONS[status] ?? [];
  if (!actions.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">{actions.map((a) => <Button key={a.to} size="sm" variant={a.variant} disabled={busy} onClick={() => move(a.to)}>{a.label}</Button>)}</div>
      {error && <Notice tone="warning">{error}</Notice>}
    </div>
  );
}
