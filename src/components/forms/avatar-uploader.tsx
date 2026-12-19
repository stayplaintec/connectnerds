'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';

const MAX = 5 * 1024 * 1024;

/** Centre-crops to a square and resizes to 512px in the browser; the server re-validates type and size. Shown circular everywhere. */
async function cropSquare(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(512, side);
  canvas.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('crop failed'))), 'image/webp', 0.9));
}

export function AvatarUploader({ name, src }: { name: string | null; src: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(src);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setMsg({ tone: 'error', text: 'Upload a JPG, PNG or WebP image.' });
    if (file.size > MAX) return setMsg({ tone: 'error', text: 'The image must be 5 MB or smaller.' });
    setBusy(true);
    try {
      const blob = await cropSquare(file);
      const form = new FormData();
      form.append('file', new File([blob], 'avatar.webp', { type: 'image/webp' }));
      const { data } = await apiFetch<{ avatar_url: string }>('/users/avatar', { method: 'POST', body: form });
      setPreview(data.avatar_url);
      setMsg({ tone: 'success', text: 'Photo updated.' });
      router.refresh();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiClientError ? err.message : 'Could not upload the photo. Try another image.' });
    } finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  return (
    <div className="flex items-center gap-5">
      <Avatar name={name} src={preview} size={96} />
      <div className="space-y-2">
        <input ref={input} id="avatar" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onPick} />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : preview ? 'Change photo' : 'Add a photo'}</Button>
        <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 5 MB. We crop it to a circle.</p>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
    </div>
  );
}
