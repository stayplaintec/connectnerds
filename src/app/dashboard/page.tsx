import { redirect } from 'next/navigation';
import { homeFor, requirePrincipal } from '@/lib/auth/session';

export default async function DashboardIndex() {
  redirect(homeFor(await requirePrincipal()));
}
