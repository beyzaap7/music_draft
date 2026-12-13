'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';

const TABLES = ['songs', 'sections', 'lyric_ideas', 'activity'] as const;
const DEBOUNCE_MS = 400;

/** Re-renders the page shortly after any change in the team's songs; dirty autosave fields keep their drafts. */
export function RealtimeRefresher({ teamId }: { teamId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), DEBOUNCE_MS);
    };

    const channel = supabase.channel(`team:${teamId}`);
    for (const table of TABLES) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `team_id=eq.${teamId}` }, schedule);
    }
    // Realtime checks RLS with the user's token; make sure it is set before subscribing.
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [teamId, router]);

  return null;
}
