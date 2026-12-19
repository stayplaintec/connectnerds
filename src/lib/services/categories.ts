import { adminClient } from '@/lib/supabase/admin';

export async function listTopCategories() {
  try {
    const { data } = await adminClient().from('categories').select('id,slug,name,parent_id').eq('is_active', true).is('parent_id', null).order('sort_order');
    return data ?? [];
  } catch { return []; }
}
export async function listAllCategories() {
  try {
    const { data } = await adminClient().from('categories').select('id,slug,name,parent_id').eq('is_active', true).order('sort_order');
    return data ?? [];
  } catch { return []; }
}
