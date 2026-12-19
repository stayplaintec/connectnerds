import { cn } from '@/lib/utils';

export function Avatar({ name, src, size = 40, className }: { name?: string | null; src?: string | null; size?: number; className?: string }) {
  const initials = (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={name ? `${name}'s photo` : 'Profile photo'} width={size} height={size} className={cn('rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className={cn('inline-flex items-center justify-center rounded-full bg-primary font-display font-semibold text-primary-foreground', className)} style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>
  );
}
