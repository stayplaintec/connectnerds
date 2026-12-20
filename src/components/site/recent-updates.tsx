import { listNotifications } from '@/lib/services/notifications';

/** Minimal notification list. The bell, realtime updates and email arrive in Phase 6. */
export async function RecentUpdates({ userId }: { userId: string }) {
  const items = (await listNotifications(userId, 5).catch(() => [])).filter((n) => !n.read_at || Date.now() - new Date(n.created_at).getTime() < 14 * 86400_000);
  if (!items.length) return null;
  return (
    <section aria-labelledby="updates" className="rounded-lg border bg-card p-5">
      <h2 id="updates" className="font-display text-lg font-semibold">Recent updates</h2>
      <ul className="mt-3 space-y-3">{items.map((n) => (
        <li key={n.id} className="text-sm"><p className="font-medium">{n.title}</p>{n.body && <p className="text-muted-foreground">{n.body}</p>}<p className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p></li>
      ))}</ul>
    </section>
  );
}
