import 'server-only';
import { createServerClient as createSsrClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { Database } from './database.types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Supabase client bound to the current user's session cookies. */
export async function createServerClient() {
  const cookieStore = await cookies();
  return createSsrClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are refreshed by the proxy instead.
        }
      },
    },
  });
}

/** Session-less client used only to send magic-link emails on someone else's behalf. */
export function createMailerClient() {
  return createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Origin used in email links. */
export function siteUrl(requestOrigin: string | null) {
  return process.env.NEXT_PUBLIC_SITE_URL ?? requestOrigin ?? 'http://localhost:3000';
}
