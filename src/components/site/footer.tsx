import Link from 'next/link';

const cols = [
  ['Marketplace', [['Find jobs', '/jobs'], ['Find freelancers', '/freelancers'], ['Pricing', '/pricing']]],
  ['Company', [['About', '/about'], ['How it works', '/how-it-works'], ['Safety', '/safety'], ['FAQs', '/faqs']]]
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-20 bg-charcoal text-background">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-3">
        <div className="space-y-2">
          <p className="font-display text-lg font-bold">ConnectNerds</p>
          <p className="max-w-xs text-sm text-background/70">Connecting African talent with global opportunities. Fixed-price work, quoted in USD.</p>
        </div>
        {cols.map(([title, items]) => (
          <nav key={title} aria-label={title} className="space-y-2 text-sm">
            <p className="font-medium">{title}</p>
            <ul className="space-y-1.5 text-background/70">{items.map(([l, h]) => <li key={h}><Link href={h} className="hover:text-secondary">{l}</Link></li>)}</ul>
          </nav>
        ))}
      </div>
      <p className="border-t border-background/15 px-5 py-4 text-center text-xs text-background/60">© {new Date().getFullYear()} ConnectNerds</p>
    </footer>
  );
}
