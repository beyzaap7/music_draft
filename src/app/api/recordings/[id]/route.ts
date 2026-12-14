import type { NextRequest } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';

/**
 * Stable playback address of a recording: redirects to a short-lived signed Storage URL.
 * Pages keep the same <audio src> across live refreshes, so playback is not reset.
 */
export async function GET(_req: NextRequest, ctx: RouteContext<'/api/recordings/[id]'>) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 });
  const supabase = await createServerClient();
  // RLS: only members of the recording's team see it (ready, or their own pending upload).
  const { data: rec } = await supabase.from('recordings').select('storage_path').eq('id', id).maybeSingle();
  if (!rec) return new Response(null, { status: 404 });
  const { data, error } = await supabase.storage.from('recordings').createSignedUrl(rec.storage_path, 3600);
  if (error || !data) return new Response(null, { status: 404 });
  return new Response(null, { status: 302, headers: { Location: data.signedUrl, 'Cache-Control': 'private, max-age=600' } });
}
