'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice, Select, Textarea } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';
import { AFRICAN_COUNTRIES } from '@/lib/countries';
import { parseUsdToCents } from '@/lib/money';

export interface JobFormValues { title: string; description: string; category_id: string; skills: string; budget: string; experience_level: string; country_preference: string; deadline: string; positions: number }
interface Cat { id: string; name: string; parent_id: string | null }

export function JobForm({ cats, jobId, initial, canEditStatus }: { cats: Cat[]; jobId?: string; initial?: JobFormValues; canEditStatus?: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: 'error' | 'warning'; text: string } | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<JobFormValues>({
    defaultValues: initial ?? { title: '', description: '', category_id: '', skills: '', budget: '', experience_level: 'intermediate', country_preference: '', deadline: '', positions: 1 }
  });
  const parents = cats.filter((c) => !c.parent_id);

  async function submit(v: JobFormValues, publish: boolean) {
    setMsg(null);
    let cents: number;
    try { cents = parseUsdToCents(v.budget); } catch { return setError('budget', { message: 'Enter a price in USD, for example 250 or 250.50.' }); }
    const body = {
      title: v.title, description: v.description, category_id: v.category_id,
      skills: v.skills.split(',').map((s) => s.trim()).filter(Boolean),
      budget_usd_cents: cents, experience_level: v.experience_level,
      country_preference: v.country_preference || null, deadline: v.deadline || null, positions: Number(v.positions) || 1
    };
    try {
      const res = jobId
        ? await apiFetch<{ id: string }>(`/jobs/${jobId}`, { method: 'PATCH', json: body })
        : await apiFetch<{ id: string }>('/jobs', { method: 'POST', json: { ...body, publish } });
      router.push(`/jobs/${res.data.id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError) {
        const map: Record<string, keyof JobFormValues> = { budget_usd_cents: 'budget' };
        e.details?.forEach((d) => { const k = (map[d.path] ?? d.path.split('.')[0]) as keyof JobFormValues; setError(k, { message: d.message }); });
        setMsg({ tone: e.code === 'verification_required' ? 'warning' : 'error', text: e.message });
      } else setMsg({ tone: 'error', text: 'Could not save the job. Try again.' });
    }
  }

  return (
    <form onSubmit={(e) => e.preventDefault()} className="space-y-4" noValidate>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Field label="Job title" htmlFor="title" hint="10 to 120 characters." error={errors.title?.message}><Input id="title" maxLength={120} {...register('title')} /></Field>
      <Field label="Description" htmlFor="description" hint="What needs to be delivered? At least 50 characters." error={errors.description?.message}><Textarea id="description" rows={8} maxLength={8000} {...register('description')} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="category_id" error={errors.category_id?.message}>
          <Select id="category_id" {...register('category_id')}>
            <option value="">Choose a category</option>
            {parents.map((p) => (
              <optgroup key={p.id} label={p.name}>
                <option value={p.id}>{p.name} (general)</option>
                {cats.filter((c) => c.parent_id === p.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Fixed price (USD)" htmlFor="budget" hint="Between $5 and $100,000." error={errors.budget?.message}><Input id="budget" inputMode="decimal" placeholder="250" {...register('budget')} /></Field>
      </div>
      <Field label="Skills needed" htmlFor="skills" hint="Separate with commas. Up to 15." error={errors.skills?.message}><Input id="skills" placeholder="WordPress, SEO, Figma" {...register('skills')} /></Field>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Experience" htmlFor="experience_level"><Select id="experience_level" {...register('experience_level')}><option value="entry">Entry level</option><option value="intermediate">Intermediate</option><option value="expert">Expert</option></Select></Field>
        <Field label="Preferred country" htmlFor="country_preference"><Select id="country_preference" {...register('country_preference')}><option value="">Anywhere</option>{Object.entries(AFRICAN_COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></Field>
        <Field label="Deadline" htmlFor="deadline" error={errors.deadline?.message}><Input id="deadline" type="date" {...register('deadline')} /></Field>
        <Field label="Freelancers needed" htmlFor="positions" error={errors.positions?.message}><Input id="positions" type="number" min={1} max={50} {...register('positions', { valueAsNumber: true })} /></Field>
      </div>
      <div className="flex flex-wrap gap-3 pt-2">
        {jobId ? (
          <Button type="button" disabled={isSubmitting || canEditStatus === false} onClick={handleSubmit((v) => submit(v, false))}>Save changes</Button>
        ) : (<>
          <Button type="button" variant="secondary" disabled={isSubmitting} onClick={handleSubmit((v) => submit(v, true))}>Publish job</Button>
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={handleSubmit((v) => submit(v, false))}>Save as draft</Button>
        </>)}
      </div>
    </form>
  );
}
