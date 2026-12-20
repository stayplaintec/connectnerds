import Link from 'next/link';
import { redirect } from 'next/navigation';
import { VideoRecorder } from '@/components/forms/video-recorder';
import { Notice } from '@/components/ui/form';
import { buttonVariants } from '@/components/ui/button';
import { requirePrincipal } from '@/lib/auth/session';
import { countryName } from '@/lib/countries';
import { getOwnProfile } from '@/lib/services/profiles';
import { getVerificationStatus } from '@/lib/services/verification';

export const metadata = { title: 'Verification' };

export default async function VerificationPage() {
  const p = await requirePrincipal();
  if (!p.roles.includes('employer') && !p.roles.includes('freelancer')) redirect('/staff/verifications');
  const [me, v] = await Promise.all([getOwnProfile(p), getVerificationStatus(p.id)]);
  const isFreelancer = p.roles.includes('freelancer');
  const skills = me.freelancer?.skills ?? [];
  const script = isFreelancer
    ? `Hello, my name is ${me.full_name ?? '[your full name]'}. I live in ${countryName(me.country_code) || '[your country]'}. My skills are ${skills.length ? skills.slice(0, 4).join(', ') : '[your main skills]'}.`
    : `Hello, my name is ${me.full_name ?? '[your full name]'}. I am based in ${countryName(me.country_code) || '[your country]'}. I am joining ConnectNerds to hire freelancers.`;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-bold text-primary">Identity verification</h1>
      {!v.activated && (<div className="space-y-3"><Notice tone="warning">Activate your account first, then record your video.</Notice><Link href="/dashboard/activate" className={buttonVariants()}>Activate my account</Link></div>)}
      {v.status === 'approved' && <Notice tone="success">You are verified. Your badge is live.</Notice>}
      {v.status === 'pending_verification' && <Notice tone="info">Your video is being reviewed. We will notify you when there is a decision.</Notice>}
      {v.status === 'rejected' && <Notice tone="error"><p className="font-medium">Your verification was not approved.</p>{v.latest?.note && <p className="mt-1">{v.latest.note}</p>}<p className="mt-1">Contact support if you think this is a mistake.</p></Notice>}
      {v.status === 'resubmission_requested' && <Notice tone="warning"><p className="font-medium">Please record your video again.</p>{v.latest?.note && <p className="mt-1">{v.latest.note}</p>}</Notice>}
      {v.can_submit && <VideoRecorder script={script} />}
    </div>
  );
}
