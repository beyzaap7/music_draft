/** Reduces a user-supplied redirect target to a same-site path; anything else becomes '/'. */
export function safeNext(next: string | null | undefined, origin: string): string {
  if (!next) return '/';
  try {
    const u = new URL(next, origin);
    if (u.origin !== origin) return '/';
    // Collapse leading slashes so the result can never be read as a protocol-relative URL.
    return '/' + u.pathname.replace(/^[/\\]+/, '') + u.search;
  } catch {
    return '/';
  }
}
