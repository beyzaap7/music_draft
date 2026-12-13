// UI copy (Turkish). All user-facing strings live here.
export const tr = {
  app: { name: 'Grup Çalışma Alanı' },
  auth: {
    loginTitle: 'Giriş yap',
    emailLabel: 'E-posta',
    sendLink: 'Giriş bağlantısı gönder',
    linkSent: 'Bağlantı gönderildi. E-postanı kontrol et.',
    signOut: 'Çıkış yap',
  },
  onboarding: {
    title: 'Ekibini kur',
    teamNameLabel: 'Ekip adı',
    create: 'Ekibi oluştur',
  },
  team: {
    team: 'Ekip',
    members: 'Üyeler',
    switchTeam: 'Ekip değiştir',
    newTeam: 'Yeni ekip',
    owner: 'Sahip',
    remove: 'Çıkar',
  },
  invite: {
    inviteByEmail: 'E-posta ile davet et',
    send: 'Davet gönder',
    sent: 'Davet gönderildi.',
    revoke: 'Daveti geri al',
    pending: 'Bekleyen davetler',
    joinTitle: 'Ekibe katıl',
    join: 'Katıl',
    errors: {
      invite_not_found: 'Davet bulunamadı.',
      invite_expired: 'Bu davetin süresi dolmuş. Ekip sahibinden yeni davet iste.',
      invite_revoked: 'Bu davet geri alınmış.',
      invite_used: 'Bu davet zaten kullanılmış.',
      invite_email_mismatch: 'Bu davet başka bir e-posta adresine gönderilmiş.',
    } as Record<string, string>,
  },
  errors: {
    generic: 'Bir şeyler ters gitti. Tekrar dene.',
    not_owner: 'Bunu yalnızca ekip sahibi yapabilir.',
    cannot_remove_owner: 'Ekip sahibi ekipten çıkarılamaz.',
  },
};
