import { signOut } from '@/features/auth/actions';
import { createServerClient } from '@/lib/supabase/server';
import { tr } from '@/lib/i18n/tr';

/** The signed-in account with a way to switch to another one; `next` is opened after the new sign-in. */
export async function SignedInAs({ next }: { next?: string }) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  return (
    <form action={signOut} className="mt-6 flex flex-col gap-1 border-t pt-4 text-sm text-muted-foreground">
      <p className="break-words">{tr.auth.signedInAs(user.email ?? '')}</p>
      {next && <input type="hidden" name="next" value={next} />}
      <button
        type="submit"
        className="min-h-11 self-start rounded-lg text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {tr.auth.switchAccount}
      </button>
    </form>
  );
}
