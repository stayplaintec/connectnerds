import { notFound } from 'next/navigation';
import { Avatar } from '@/components/avatar';
import { Shell } from '@/components/site/shell';
import { Badge } from '@/components/ui/badge';
import { ApiError } from '@/lib/api/errors';
import { countryName, flagEmoji } from '@/lib/countries';
import { getFreelancer } from '@/lib/services/freelancers';
import { uuid } from '@/lib/validators/common';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }) {
  try { const f = await getFreelancer(uuid.parse(params.id)); return { title: f.full_name ?? 'Freelancer' }; } catch { return { title: 'Freelancer' }; }
}

export default async function FreelancerPage({ params }: { params: { id: string } }) {
  const id = uuid.safeParse(params.id);
  if (!id.success) notFound();
  let f;
  try { f = await getFreelancer(id.data); } catch (e) { if (e instanceof ApiError && e.code === 'not_found') notFound(); throw e; }
  return (
    <Shell narrow>
      <div className="flex items-center gap-5">
        <Avatar name={f.full_name} src={f.avatar_url} size={96} />
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold text-primary">{f.full_name}</h1>
          <p className="text-muted-foreground">{f.title || 'Freelancer'}</p>
          <p className="text-sm">{flagEmoji(f.country_code)} {countryName(f.country_code)}{f.timezone ? ` · ${f.timezone}` : ''}</p>
          <div className="flex gap-2 pt-1"><Badge>Verified</Badge>{f.is_available && <Badge variant="success">Available for work</Badge>}</div>
        </div>
      </div>
      {f.bio && <section className="mt-8"><h2 className="font-display text-xl font-semibold">About</h2><p className="mt-2 whitespace-pre-wrap leading-relaxed">{f.bio}</p></section>}
      {f.skills.length > 0 && <section className="mt-8"><h2 className="font-display text-xl font-semibold">Skills</h2><div className="mt-3 flex flex-wrap gap-2">{f.skills.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div></section>}
    </Shell>
  );
}
