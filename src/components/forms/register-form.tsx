'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice, Select } from '@/components/ui/form';
import { ApiClientError, apiFetch } from '@/lib/api/client';
import { AFRICAN_COUNTRIES, OTHER_COUNTRIES } from '@/lib/countries';
import { registerForm } from '@/lib/validators/forms';

type V = z.infer<typeof registerForm>;

export function RegisterForm({ initialType }: { initialType: 'employer' | 'freelancer' }) {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, watch, setError: setFieldError, formState: { errors, isSubmitting } } =
    useForm<V>({ resolver: zodResolver(registerForm), defaultValues: { account_type: initialType, country_code: '' } });
  const type = watch('account_type');

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    try {
      await apiFetch('/auth/register', { method: 'POST', json: v });
      setDone(v.email);
    } catch (e) {
      if (e instanceof ApiClientError) {
        e.details?.forEach((d) => setFieldError(d.path as keyof V, { message: d.message }));
        setError(e.message);
      } else setError('Something went wrong. Try again.');
    }
  });

  if (done) return <Notice tone="success"><p className="font-medium">Check your email.</p><p className="mt-1">We sent a confirmation link to {done}. Open it to finish creating your account.</p></Notice>;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Notice tone="error">{error}</Notice>}
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1.5 text-sm font-medium">I want to</legend>
        {(['employer', 'freelancer'] as const).map((t) => (
          <label key={t} className="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
            <input type="radio" value={t} {...register('account_type')} /> {t === 'employer' ? 'Hire freelancers' : 'Find work'}
          </label>
        ))}
      </fieldset>
      <Field label="Full name" htmlFor="full_name" error={errors.full_name?.message}><Input id="full_name" autoComplete="name" {...register('full_name')} /></Field>
      <Field label="Email" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register('email')} /></Field>
      <Field label="Password" htmlFor="password" hint="At least 10 characters." error={errors.password?.message}><Input id="password" type="password" autoComplete="new-password" {...register('password')} /></Field>
      <Field label="Country" htmlFor="country_code" hint={type === 'freelancer' ? 'Freelancers must be based in Africa.' : undefined} error={errors.country_code?.message}>
        <Select id="country_code" {...register('country_code')}>
          <option value="">Choose your country</option>
          <optgroup label="Africa">{Object.entries(AFRICAN_COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</optgroup>
          {type === 'employer' && <optgroup label="Elsewhere">{Object.entries(OTHER_COUNTRIES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</optgroup>}
        </Select>
      </Field>
      <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating account…' : 'Create account'}</Button>
    </form>
  );
}
