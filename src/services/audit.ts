import { supabase, unwrap } from '@/lib/supabase';
import type { AuditLog } from '@/types';

export async function listAuditLogs(opts: { recordId?: string; limit?: number } = {}): Promise<AuditLog[]> {
  let q = supabase
    .from('audit_logs')
    .select('id, table_name, record_id, action, staff_name, actor_email, changed_fields, reason, created_at')
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 100);
  if (opts.recordId) q = q.eq('record_id', opts.recordId);
  return unwrap(await q);
}
