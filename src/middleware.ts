import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/** Refreshes the Supabase session cookie and gates /dashboard. Real authorization is re-checked server-side on every page and API call. */
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list: { name: string; value: string; options: CookieOptions }[]) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      }
    }
  });
  const { data } = await supabase.auth.getUser();
  const path = req.nextUrl.pathname;
  const staffArea = path.startsWith('/staff') && !path.startsWith('/staff/login');
  if (!data.user && (path.startsWith('/dashboard') || staffArea)) {
    const url = req.nextUrl.clone();
    url.pathname = staffArea ? '/staff/login' : '/login';
    url.searchParams.set('next', req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = { matcher: ['/dashboard/:path*', '/staff/:path*', '/login', '/register'] };
