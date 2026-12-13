import { inviteErrorMessage } from '@/lib/invite-errors';
import { tr } from '@/lib/i18n/tr';

describe('inviteErrorMessage', () => {
  it('maps expired invite', () => {
    expect(inviteErrorMessage('invite_expired')).toBe('Bu davetin süresi dolmuş. Ekip sahibinden yeni davet iste.');
  });
  it('maps email mismatch', () => {
    expect(inviteErrorMessage('invite_email_mismatch')).toBe('Bu davet başka bir e-posta adresine gönderilmiş.');
  });
  it('falls back to generic for unknown codes', () => {
    expect(inviteErrorMessage('xyz')).toBe(tr.errors.generic);
  });
});
