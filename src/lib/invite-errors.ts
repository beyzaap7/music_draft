import { tr } from '@/lib/i18n/tr';

/** Turns an RPC error code (e.g. 'invite_expired') into Turkish UI copy. */
export function inviteErrorMessage(code: string): string {
  return tr.invite.errors[code] ?? tr.errors.generic;
}
