import Link from 'next/link';
import { Notice } from '@/components/ui/form';

const COPY: Record<string, { tone: 'info' | 'warning' | 'error' | 'success'; text: string; href?: string; cta?: string }> = {
  unpaid: { tone: 'warning', text: 'Activate your account to start verification. You can set up your profile in the meantime.', href: '/dashboard/activate', cta: 'Activate account' },
  pending_payment: { tone: 'warning', text: 'Your activation payment has not been confirmed yet.', href: '/dashboard/activate', cta: 'Pay now' },
  awaiting_verification: { tone: 'warning', text: 'Payment received. Record your verification video to continue.', href: '/dashboard/verification', cta: 'Record video' },
  pending_verification: { tone: 'info', text: 'Your verification video is being reviewed.' },
  resubmission_requested: { tone: 'warning', text: 'We need you to record your verification video again.', href: '/dashboard/verification', cta: 'Record again' },
  rejected: { tone: 'error', text: 'Your verification was not approved. Contact support for next steps.', href: '/dashboard/verification', cta: 'See details' }
};

export function VerificationBanner({ status }: { status: string }) {
  const c = COPY[status];
  if (!c) return null;
  return (
    <Notice tone={c.tone}>
      <div className="flex flex-wrap items-center justify-between gap-3"><span>{c.text}</span>
        {c.href && <Link href={c.href} className="font-medium text-primary underline underline-offset-4">{c.cta}</Link>}</div>
    </Notice>
  );
}
