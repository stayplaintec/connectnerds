'use client';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { browserSupabase } from '@/lib/supabase/browser';

export function SignOutButton() {
  const router = useRouter();
  return <Button variant="ghost" size="sm" onClick={async () => { await browserSupabase().auth.signOut(); router.replace('/'); router.refresh(); }}>Sign out</Button>;
}
