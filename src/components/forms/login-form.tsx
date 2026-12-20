'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, Notice } from '@/components/ui/form';
import { browserSupabase } from '@/lib/supabase/browser';
import { loginForm } from '@/lib/validators/forms';

type V = z.infer<typeof loginForm>;

export function LoginForm({ next, notice, home = '/dashboard', allowedPrefix = '/dashboard' }: { next?: string; notice?: string; home?: string; allowedPrefix?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<V>({ resolver: zodResolver(loginForm) });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const { error } = await browserSupabase().auth.signInWithPassword(v);
    if (error) {
      setError(/not confirmed/i.test(error.message) ? 'Confirm your email first. Check your inbox for the link.' : 'Email or password is incorrect.');
      return;
    }
    router.replace(next && next.startsWith(allowedPrefix) ? next : home);
    router.refresh();
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {notice && <Notice tone="warning">{notice}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Email" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register('email')} /></Field>
      <Field label="Password" htmlFor="password" error={errors.password?.message}><Input id="password" type="password" autoComplete="current-password" {...register('password')} /></Field>
      <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
    </form>
  );
}
