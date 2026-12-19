import { AvatarUploader } from '@/components/forms/avatar-uploader';
import { ProfileForm } from '@/components/forms/profile-form';
import { VerificationBanner } from '@/components/site/verification-banner';
import { requirePrincipal } from '@/lib/auth/session';
import { getOwnProfile } from '@/lib/services/profiles';

export const metadata = { title: 'Your profile' };

export default async function ProfilePage() {
  const p = await requirePrincipal();
  const me = await getOwnProfile(p);
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="font-display text-3xl font-bold text-primary">Your profile</h1>
      <VerificationBanner status={me.verification_status} />
      <AvatarUploader name={me.full_name} src={me.avatar_url} />
      <ProfileForm
        isFreelancer={p.roles.includes('freelancer')} isEmployer={p.roles.includes('employer')}
        initial={{
          full_name: me.full_name ?? '', title: me.freelancer?.title ?? '', bio: me.freelancer?.bio ?? '', timezone: me.freelancer?.timezone ?? '',
          experience_level: me.freelancer?.experience_level ?? '', is_available: me.freelancer?.is_available ?? true, skills: (me.freelancer?.skills ?? []).join(', '),
          company_name: me.employer?.company_name ?? '', website: me.employer?.website ?? '', about: me.employer?.about ?? ''
        }}
      />
    </div>
  );
}
