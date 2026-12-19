import { Notice } from '@/components/ui/form';

const COPY: Record<string, { tone: 'info' | 'warning' | 'error' | 'success'; text: string }> = {
  unpaid: { tone: 'warning', text: 'Your account is not verified yet. You can set up your profile now. Listing and publishing unlock after verification, which opens in the next release.' },
  pending_payment: { tone: 'warning', text: 'Your activation payment is pending.' },
  awaiting_verification: { tone: 'warning', text: 'Record your verification video to continue.' },
  pending_verification: { tone: 'info', text: 'Your verification is being reviewed.' },
  resubmission_requested: { tone: 'warning', text: 'We need you to resubmit your verification video.' },
  rejected: { tone: 'error', text: 'Your verification was not approved. Contact support for next steps.' }
};

export function VerificationBanner({ status }: { status: string }) {
  const c = COPY[status];
  return c ? <Notice tone={c.tone}>{c.text}</Notice> : null;
}
