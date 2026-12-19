import Link from 'next/link';
import { Avatar } from '@/components/avatar';
import { Badge } from '@/components/ui/badge';
import { countryName, flagEmoji } from '@/lib/countries';

interface F { id: string; full_name: string | null; country_code: string | null; avatar_url: string | null; title: string | null; skills: string[]; is_available: boolean }

export function FreelancerCard({ f }: { f: F }) {
  return (
    <article className="flex gap-4 rounded-lg border bg-card p-5">
      <Avatar name={f.full_name} src={f.avatar_url} size={56} />
      <div className="min-w-0 space-y-1.5">
        <h3 className="font-display text-base font-semibold"><Link href={`/freelancers/${f.id}`} className="hover:text-primary">{f.full_name}</Link></h3>
        <p className="truncate text-sm text-muted-foreground">{f.title || 'Freelancer'}</p>
        <p className="text-xs text-muted-foreground">{flagEmoji(f.country_code)} {countryName(f.country_code)}</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          <Badge>Verified</Badge>
          {f.is_available && <Badge variant="success">Available</Badge>}
          {f.skills.slice(0, 3).map((s) => <Badge key={s} variant="outline">{s}</Badge>)}
        </div>
      </div>
    </article>
  );
}
