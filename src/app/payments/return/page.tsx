import { redirect } from 'next/navigation';
import { Shell } from '@/components/site/shell';
import { PaymentReturn } from '@/components/forms/payment-return';
import { getCurrentPrincipal } from '@/lib/auth/session';
import { referenceParam } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payment status' };

export default async function PaymentReturnPage({ searchParams }: { searchParams: { reference?: string; trxref?: string } }) {
  if (!(await getCurrentPrincipal())) redirect('/login');
  const ref = referenceParam.safeParse(searchParams.reference ?? searchParams.trxref);
  return (
    <Shell narrow>
      <h1 className="font-display text-3xl font-bold text-primary">Payment status</h1>
      <div className="mt-6">{ref.success ? <PaymentReturn reference={ref.data} /> : <p className="text-sm">We could not find that payment. Return to your dashboard and try again.</p>}</div>
    </Shell>
  );
}
