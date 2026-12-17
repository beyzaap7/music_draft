import { expect, test, type Page } from '@playwright/test';
import { addSection, createSong, createTeam, localEnv, sectionRow, setupTeamWithMember, signIn, toneWav, uniqueEmail, uploadRecording } from './helpers';

test('storage cleanup cron requires the secret', async ({ request }) => {
  const denied = await request.get('/api/cron/storage-cleanup', { maxRedirects: 0 });
  expect(denied.status()).toBe(401);
  const ok = await request.get('/api/cron/storage-cleanup', { headers: { Authorization: `Bearer ${localEnv('CRON_SECRET')}` } });
  expect(ok.status()).toBe(200);
  expect(typeof (await ok.json()).removed).toBe('number');
});

test('upload, play, select and delete recordings; members delete too', async ({ browser }) => {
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

  // A live refresh (here: a comment) keeps the player's source, so playback is not reset.
  await ownerRow.getByPlaceholder('Yorum veya not yaz…').fill('ilk yorum');
  await ownerRow.getByRole('button', { name: 'Gönder' }).click();
  await expect(ownerRow.getByTestId('comment')).toHaveCount(1);
  expect(await first.locator('audio').getAttribute('src')).toBe(src);

  await uploadRecording(owner, 'Verse');
  const second = ownerRow.getByTestId('recording-item').filter({ hasText: 'Kayıt 2' });
  await second.getByRole('button', { name: 'Seç', exact: true }).click();
  await expect(ownerRow.getByText('Seçilen', { exact: true })).toHaveCount(1);
  await expect(ownerRow.getByTestId('recording-item').first()).toContainText('Kayıt 2');
  await expect(ownerRow.getByTestId('recording-item').first()).toContainText('Seçilen');

  // Member sees the recordings and may delete any of them.
  await member.goto(owner.url());
  const memberRow = sectionRow(member, 'Verse');
  await expect(memberRow.getByTestId('recording-item')).toHaveCount(2);
  await expect(memberRow.getByRole('button', { name: 'Kaydı sil' })).toHaveCount(2);

  // A member's own recording can be deleted by the owner.
  await uploadRecording(member, 'Verse');
  await owner.reload();
  await expect(ownerRow.getByTestId('recording-item')).toHaveCount(3);
  owner.once('dialog', (d) => d.accept());
  await ownerRow.getByTestId('recording-item').filter({ hasText: 'Kayıt 3' }).getByRole('button', { name: 'Kaydı sil' }).click();
  await expect(ownerRow.getByTestId('recording-item')).toHaveCount(2);

  member.once('dialog', (d) => d.accept());
  await memberRow.getByTestId('recording-item').filter({ hasText: 'Kayıt 2' }).getByRole('button', { name: 'Kaydı sil' }).click();
  await expect(memberRow.getByTestId('recording-item')).toHaveCount(1);
  await expect(ownerRow.getByTestId('recording-item')).toHaveCount(1, { timeout: 5_000 });
});

test('whole-song recordings: upload and record without any section, shared live, anyone deletes', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Tam Kayıt Grubu');
  await createSong(owner, 'Bütün');
  await member.goto(owner.url());
  const region = (p: Page) => p.getByRole('region', { name: 'Tam şarkı kayıtları' });
  const items = (p: Page) => region(p).getByTestId('recording-item');

  await region(member).getByLabel('Dosya yükle').setInputFiles(toneWav());
  await expect(items(member)).toHaveCount(1);
  await expect(items(owner)).toHaveCount(1, { timeout: 5_000 });
  await expect(owner.getByTestId('activity-feed')).toContainText('Bütün için tam şarkı kaydı ekledi', { timeout: 5_000 });
  const src = await items(owner).first().locator('audio').getAttribute('src');
  expect((await owner.request.get(src!)).status()).toBe(200);

  await region(owner).getByRole('button', { name: 'Kayıt al' }).click();
  await owner.waitForTimeout(2000);
  await region(owner).getByRole('button', { name: 'Durdur' }).click();
  await expect(items(owner)).toHaveCount(2);
  await items(owner).filter({ hasText: 'Kayıt 2' }).getByRole('button', { name: 'Seç', exact: true }).click();
  await expect(items(owner).first()).toContainText('Seçilen');

  await expect(items(member)).toHaveCount(2, { timeout: 5_000 });
  member.once('dialog', (d) => d.accept());
  await items(member).filter({ hasText: 'Kayıt 2' }).getByRole('button', { name: 'Kaydı sil' }).click();
  await expect(items(member)).toHaveCount(1);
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

test('record in the browser; a failed upload stays on the device until it is retried', async ({ page }) => {
  await signIn(page, uniqueEmail('rec-mic'));
  await createTeam(page, 'Mikrofon');
  await createSong(page, 'Canlı');
  await addSection(page, 'verse');
  const row = sectionRow(page, 'Verse');

  await row.getByRole('button', { name: 'Kayıt al' }).click();
  await expect(row.getByText('Kayıt sürerken ekranı kilitleme.')).toBeVisible();
  await page.waitForTimeout(3000);
  await row.getByRole('button', { name: 'Durdur' }).click();
  await expect(row.getByTestId('recording-item')).toHaveCount(1);
  await expect(row.getByTestId('recording-item')).toContainText(/0:0[234]/);
  await expect(page.getByText('Gönderilmemiş kayıtlar')).toHaveCount(0);

  // Upload fails: the take is kept locally and survives a reload.
  await page.route('**/storage/v1/object/recordings/**', (r) => r.abort());
  await row.getByRole('button', { name: 'Kayıt al' }).click();
  await page.waitForTimeout(2000);
  await row.getByRole('button', { name: 'Durdur' }).click();
  await expect(page.getByTestId('pending-take')).toHaveCount(1);
  await expect(page.getByTestId('pending-take')).toContainText('Verse');
  await expect(row.getByTestId('recording-item')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('pending-take')).toHaveCount(1);
  // The audio can always be saved to the device.
  const download = page.waitForEvent('download');
  await page.getByTestId('pending-take').getByRole('button', { name: 'İndir' }).click();
  expect((await download).suggestedFilename()).toMatch(/^Verse-.*\.(m4a|webm)$/);

  await page.unroute('**/storage/v1/object/recordings/**');
  await page.getByTestId('pending-take').getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByTestId('pending-take')).toHaveCount(0);
  await expect(row.getByTestId('recording-item')).toHaveCount(2);
  await page.reload();
  await expect(row.getByTestId('recording-item')).toHaveCount(2);
});

test('comments: linked to a moment of a recording, permissions', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Yorum Grubu');
  await createSong(owner, 'Yorumlu');
  await addSection(owner, 'verse');
  await uploadRecording(owner, 'Verse');
  const row = sectionRow(owner, 'Verse').getByTestId('recording-item');
  await row.getByRole('button', { name: 'Yorum yap' }).click();
  await expect(row.getByText('Henüz yorum yok.')).toBeVisible();

  // Pausing the recording at 1 s offers to link the comment to that moment.
  const audio = row.locator('audio');
  await audio.evaluate((a: HTMLAudioElement) => {
    a.currentTime = 1;
    a.dispatchEvent(new Event('pause'));
  });
  await expect(row.getByLabel('0:01 anına bağla')).toBeChecked();
  await row.getByPlaceholder('Yorum veya not yaz…').fill('girişi kısalt');
  await row.getByRole('button', { name: 'Gönder' }).click();
  const linked = row.getByTestId('comment').filter({ hasText: 'girişi kısalt' });
  await expect(linked.getByRole('button', { name: '0:01 anına git' })).toBeVisible();

  await audio.evaluate((a: HTMLAudioElement) => (a.currentTime = 0));
  await linked.getByRole('button', { name: '0:01 anına git' }).click();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.7);

  // A plain comment has no time chip.
  await row.getByLabel(/anına bağla/).uncheck();
  await row.getByPlaceholder('Yorum veya not yaz…').fill('nakarat güçlü');
  await row.getByRole('button', { name: 'Gönder' }).click();
  const plain = row.getByTestId('comment').filter({ hasText: 'nakarat güçlü' });
  await expect(plain).toBeVisible();
  await expect(plain.getByRole('button', { name: /anına git/ })).toHaveCount(0);

  // Everyone can delete every comment.
  await member.goto(owner.url());
  const memberRow = sectionRow(member, 'Verse').getByTestId('recording-item');
  await memberRow.getByRole('button', { name: '2 yorum' }).click();
  await expect(memberRow.getByTestId('comment')).toHaveCount(2);
  await expect(memberRow.getByRole('button', { name: 'Yorumu sil' })).toHaveCount(2);
  await memberRow.getByPlaceholder('Yorum veya not yaz…').fill('bence de');
  await memberRow.getByRole('button', { name: 'Gönder' }).click();
  await expect(memberRow.getByTestId('comment')).toHaveCount(3);
  await expect(row.getByTestId('comment')).toHaveCount(3, { timeout: 5_000 });
  await row.getByTestId('comment').filter({ hasText: 'bence de' }).getByRole('button', { name: 'Yorumu sil' }).click();
  await expect(row.getByTestId('comment')).toHaveCount(2);
});

test('full song plays selected recordings in order and skips sections without one', async ({ page }) => {
  await signIn(page, uniqueEmail('rec-full'));
  await createTeam(page, 'Tam Şarkı');
  await createSong(page, 'Baştan Sona');
  await expect(page.getByRole('button', { name: 'Tam şarkıyı dinle' })).toBeDisabled();
  await addSection(page, 'verse');
  await addSection(page, 'bridge');
  await addSection(page, 'chorus');
  for (const name of ['Verse', 'Nakarat']) {
    await uploadRecording(page, name);
    await sectionRow(page, name).getByRole('button', { name: 'Seç', exact: true }).click();
    await expect(sectionRow(page, name).getByText('Seçilen', { exact: true })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Tam şarkıyı dinle' }).click();
  await expect(page.getByText('Çalıyor: Verse')).toBeVisible();
  await expect(page.getByText('Bridge: kayıt yok')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Çalıyor: Nakarat')).toBeVisible({ timeout: 8000 });
  await expect(page.getByRole('button', { name: 'Tam şarkıyı dinle' })).toBeVisible({ timeout: 8000 });
});

test('if the device cannot store the recording, recording stops with a warning', async ({ page }) => {
  await signIn(page, uniqueEmail('rec-quota'));
  await createTeam(page, 'Dolu Cihaz');
  await createSong(page, 'Sığmayan');
  await addSection(page, 'verse');
  const row = sectionRow(page, 'Verse');
  await row.getByRole('button', { name: 'Kayıt al' }).click();
  await expect(row.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await expect(row.getByRole('alert')).toContainText('bu cihaza kaydedilemiyor', { timeout: 5_000 });
  await expect(row.getByRole('button', { name: 'Kayıt al' })).toBeVisible();
});
