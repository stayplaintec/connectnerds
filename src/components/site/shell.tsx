import { SiteFooter } from './footer';
import { SiteHeader } from './header';

export function Shell({ children, narrow }: { children: React.ReactNode; narrow?: boolean }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className={narrow ? 'mx-auto max-w-3xl px-5 py-10' : 'mx-auto max-w-6xl px-5 py-10'}>{children}</main>
      <SiteFooter />
    </>
  );
}
