'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';

const TABLES = ['songs', 'sections', 'lyric_ideas', 'recordings', 'comments', 'activity'] as const;
const DEBOUNCE_MS = 400;

/** Window event a component fires after deleting something; relayed to the team as a content-free "changed" broadcast. */
export const TEAM_CHANGED_EVENT = 'band:team-changed';

/**
 * Deletes do not reach other members through postgres_changes (filtered DELETE events carry only the
 * primary key), so the deleting tab tells the team to refresh. The message carries no data.
 */
export function announceTeamChange() {
  window.dispatchEvent(new Event(TEAM_CHANGED_EVENT));
}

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
    channel.on('broadcast', { event: 'changed' }, schedule);
    const relay = () => void channel.send({ type: 'broadcast', event: 'changed', payload: {} });
    window.addEventListener(TEAM_CHANGED_EVENT, relay);
    // Realtime checks RLS with the user's token; make sure it is set before subscribing.
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener(TEAM_CHANGED_EVENT, relay);
      void supabase.removeChannel(channel);
    };
  }, [teamId, router]);

  return null;
}
