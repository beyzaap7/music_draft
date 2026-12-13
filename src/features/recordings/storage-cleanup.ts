import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/** Removes storage objects of deleted recordings (queue filled by a DB trigger). Service role, server only. */
export async function drainStorageCleanup(limit = 100): Promise<number> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  const admin = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: rows, error } = await admin.from('storage_cleanup').select('path').order('created_at').limit(limit);
  if (error) throw error;
  if (!rows?.length) return 0;
  const paths = rows.map((r) => r.path);
  const { error: removeError } = await admin.storage.from('recordings').remove(paths);
  if (removeError) throw removeError;
  const { error: deleteError } = await admin.from('storage_cleanup').delete().in('path', paths);
  if (deleteError) throw deleteError;
  return paths.length;
}
