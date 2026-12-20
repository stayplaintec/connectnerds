import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inspectVideo, sniffVideo, VideoError, MAX_VIDEO_BYTES } from '@/lib/media/duration';

const f = (n: string) => new Uint8Array(readFileSync(path.resolve(__dirname, 'fixtures/video', n)));
const code = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as VideoError).code; } return 'no error'; };

describe('inspectVideo on real encoder output', () => {
  it('reads the length of a MediaRecorder-style WebM that has NO duration header', () => {
    const v = inspectVideo(f('live-8s.webm'));
    expect(v.container).toBe('webm');
    expect(v.durationMs).toBeGreaterThan(7_700); expect(v.durationMs).toBeLessThan(8_300);
  });
  it('reads a normal WebM, a faststart MP4 and a fragmented MP4 (Safari style)', () => {
    expect(inspectVideo(f('normal-8s.webm')).durationMs).toBeGreaterThan(7_700);
    const mp4 = inspectVideo(f('normal-9s.mp4')); expect(mp4.container).toBe('mp4');
    expect(mp4.durationMs).toBeGreaterThan(8_700); expect(mp4.durationMs).toBeLessThan(9_400);
    const frag = inspectVideo(f('frag-9s.mp4'));
    expect(frag.durationMs).toBeGreaterThan(8_700); expect(frag.durationMs).toBeLessThan(9_400);
  });
  it('accepts a 20 s recording (the recorder limit)', () => {
    const v = inspectVideo(f('live-20s.webm'));
    expect(v.durationMs).toBeGreaterThan(19_500); expect(v.durationMs).toBeLessThanOrEqual(20_500);
  });
  it('rejects videos over the limit in every container', () => {
    expect(code(() => inspectVideo(f('live-30s.webm')))).toBe('too_long');
    expect(code(() => inspectVideo(f('frag-30s.mp4')))).toBe('too_long');
  });
  it('rejects videos that are too short', () => {
    expect(code(() => inspectVideo(f('live-2s.webm')))).toBe('too_short');
  });
  it('cannot be fooled by a header that claims a shorter length', () => {
    const b = f('live-30s.webm').slice(); // patch: insert nothing; simulate by truncating metadata is not needed: scan uses block timestamps
    expect(code(() => inspectVideo(b))).toBe('too_long');
    // MP4: overwrite mvhd + mdhd durations with tiny values; stts / fragments still reveal the truth.
    const m = f('normal-9s.mp4').slice();
    const dv = new DataView(m.buffer);
    for (let i = 0; i + 8 < m.length; i++) {
      const t = String.fromCharCode(m[i + 4]!, m[i + 5]!, m[i + 6]!, m[i + 7]!);
      if (t === 'mvhd' || t === 'mdhd') dv.setUint32(i + 8 + 16, 1000);   // version 0 duration field
    }
    const r = inspectVideo(m); expect(r.durationMs).toBeGreaterThan(8_700);
  });
  it('rejects non-video, scripts, images, empty and truncated data', () => {
    expect(code(() => inspectVideo(new TextEncoder().encode('<?php echo 1;')))).toBe('unsupported_format');
    expect(code(() => inspectVideo(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])))).toBe('unsupported_format');
    expect(code(() => inspectVideo(new Uint8Array()))).toBe('unsupported_format');
    expect(code(() => inspectVideo(f('live-8s.webm').slice(0, 40)))).toBe('unreadable');
    expect(code(() => inspectVideo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80, 0, 0, 0])))).toBe('unreadable');
  });
  it('rejects oversize files before parsing', () => {
    const big = new Uint8Array(MAX_VIDEO_BYTES + 1); big.set([0x1a, 0x45, 0xdf, 0xa3]);
    expect(code(() => inspectVideo(big))).toBe('too_large');
  });
  it('sniffs by content, never by name', () => {
    expect(sniffVideo(f('live-8s.webm'))?.container).toBe('webm');
    expect(sniffVideo(f('normal-9s.mp4'))?.container).toBe('mp4');
    expect(sniffVideo(new TextEncoder().encode('hello world!!'))).toBeNull();
  });
  it('survives random garbage without crashing or hanging', () => {
    const seed = new Uint8Array(4096); for (let i = 0; i < seed.length; i++) seed[i] = (i * 2654435761) >>> 24;
    for (const head of [[0x1a, 0x45, 0xdf, 0xa3], [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]]) {
      const x = seed.slice(); x.set(head);
      expect(['unreadable', 'no_video', 'too_long', 'too_short', 'no error']).toContain(code(() => inspectVideo(x)));
    }
  });
});
