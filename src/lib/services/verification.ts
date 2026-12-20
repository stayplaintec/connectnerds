import { randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/api/errors';
import { decodeCursor, encodeCursor } from '@/lib/api/pagination';
import { hasStaffPermission, type Principal, type StaffPermission } from '@/lib/api/permissions';
import { rateLimit } from '@/lib/api/rate-limit';
import { inspectVideo, MAX_VIDEO_BYTES, VideoError } from '@/lib/media/duration';
import { adminClient } from '@/lib/supabase/admin';

export const VIDEO_BUCKET = 'verification-videos';
const SIGNED_VIEW_SECONDS = 60;
const EXT: Record<string, string> = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
const baseMime = (t: string) => t.split(';')[0]!.trim().toLowerCase();

/* ------------------------------------------------------------------ user side */
export async function getVerificationStatus(userId: string) {
  const db = adminClient();
  const [{ data: profile }, { data: latest }] = await Promise.all([
    db.from('profiles').select('verification_status,activation_paid_at,verified_at').eq('id', userId).maybeSingle(),
    db.from('user_verifications').select('status,reviewer_note,reviewed_at,created_at,video_duration_ms').eq('user_id', userId).is('superseded_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  ]);
  if (!profile) throw new ApiError('not_found', 'No profile found for this account.');
  return {
    status: profile.verification_status as string,
    activated: !!profile.activation_paid_at,
    can_submit: !!profile.activation_paid_at && ['awaiting_verification', 'resubmission_requested'].includes(profile.verification_status),
    verified_at: profile.verified_at,
    latest: latest ? { status: latest.status, note: latest.reviewer_note, reviewed_at: latest.reviewed_at, submitted_at: latest.created_at, duration_ms: latest.video_duration_ms } : null
  };
}

async function assertCanSubmit(userId: string) {
  const s = await getVerificationStatus(userId);
  if (!s.activated) throw new ApiError('forbidden', 'Pay the activation fee before recording your video.');
  if (!s.can_submit) throw new ApiError('conflict', s.status === 'approved' ? 'You are already verified.' : 'Your verification cannot be submitted right now.');
}

/** Direct-to-storage upload: the browser sends the file straight to a private bucket using a one-time signed URL. */
export async function createUploadUrl(p: Principal, input: { content_type: string; size: number }) {
  const type = baseMime(input.content_type);
  if (!EXT[type]) throw new ApiError('validation_error', 'Upload a WebM or MP4 video.', [{ path: 'content_type', message: 'Unsupported video type.' }]);
  if (input.size > MAX_VIDEO_BYTES) throw new ApiError('validation_error', 'The video must be 25 MB or smaller.', [{ path: 'size', message: 'Too large.' }]);
  await assertCanSubmit(p.id);
  await rateLimit('verification_upload', p.id, 10, 3600);
  const path = `${p.id}/${randomUUID()}.${EXT[type]}`;
  const { data, error } = await adminClient().storage.from(VIDEO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new ApiError('internal_error', 'Could not prepare the upload. Try again.');
  return { path, token: data.token, bucket: VIDEO_BUCKET, max_bytes: MAX_VIDEO_BYTES, expires_in_seconds: 7200 };
}

/**
 * Validates the uploaded file on the server (D6): size, real container type and real duration. Only then is the
 * submission recorded. Anything invalid is deleted from storage immediately.
 */
export async function submitVideo(p: Principal, input: { path: string; consent: boolean }) {
  if (!input.consent) throw new ApiError('validation_error', 'You must agree to the verification video terms.', [{ path: 'consent', message: 'Consent is required.' }]);
  if (!input.path.startsWith(`${p.id}/`) || input.path.includes('..') || input.path.split('/').length !== 2)
    throw new ApiError('validation_error', 'Invalid upload.', [{ path: 'path', message: 'Unknown file.' }]);
  await assertCanSubmit(p.id);
  await rateLimit('verification_submit', p.id, 10, 3600);

  const storage = adminClient().storage.from(VIDEO_BUCKET);
  const { data: blob, error: dlErr } = await storage.download(input.path);
  if (dlErr || !blob) throw new ApiError('validation_error', 'We could not find your uploaded video. Upload it again.', [{ path: 'path', message: 'File missing.' }]);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  let info;
  try { info = inspectVideo(bytes); }
  catch (e) {
    await storage.remove([input.path]);
    if (e instanceof VideoError) throw new ApiError('validation_error', e.message, [{ path: 'video', message: e.message }]);
    throw e;
  }
  const { data, error } = await adminClient().rpc('submit_verification', {
    p_user: p.id, p_path: input.path, p_duration_ms: info.durationMs, p_size: bytes.length, p_mime: info.mime, p_consent: true
  });
  if (error) {
    await storage.remove([input.path]);
    const m = /consent_required|activation_required|not_accepting_submissions|account_not_active/.exec(error.message)?.[0];
    if (m) throw new ApiError(m === 'consent_required' ? 'validation_error' : 'conflict', 'Your verification cannot be submitted right now.');
    throw new ApiError('internal_error', 'Could not save your video. Try again.');
  }
  return { verification_id: data as string, duration_ms: info.durationMs, status: 'pending_verification' };
}

/* ------------------------------------------------------------------ reviewer side */
/** Reviewers handle identity videos, so a second factor is mandatory (Decision 3). */
export function assertReviewer(p: Principal, perm: StaffPermission) {
  if (!hasStaffPermission(p, perm)) throw new ApiError('forbidden', 'You do not have permission to do this.');
  if (p.aal !== 'aal2') throw new ApiError('mfa_required', 'Two-factor authentication is required to review verifications.');
}

export async function listQueue(p: Principal, q: { status: string; limit: number; cursor?: string }) {
  assertReviewer(p, 'review_verification');
  const offset = q.cursor ? Number(decodeCursor(q.cursor).o) : 0;
  if (!Number.isInteger(offset) || offset < 0) throw new ApiError('validation_error', 'Invalid cursor.');
  const { data, error } = await adminClient().from('user_verifications')
    .select('id,status,created_at,video_duration_ms,user:profiles!user_verifications_user_id_fkey(id,full_name,country_code,account_type)')
    .eq('status', q.status).is('superseded_at', null).order('created_at', { ascending: true }).range(offset, offset + q.limit);
  if (error) throw new ApiError('internal_error', 'Could not load the queue.');
  const rows = data ?? [];
  return { items: rows.slice(0, q.limit), next_cursor: rows.length > q.limit ? encodeCursor({ o: offset + q.limit }) : null };
}

export async function getReview(p: Principal, id: string) {
  assertReviewer(p, 'review_verification');
  const db = adminClient();
  const { data: v } = await db.from('user_verifications')
    .select('id,status,created_at,video_duration_ms,video_size_bytes,video_mime,reviewer_note,reviewed_at,superseded_at,consent_given_at,user:profiles!user_verifications_user_id_fkey(id,full_name,country_code,account_type,account_status,activation_paid_at)')
    .eq('id', id).maybeSingle();
  if (!v) throw new ApiError('not_found', 'Verification not found.');
  const user = v.user as unknown as { id: string };
  const { data: skills } = await db.from('freelancer_skills').select('skill').eq('user_id', user.id);
  return { ...v, skills: (skills ?? []).map((s) => s.skill) };
}

/** Every view is audited, and the link works for 60 seconds only. */
export async function createViewUrl(p: Principal, id: string) {
  assertReviewer(p, 'review_verification');
  await rateLimit('verification_view', p.id, 60, 3600);
  const db = adminClient();
  const { data: v } = await db.from('user_verifications').select('id,video_path,video_deleted_at,user_id').eq('id', id).maybeSingle();
  if (!v || !v.video_path || v.video_deleted_at) throw new ApiError('not_found', 'The video is not available.');
  if (v.user_id === p.id) throw new ApiError('forbidden', 'You cannot review your own verification.');
  const { data, error } = await db.storage.from(VIDEO_BUCKET).createSignedUrl(v.video_path, SIGNED_VIEW_SECONDS);
  if (error || !data) throw new ApiError('internal_error', 'Could not open the video.');
  await db.from('audit_logs').insert({ actor_id: p.id, action: 'verification.video_view', target_type: 'verification', target_id: id, metadata: { subject_user_id: v.user_id } });
  return { url: data.signedUrl, expires_in_seconds: SIGNED_VIEW_SECONDS };
}

const DECISION_PERMISSION: Record<string, StaffPermission> = {
  approve: 'review_verification', reject: 'review_verification', request_resubmission: 'review_verification', suspend: 'suspend_users', reinstate: 'suspend_users'
};
export const DECISIONS = Object.keys(DECISION_PERMISSION) as ['approve', 'reject', 'request_resubmission', 'suspend', 'reinstate'];

export async function decide(p: Principal, id: string, decision: string, note?: string) {
  const perm = DECISION_PERMISSION[decision];
  if (!perm) throw new ApiError('validation_error', 'Unknown decision.');
  assertReviewer(p, perm);
  const { data, error } = await adminClient().rpc('review_verification', { p_verification: id, p_reviewer: p.id, p_decision: decision, p_note: note?.trim() || null });
  if (error) {
    const m = error.message;
    if (/note_required/.test(m)) throw new ApiError('validation_error', 'A note is required for this decision.', [{ path: 'note', message: 'Add a note.' }]);
    if (/not_pending/.test(m)) throw new ApiError('conflict', 'This submission has already been decided or replaced.');
    if (/activation_required/.test(m)) throw new ApiError('conflict', 'This user has not paid the activation fee.');
    if (/cannot_review_own/.test(m)) throw new ApiError('forbidden', 'You cannot review your own verification.');
    if (/verification_not_found/.test(m)) throw new ApiError('not_found', 'Verification not found.');
    throw new ApiError('internal_error', 'Could not save the decision.');
  }
  return data as { decision: string; user_id: string };
}
