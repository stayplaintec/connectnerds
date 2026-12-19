import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { ApiError } from '@/lib/api/errors';
import { adminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const GET = route('public', async () => {
  const { data, error } = await adminClient()
    .from('categories')
    .select('id,parent_id,slug,name,sort_order')
    .eq('is_active', true)
    .order('sort_order');
  if (error) throw new ApiError('internal_error', 'Could not load categories.');
  return ok(data);
});
