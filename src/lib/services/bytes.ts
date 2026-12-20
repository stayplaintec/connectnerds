import { ApiError } from '@/lib/api/errors';
import { decodeCursor, encodeCursor } from '@/lib/api/pagination';
import { adminClient } from '@/lib/supabase/admin';

export async function getWallet(userId: string) {
  const { data } = await adminClient().from('bytes_wallet_summary').select('balance,free_received,purchased,used').eq('user_id', userId).maybeSingle();
  return data ?? { balance: 0, free_received: 0, purchased: 0, used: 0 };
}

export async function listTransactions(userId: string, limit: number, cursor?: string) {
  const before = cursor ? Number(decodeCursor(cursor).id) : undefined;
  if (before !== undefined && !Number.isSafeInteger(before)) throw new ApiError('validation_error', 'Invalid cursor.');
  let q = adminClient().from('bytes_transactions').select('id,type,amount,balance_after,reason,ref_type,ref_id,created_at').eq('user_id', userId).order('id', { ascending: false }).limit(limit + 1);
  if (before !== undefined) q = q.lt('id', before);
  const { data, error } = await q;
  if (error) throw new ApiError('internal_error', 'Could not load your history.');
  const rows = data ?? [];
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? encodeCursor({ id: items[items.length - 1]!.id }) : null };
}

/**
 * The ONLY way later phases spend Bytes (proposals 2, AI 1, invitations 1). Atomic, row-locked, idempotent by key.
 * Throws ApiError('insufficient_bytes') instead of ever allowing a negative balance.
 */
export async function spendBytes(userId: string, amount: number, idempotencyKey: string, refType: string, refId: string, reason?: string) {
  if (!Number.isInteger(amount) || amount <= 0) throw new RangeError('amount must be a positive integer');
  const { data, error } = await adminClient().rpc('apply_bytes_transaction', {
    p_user: userId, p_type: 'SPEND', p_amount: -amount, p_key: idempotencyKey, p_reason: reason ?? null, p_ref_type: refType, p_ref_id: refId
  });
  if (error) {
    if (/insufficient_bytes/.test(error.message)) throw new ApiError('insufficient_bytes', 'You do not have enough Bytes. Buy more to continue.');
    throw new ApiError('internal_error', 'Could not update your Bytes.');
  }
  return data as number;
}

/** Returns Bytes for a failed action (same idempotency discipline). */
export async function refundBytes(userId: string, amount: number, idempotencyKey: string, refType: string, refId: string, reason: string) {
  const { error } = await adminClient().rpc('apply_bytes_transaction', { p_user: userId, p_type: 'REFUND', p_amount: amount, p_key: idempotencyKey, p_reason: reason, p_ref_type: refType, p_ref_id: refId });
  if (error) throw new ApiError('internal_error', 'Could not refund Bytes.');
}
