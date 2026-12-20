'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';
import { browserSupabase } from '@/lib/supabase/browser';

const LIMIT_MS = 20_000;   // UX aid only. The server measures the real length and rejects anything longer.
const MAX_BYTES = 25 * 1024 * 1024;
type Phase = 'idle' | 'live' | 'recording' | 'review' | 'uploading' | 'done';

const pickMime = () => ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
const base = (t: string) => t.split(';')[0]!;

export function VideoRecorder({ script }: { script: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopStream = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => () => { stopStream(); if (tick.current) clearInterval(tick.current); if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function openCamera() {
    setError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true });
      setPhase('live');
      requestAnimationFrame(() => { if (live.current) { live.current.srcObject = stream.current; void live.current.play(); } });
    } catch { setError('We could not open your camera and microphone. Allow access in your browser, or upload a video instead.'); }
  }

  function startRecording() {
    if (!stream.current) return;
    const mimeType = pickMime();
    if (!mimeType) return setError('This browser cannot record video. Upload a video file instead.');
    chunks.current = []; setElapsed(0);
    const r = new MediaRecorder(stream.current, { mimeType, videoBitsPerSecond: 1_500_000 });
    rec.current = r;
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      const b = new Blob(chunks.current, { type: base(mimeType) });
      setBlob(b); setPreview(URL.createObjectURL(b)); stopStream(); setPhase('review');
    };
    r.start(1000);
    const started = Date.now();
    tick.current = setInterval(() => {
      const ms = Date.now() - started; setElapsed(ms);
      if (ms >= LIMIT_MS && r.state === 'recording') stopRecording();
    }, 100);
    setPhase('recording');
  }
  function stopRecording() { if (tick.current) clearInterval(tick.current); if (rec.current?.state === 'recording') rec.current.stop(); }
  function again() { if (preview) URL.revokeObjectURL(preview); setBlob(null); setPreview(null); setError(null); setPhase('idle'); }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return; setError(null);
    if (!/^video\/(webm|mp4|quicktime)/.test(f.type)) return setError('Upload a WebM or MP4 video.');
    if (f.size > MAX_BYTES) return setError('The video must be 25 MB or smaller.');
    const url = URL.createObjectURL(f);
    const v = document.createElement('video'); v.preload = 'metadata'; v.src = url;
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration) && v.duration > 20.5) { URL.revokeObjectURL(url); setError('The video is longer than 20 seconds. Choose a shorter one.'); } else { setBlob(f); setPreview(url); setPhase('review'); } };
    v.onerror = () => { setBlob(f); setPreview(url); setPhase('review'); };   // metadata unreadable here: the server will check
  }

  async function submit() {
    if (!blob) return;
    setPhase('uploading'); setError(null);
    try {
      const type = base(blob.type || 'video/webm');
      const { data: t } = await apiFetch<{ path: string; token: string; bucket: string }>('/verification/upload-url', { method: 'POST', json: { content_type: type, size: blob.size } });
      const { error: upErr } = await browserSupabase().storage.from(t.bucket).uploadToSignedUrl(t.path, t.token, blob, { contentType: type });
      if (upErr) throw new Error('upload');
      await apiFetch('/verification/submit', { method: 'POST', json: { path: t.path, consent: true } });
      setPhase('done'); router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'The upload failed. Check your connection and try again.');
      setPhase('review');
    }
  }

  if (phase === 'done') return <Notice tone="success"><p className="font-medium">Video received.</p><p className="mt-1">Our team will review it shortly. We will notify you of the decision.</p></Notice>;
  const secs = Math.min(LIMIT_MS, elapsed) / 1000;

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-card p-5"><p className="text-sm font-medium">Say this clearly, in your own words:</p><p className="mt-2 font-display text-lg leading-snug">{script}</p><p className="mt-2 text-xs text-muted-foreground">Up to 20 seconds. Face the camera in good light.</p></div>
      {error && <Notice tone="error">{error}</Notice>}

      {(phase === 'live' || phase === 'recording') && (
        <div className="space-y-3">
          <video ref={live} muted playsInline className="aspect-video w-full rounded-lg bg-charcoal object-cover [transform:scaleX(-1)]" aria-label="Camera preview" />
          {phase === 'live' ? <Button onClick={startRecording}>Start recording</Button> : (
            <div className="flex items-center gap-4"><Button variant="accent" onClick={stopRecording}>Stop</Button><p role="timer" aria-live="off" className="font-display text-xl tabular-nums">{secs.toFixed(1)} / 20 s</p></div>
          )}
        </div>
      )}
      {phase === 'idle' && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={openCamera}>Open camera</Button>
          <label className="cursor-pointer rounded-md border px-4 py-2 text-sm hover:bg-muted">Or upload a video<input type="file" accept="video/webm,video/mp4,video/quicktime" className="sr-only" onChange={onFile} /></label>
        </div>
      )}
      {(phase === 'review' || phase === 'uploading') && preview && (
        <div className="space-y-4">
          <video src={preview} controls playsInline className="aspect-video w-full rounded-lg bg-charcoal" aria-label="Your recording" />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree that ConnectNerds may store this video privately and let authorised reviewers watch it to verify my identity. It is not shown publicly.</span></label>
          <div className="flex flex-wrap gap-3">
            <Button onClick={submit} disabled={!consent || phase === 'uploading'}>{phase === 'uploading' ? 'Uploading…' : 'Submit for review'}</Button>
            <Button variant="outline" onClick={again} disabled={phase === 'uploading'}>Record again</Button>
          </div>
        </div>
      )}
    </div>
  );
}
