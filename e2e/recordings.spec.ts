import { expect, test } from '@playwright/test';
import { addSection, createSong, createTeam, localEnv, sectionRow, setupTeamWithMember, signIn, uniqueEmail, uploadRecording } from './helpers';

test('storage cleanup cron requires the secret', async ({ request }) => {
  const denied = await request.get('/api/cron/storage-cleanup', { maxRedirects: 0 });
  expect(denied.status()).toBe(401);
  const ok = await request.get('/api/cron/storage-cleanup', { headers: { Authorization: `Bearer ${localEnv('CRON_SECRET')}` } });
  expect(ok.status()).toBe(200);
  expect(typeof (await ok.json()).removed).toBe('number');
});

test('upload, play, select and delete recordings with permissions', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Kayıt Grubu');
  await createSong(owner, 'Kayıtlı Şarkı');
  await addSection(owner, 'verse');
  const ownerRow = sectionRow(owner, 'Verse');
  await expect(ownerRow.getByText('Henüz kayıt yok.')).toBeVisible();

  await uploadRecording(owner, 'Verse');
  const first = ownerRow.getByTestId('recording-item').first();
  await expect(first).toContainText('Kayıt 1');
  await expect(first).toContainText('0:02');
  const src = await first.locator('audio').getAttribute('src');
  expect((await owner.request.get(src!)).status()).toBe(200);

  await uploadRecording(owner, 'Verse');
  const second = ownerRow.getByTestId('recording-item').filter({ hasText: 'Kayıt 2' });
  await second.getByRole('button', { name: 'Seç', exact: true }).click();
  await expect(ownerRow.getByText('Seçilen', { exact: true })).toHaveCount(1);
  await expect(ownerRow.getByTestId('recording-item').first()).toContainText('Kayıt 2');
  await expect(ownerRow.getByTestId('recording-item').first()).toContainText('Seçilen');

  // Member sees the recordings but cannot delete the owner's.
  await member.goto(owner.url());
  const memberRow = sectionRow(member, 'Verse');
  await expect(memberRow.getByTestId('recording-item')).toHaveCount(2);
  await expect(memberRow.getByRole('button', { name: 'Kaydı sil' })).toHaveCount(0);

  // A member's own recording can be deleted by the owner.
  await uploadRecording(member, 'Verse');
  await owner.reload();
  await expect(ownerRow.getByTestId('recording-item')).toHaveCount(3);
  owner.once('dialog', (d) => d.accept());
  await ownerRow.getByTestId('recording-item').filter({ hasText: 'Kayıt 3' }).getByRole('button', { name: 'Kaydı sil' }).click();
  await expect(ownerRow.getByTestId('recording-item')).toHaveCount(2);
});

test('a non-audio file is rejected and nothing is listed', async ({ page }) => {
  await signIn(page, uniqueEmail('rec-bad'));
  await createTeam(page, 'Hatalı Dosya');
  await createSong(page, 'Deneme');
  await addSection(page, 'verse');
  const row = sectionRow(page, 'Verse');
  await row.getByLabel('Dosya yükle').setInputFiles({ name: 'notes.wav', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(row.getByRole('alert')).toContainText('desteklenmiyor');
  await expect(row.getByTestId('recording-item')).toHaveCount(0);
  await expect(page.getByText('Gönderilmemiş kayıtlar')).toHaveCount(0);
});
