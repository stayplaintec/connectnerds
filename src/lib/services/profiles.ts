import { ApiError } from '@/lib/api/errors';
import type { Principal } from '@/lib/api/permissions';
import { adminClient, avatarUrl } from '@/lib/supabase/admin';
import { dedupeSkills } from '@/lib/skills';
import { AVATAR_MAX_BYTES, sniffImage } from '@/lib/media/sniff';
import type { z } from 'zod';
import type { profileUpdateInput } from '@/lib/validators/user';

type ProfileUpdate = z.infer<typeof profileUpdateInput>;

export async function getOwnProfile(p: Principal) {
  const db = adminClient();
  const { data: profile } = await db.from('profiles')
    .select('full_name,country_code,account_type,avatar_path,verification_status,account_status').eq('id', p.id).maybeSingle();
  if (!profile) throw new ApiError('not_found', 'No profile found for this account.');
  const [{ data: freelancer }, { data: employer }, { data: skills }] = await Promise.all([
    db.from('freelancer_profiles').select('title,bio,timezone,experience_level,is_available').eq('user_id', p.id).maybeSingle(),
    db.from('employer_profiles').select('company_name,website,about').eq('user_id', p.id).maybeSingle(),
    db.from('freelancer_skills').select('skill').eq('user_id', p.id)
  ]);
  return {
    id: p.id, email: p.email, roles: p.roles, ...profile, avatar_url: avatarUrl(profile.avatar_path),
    freelancer: freelancer ? { ...freelancer, skills: (skills ?? []).map((s) => s.skill).sort() } : null,
    employer: employer ?? null
  };
}

export async function updateOwnProfile(p: Principal, input: ProfileUpdate) {
  const db = adminClient();
  const isFreelancer = p.roles.includes('freelancer');
  const isEmployer = p.roles.includes('employer');
  const f = { title: input.title, bio: input.bio, timezone: input.timezone, experience_level: input.experience_level, is_available: input.is_available };
  const e = { company_name: input.company_name, website: input.website === '' ? null : input.website, about: input.about };
  const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

  if (!isFreelancer && (Object.keys(defined(f)).length || input.skills)) throw new ApiError('forbidden', 'Only freelancers have these profile fields.');
  if (!isEmployer && Object.keys(defined(e)).length) throw new ApiError('forbidden', 'Only employers have these profile fields.');

  if (input.full_name) await db.from('profiles').update({ full_name: input.full_name }).eq('id', p.id);
  if (isFreelancer && Object.keys(defined(f)).length) {
    const { error } = await db.from('freelancer_profiles').update(defined(f)).eq('user_id', p.id);
    if (error) throw new ApiError('internal_error', 'Could not save your profile.');
  }
  if (isEmployer && Object.keys(defined(e)).length) {
    const { error } = await db.from('employer_profiles').update(defined(e)).eq('user_id', p.id);
    if (error) throw new ApiError('internal_error', 'Could not save your profile.');
  }
  if (isFreelancer && input.skills) {
    const unique = dedupeSkills(input.skills);
    await db.from('freelancer_skills').delete().eq('user_id', p.id);
    if (unique.length) {
      const { error } = await db.from('freelancer_skills').insert(unique.map((skill) => ({ user_id: p.id, skill })));
      if (error) throw new ApiError('internal_error', 'Could not save your skills.');
    }
  }
  return getOwnProfile(p);
}

/** Validates by size and magic bytes (never the client's MIME type or file name), stores under the owner's folder. */
export async function setAvatar(p: Principal, file: File) {
  if (file.size === 0) throw new ApiError('validation_error', 'Choose an image to upload.');
  if (file.size > AVATAR_MAX_BYTES) throw new ApiError('validation_error', 'The image must be 5 MB or smaller.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) throw new ApiError('validation_error', 'Upload a JPG, PNG or WebP image.');

  const db = adminClient();
  const path = `${p.id}/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await db.storage.from('avatars').upload(path, bytes, { contentType: kind.mime, upsert: false, cacheControl: '31536000' });
  if (error) throw new ApiError('internal_error', 'Could not upload the image. Try again.');

  const { data: before } = await db.from('profiles').select('avatar_path').eq('id', p.id).maybeSingle();
  const { error: uErr } = await db.from('profiles').update({ avatar_path: path }).eq('id', p.id);
  if (uErr) { await db.storage.from('avatars').remove([path]); throw new ApiError('internal_error', 'Could not save your photo.'); }
  if (before?.avatar_path && before.avatar_path !== path) await db.storage.from('avatars').remove([before.avatar_path]);
  return { avatar_url: avatarUrl(path) };
}
