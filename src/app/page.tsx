import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

// Phase 1 placeholder. The real homepage (CMS-driven) arrives in Phase 2.
export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6">
      <h1 className="font-display text-4xl font-bold tracking-tight text-primary sm:text-5xl">
        Connecting African talent with global opportunities.
      </h1>
      <p className="max-w-prose text-muted-foreground">
        Foundation build (Phase 1). The marketplace, verification and payments are added in later phases.
      </p>
      <div className="flex gap-3">
        <Link href="/design-system" className={buttonVariants()}>View design system</Link>
      </div>
    </main>
  );
}
