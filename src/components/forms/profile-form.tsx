'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice, Select, Textarea } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';

interface Props {
  isFreelancer: boolean; isEmployer: boolean;
  initial: { full_name: string; title: string; bio: string; timezone: string; experience_level: string; is_available: boolean; skills: string; company_name: string; website: string; about: string };
}
type V = Props['initial'];

export function ProfileForm({ isFreelancer, isEmployer, initial }: Props) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<V>({ defaultValues: initial });

  const onSubmit = handleSubmit(async (v) => {
    setMsg(null);
    const body: Record<string, unknown> = { full_name: v.full_name };
    if (isFreelancer) Object.assign(body, {
      title: v.title, bio: v.bio, timezone: v.timezone, is_available: v.is_available,
      ...(v.experience_level ? { experience_level: v.experience_level } : {}),
      skills: v.skills.split(',').map((s) => s.trim()).filter(Boolean)
    });
    if (isEmployer) Object.assign(body, { company_name: v.company_name, website: v.website, about: v.about });
    try {
      await apiFetch('/users/profile', { method: 'PATCH', json: body });
      setMsg({ tone: 'success', text: 'Profile saved.' });
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError) {
        e.details?.forEach((d) => setError(d.path === 'skills' ? 'skills' : (d.path as keyof V), { message: d.message }));
        setMsg({ tone: 'error', text: e.message });
      } else setMsg({ tone: 'error', text: 'Could not save your profile. Try again.' });
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <Field label="Full name" htmlFor="full_name" error={errors.full_name?.message}><Input id="full_name" {...register('full_name')} /></Field>
      {isFreelancer && (<>
        <Field label="Professional title" htmlFor="title" hint="For example: WordPress developer" error={errors.title?.message}><Input id="title" maxLength={100} {...register('title')} /></Field>
        <Field label="About you" htmlFor="bio" error={errors.bio?.message}><Textarea id="bio" rows={6} maxLength={2000} {...register('bio')} /></Field>
        <Field label="Skills" htmlFor="skills" hint="Separate skills with commas. Up to 30." error={errors.skills?.message}><Input id="skills" {...register('skills')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Time zone" htmlFor="timezone" hint="For example: Africa/Accra" error={errors.timezone?.message}><Input id="timezone" {...register('timezone')} /></Field>
          <Field label="Experience level" htmlFor="experience_level"><Select id="experience_level" {...register('experience_level')}><option value="">Not set</option><option value="entry">Entry level</option><option value="intermediate">Intermediate</option><option value="expert">Expert</option></Select></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('is_available')} /> I am available for new work</label>
      </>)}
      {isEmployer && (<>
        <Field label="Company or organisation" htmlFor="company_name" error={errors.company_name?.message}><Input id="company_name" {...register('company_name')} /></Field>
        <Field label="Website" htmlFor="website" hint="Start with https://" error={errors.website?.message}><Input id="website" type="url" {...register('website')} /></Field>
        <Field label="About your business" htmlFor="about" error={errors.about?.message}><Textarea id="about" rows={5} maxLength={2000} {...register('about')} /></Field>
      </>)}
      <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : 'Save profile'}</Button>
    </form>
  );
}
