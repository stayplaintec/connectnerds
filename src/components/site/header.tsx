import Link from 'next/link';
import { getCurrentPrincipal, homeFor } from '@/lib/auth/session';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const links = [['Find jobs', '/jobs'], ['Find freelancers', '/freelancers'], ['How it works', '/how-it-works'], ['Pricing', '/pricing']] as const;

export async function SiteHeader() {
  const p = await getCurrentPrincipal();
  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
        <Link href="/" className="font-display text-xl font-bold tracking-tight text-primary">ConnectNerds</Link>
        <nav aria-label="Main" className="order-3 flex w-full gap-5 overflow-x-auto text-sm sm:order-none sm:w-auto">
          {links.map(([label, href]) => <Link key={href} href={href} className="whitespace-nowrap py-1 hover:text-primary">{label}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          {p ? (
            <Link href={homeFor(p)} className={buttonVariants({ size: 'sm' })}>Dashboard</Link>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>Sign in</Link>
              <Link href="/register" className={buttonVariants({ size: 'sm' })}>Create account</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
