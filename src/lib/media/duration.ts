/**
 * Server-side video inspection (Decision D6). The browser timer is only a UX aid: this is the check that counts.
 * It reads the REAL length from the file: WebM block timestamps (MediaRecorder output has no duration header)
 * and MP4/MOV sample tables or fragment timestamps. A header that claims a shorter length cannot hide a longer stream.
 */
export type VideoKind = { container: 'webm' | 'mp4'; mime: 'video/webm' | 'video/mp4' | 'video/quicktime' };
export interface VideoInfo extends VideoKind { durationMs: number; hasVideo: boolean }

export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_DURATION_MS = 20_500;   // 20 s recorder limit + 0.5 s encoder rounding
export const MIN_DURATION_MS = 3_000;   // long enough to state name, country and skills

export class VideoError extends Error {
  constructor(public code: 'unsupported_format' | 'unreadable' | 'too_long' | 'too_short' | 'too_large' | 'no_video', message: string) { super(message); }
}

export function sniffVideo(b: Uint8Array): VideoKind | null {
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { container: 'webm', mime: 'video/webm' };
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') return { container: 'mp4', mime: ascii(b, 8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4' };
  return null;
}
const ascii = (b: Uint8Array, s: number, e: number) => String.fromCharCode(...b.subarray(s, e));

/* ------------------------------------------------------------------ WebM / Matroska (EBML) */
const ID = { Segment: 0x18538067, Cluster: 0x1f43b675, BlockGroup: 0xa0, Info: 0x1549a966, Tracks: 0x1654ae6b, TrackEntry: 0xae,
  TimecodeScale: 0x2ad7b1, Duration: 0x4489, Timecode: 0xe7, SimpleBlock: 0xa3, Block: 0xa1, TrackType: 0x83 } as const;
const DESCEND = new Set<number>([ID.Segment, ID.Cluster, ID.BlockGroup, ID.Info, ID.Tracks, ID.TrackEntry]);

function readId(b: Uint8Array, p: number): { id: number; len: number } | null {
  const first = b[p]; if (first === undefined || first === 0) return null;
  const len = Math.clz32(first) - 24 + 1; if (len > 4 || p + len > b.length) return null;
  let id = 0; for (let i = 0; i < len; i++) id = id * 256 + b[p + i]!;
  return { id, len };
}
function readSize(b: Uint8Array, p: number): { size: number; len: number; unknown: boolean } | null {
  const first = b[p]; if (first === undefined || first === 0) return null;
  const len = Math.clz32(first) - 24 + 1; if (len > 8 || p + len > b.length) return null;
  let v = first & (0xff >> len), allOnes = v === (0xff >> len);
  for (let i = 1; i < len; i++) { const x = b[p + i]!; v = v * 256 + x; if (x !== 0xff) allOnes = false; }
  return { size: v, len, unknown: allOnes };
}
const be = (b: Uint8Array, s: number, e: number) => { let v = 0; for (let i = s; i < e; i++) v = v * 256 + b[i]!; return v; };

function inspectWebm(b: Uint8Array): VideoInfo {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 0, scaleNs = 1_000_000, headerMs = 0, clusterTc = 0, maxMs = 0, blocks = 0, hasVideo = false, steps = 0;
  let curTrackIsVideo = false;
  while (p < b.length && steps++ < 5_000_000) {
    const id = readId(b, p); if (!id) break;
    const sz = readSize(b, p + id.len); if (!sz) break;
    const dataStart = p + id.len + sz.len;
    if (DESCEND.has(id.id)) {
      if (id.id === ID.Cluster) clusterTc = 0;
      if (id.id === ID.TrackEntry) curTrackIsVideo = false;
      p = dataStart; continue;            // step inside: nesting boundaries do not matter for scanning, and unknown sizes just work
    }
    const end = sz.unknown ? b.length : Math.min(dataStart + sz.size, b.length);
    switch (id.id) {
      case ID.TimecodeScale: scaleNs = be(b, dataStart, end) || scaleNs; break;
      case ID.Duration:
        if (end - dataStart === 8) headerMs = dv.getFloat64(dataStart) * scaleNs / 1e6;
        else if (end - dataStart === 4) headerMs = dv.getFloat32(dataStart) * scaleNs / 1e6;
        break;
      case ID.Timecode: clusterTc = be(b, dataStart, end); break;
      case ID.TrackType: if (be(b, dataStart, end) === 1) { hasVideo = true; curTrackIsVideo = true; } break;
      case ID.SimpleBlock: case ID.Block: {
        const tn = readSize(b, dataStart); if (!tn) break;                    // track number is a vint
        const rel = dv.getInt16(dataStart + tn.len);
        const ms = (clusterTc + rel) * scaleNs / 1e6; if (ms > maxMs) maxMs = ms; blocks++;
        break;
      }
    }
    void curTrackIsVideo;
    if (end <= p) break; p = end;
  }
  if (blocks === 0) throw new VideoError('unreadable', 'We could not read this video.');
  return { container: 'webm', mime: 'video/webm', durationMs: Math.round(Math.max(maxMs, headerMs)), hasVideo };
}

/* ------------------------------------------------------------------ MP4 / MOV */
interface Track { id: number; timescale: number; handler: string; ms: number }

function inspectMp4(b: Uint8Array, kind: VideoKind): VideoInfo {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tracks = new Map<number, Track>();
  const fragEndMs = new Map<number, number>();
  let mvhdMs = 0, cur: Track | null = null;
  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'moof', 'traf']);
  const u32 = (o: number) => dv.getUint32(o);
  const u64 = (o: number) => dv.getUint32(o) * 2 ** 32 + dv.getUint32(o + 4);
  const track = (id: number) => { let t = tracks.get(id); if (!t) { t = { id, timescale: 0, handler: '', ms: 0 }; tracks.set(id, t); } return t; };
  let fragTrack = 0, fragDefaultDur = 0, fragTime = new Map<number, number>();

  function walk(start: number, end: number, depth: number) {
    let p = start, guard = 0;
    while (p + 8 <= end && guard++ < 1_000_000) {
      let size = u32(p); const type = ascii(b, p + 4, p + 8); let hdr = 8;
      if (size === 1) { if (p + 16 > end) return; size = u64(p + 8); hdr = 16; } else if (size === 0) size = end - p;
      if (size < hdr || p + size > end + 0) size = Math.min(Math.max(size, hdr), end - p);   // tolerate a truncated last box
      const body = p + hdr, bodyEnd = p + size;
      if (CONTAINERS.has(type) && depth < 8) {
        if (type === 'trak') cur = null;
        walk(body, bodyEnd, depth + 1);
      } else if (type === 'mvhd' && bodyEnd - body >= 20) {
        const v = b[body]; const ts = v === 1 ? u32(body + 20) : u32(body + 12); const d = v === 1 ? u64(body + 24) : u32(body + 16);
        if (ts) mvhdMs = Math.max(mvhdMs, (d / ts) * 1000);
      } else if (type === 'tkhd') {
        const v = b[body]; cur = track(v === 1 ? u32(body + 20) : u32(body + 12));
      } else if (type === 'mdhd' && cur) {
        const v = b[body]; const ts = v === 1 ? u32(body + 20) : u32(body + 12); const d = v === 1 ? u64(body + 24) : u32(body + 16);
        cur.timescale = ts; if (ts) cur.ms = Math.max(cur.ms, (d / ts) * 1000);
      } else if (type === 'hdlr' && cur) {
        cur.handler = ascii(b, body + 8, body + 12);
      } else if (type === 'stts' && cur && cur.timescale) {
        const n = u32(body + 4); let total = 0;
        for (let i = 0; i < n && body + 8 + i * 8 + 8 <= bodyEnd; i++) total += u32(body + 8 + i * 8) * u32(body + 12 + i * 8);
        cur.ms = Math.max(cur.ms, (total / cur.timescale) * 1000);   // real sample durations beat any header claim
      } else if (type === 'tfhd') {
        const flags = u32(body) & 0xffffff; fragTrack = u32(body + 4); let o = body + 8; fragDefaultDur = 0;
        if (flags & 0x1) o += 8; if (flags & 0x2) o += 4; if (flags & 0x8) { fragDefaultDur = u32(o); }
      } else if (type === 'tfdt') {
        const v = b[body]; fragTime.set(fragTrack, v === 1 ? u64(body + 4) : u32(body + 4));
      } else if (type === 'trun') {
        const flags = u32(body) & 0xffffff; const count = u32(body + 4); let o = body + 8;
        if (flags & 0x1) o += 4; if (flags & 0x4) o += 4;
        let t = fragTime.get(fragTrack) ?? 0;
        for (let i = 0; i < count && o <= bodyEnd; i++) {
          let d = fragDefaultDur;
          if (flags & 0x100) { d = u32(o); o += 4; } if (flags & 0x200) o += 4; if (flags & 0x400) o += 4; if (flags & 0x800) o += 4;
          t += d;
        }
        fragTime.set(fragTrack, t);
        const ts = tracks.get(fragTrack)?.timescale || 0;
        if (ts) fragEndMs.set(fragTrack, Math.max(fragEndMs.get(fragTrack) ?? 0, (t / ts) * 1000));
      }
      if (size === 0 || bodyEnd <= p) break;
      p = bodyEnd;
    }
  }
  walk(0, b.length, 0);

  let ms = mvhdMs; let hasVideo = false;
  for (const t of tracks.values()) { ms = Math.max(ms, t.ms); if (t.handler === 'vide') hasVideo = true; }
  for (const v of fragEndMs.values()) ms = Math.max(ms, v);
  if (ms <= 0) throw new VideoError('unreadable', 'We could not read this video.');
  return { ...kind, durationMs: Math.round(ms), hasVideo };
}

/** Throws VideoError for anything that is not an acceptable verification video. */
export function inspectVideo(bytes: Uint8Array): VideoInfo {
  if (bytes.length > MAX_VIDEO_BYTES) throw new VideoError('too_large', 'The video must be 25 MB or smaller.');
  const kind = sniffVideo(bytes);
  if (!kind) throw new VideoError('unsupported_format', 'Upload a WebM or MP4 video.');
  let info: VideoInfo;
  try { info = kind.container === 'webm' ? inspectWebm(bytes) : inspectMp4(bytes, kind); }
  catch (e) { if (e instanceof VideoError) throw e; throw new VideoError('unreadable', 'We could not read this video.'); }
  if (!info.hasVideo) throw new VideoError('no_video', 'The file has no video track.');
  if (info.durationMs > MAX_DURATION_MS) throw new VideoError('too_long', `The video is ${(info.durationMs / 1000).toFixed(1)} seconds. The limit is 20 seconds.`);
  if (info.durationMs < MIN_DURATION_MS) throw new VideoError('too_short', 'The video is too short. Record at least a few seconds.');
  return info;
}
