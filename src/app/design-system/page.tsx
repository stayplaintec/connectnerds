import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatUsd } from '@/lib/money';

export const metadata = { title: 'Design system' };

const swatches = [
  ['Deep green', 'bg-primary text-primary-foreground'],
  ['Gold', 'bg-secondary text-secondary-foreground'],
  ['Warm red', 'bg-accent text-accent-foreground'],
  ['Charcoal', 'bg-charcoal text-background'],
  ['Soft grey', 'bg-muted text-foreground']
] as const;

export default function DesignSystem() {
  return (
    <main className="mx-auto max-w-4xl space-y-10 px-6 py-12">
      <h1 className="font-display text-3xl font-bold text-primary">Design system</h1>

      <section aria-labelledby="colors" className="space-y-3">
        <h2 id="colors" className="font-display text-xl font-semibold">Colors</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {swatches.map(([name, cls]) => (
            <div key={name} className={`${cls} rounded-lg p-4 text-sm font-medium`}>{name}</div>
          ))}
        </div>
      </section>

      <section aria-labelledby="buttons" className="space-y-3">
        <h2 id="buttons" className="font-display text-xl font-semibold">Buttons and badges</h2>
        <div className="flex flex-wrap gap-3">
          <Button>Fund milestone</Button>
          <Button variant="secondary">Buy Bytes</Button>
          <Button variant="accent">Report problem</Button>
          <Button variant="outline">Save draft</Button>
          <Button variant="destructive">Remove job</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>Verified</Badge>
          <Badge variant="gold">Funded</Badge>
          <Badge variant="success">Approved</Badge>
          <Badge variant="warning">Pending verification</Badge>
          <Badge variant="destructive">Rejected</Badge>
        </div>
      </section>

      <section aria-labelledby="cards" className="space-y-3">
        <h2 id="cards" className="font-display text-xl font-semibold">Card</h2>
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Build a Shopify store</CardTitle>
            <p className="text-sm text-muted-foreground">Fixed price, paid in milestones.</p>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="font-display text-2xl font-bold">{formatUsd(120000)}</span>
            <Badge variant="outline">Ghana</Badge>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
