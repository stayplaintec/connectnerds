import { NextResponse, type NextRequest } from 'next/server';
import { serverSupabase } from '@/lib/supabase/server';

// Email-confirmation landing: exchanges the one-time code for a session, then sends the user to their dashboard.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  if (code) {
    const { error } = await serverSupabase().auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  return NextResponse.redirect(new URL('/login?error=confirm', req.url));
}
