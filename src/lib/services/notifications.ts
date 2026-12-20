import { adminClient } from '@/lib/supabase/admin';

export async function listNotifications(userId: string, limit = 20) {
  const { data } = await adminClient().from('notifications').select('id,type,title,body,read_at,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(limit);
  return data ?? [];
}
