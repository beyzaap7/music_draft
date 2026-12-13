/** Reduces a user-supplied redirect target to a same-site path; anything else becomes '/'. */
export function safeNext(next: string | null | undefined, origin: string): string {
  if (!next) return '/';
  if (next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next;
  try {
    const u = new URL(next);
    if (u.origin === origin) return u.pathname + u.search;
  } catch {
    // not a URL
  }
  return '/';
}
