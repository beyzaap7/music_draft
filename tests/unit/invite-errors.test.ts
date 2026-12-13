import { inviteErrorMessage } from '@/lib/invite-errors';
import { tr } from '@/lib/i18n/tr';

describe('inviteErrorMessage', () => {
  it('maps expired invite', () => {
    expect(inviteErrorMessage('invite_expired')).toBe('Bu davetin süresi dolmuş. Ekip sahibinden yeni davet iste.');
  });
  it('maps email mismatch', () => {
    expect(inviteErrorMessage('invite_email_mismatch')).toBe('Bu davet başka bir e-posta adresine gönderilmiş.');
  });
  it('maps invite limit codes', () => {
    expect(inviteErrorMessage('invite_pending')).toBe('Bu adrese gönderilmiş, hâlâ geçerli bir davet var.');
    expect(inviteErrorMessage('invite_already_member')).toBe('Bu kişi zaten ekipte.');
    expect(inviteErrorMessage('invite_rate_limited')).toBe('Bugün çok fazla davet gönderildi. Yarın tekrar dene.');
  });
  it('falls back to generic for unknown codes', () => {
    expect(inviteErrorMessage('xyz')).toBe(tr.errors.generic);
  });
});
