import { expect, test } from '@playwright/test';
import { addSection, createSong, createTeam, sectionRow, settle, setupTeamWithMember, signIn, uniqueEmail } from './helpers';

test('create songs up to the free limit; the fourth shows the limit dialog', async ({ page }) => {
  await signIn(page, uniqueEmail('songs'));
  await createTeam(page, 'Gece Grubu');
  await expect(page.getByText('Henüz şarkı yok. İlk şarkını ekle.')).toBeVisible();

  await createSong(page, 'Gece Treni');
  await expect(page.getByLabel('Şarkı adı')).toHaveValue('Gece Treni');
  await expect(page.getByText('1/3 şarkı')).toBeVisible();

  // The team root opens the first song.
  await page.goto(page.url().replace(/\/s\/.*$/, ''));
  await expect(page).toHaveURL(/\/s\/[0-9a-f-]{36}$/);

  await createSong(page, 'İkinci');
  await createSong(page, 'Üçüncü');
  await expect(page.getByText('3/3 şarkı')).toBeVisible();

  await page.getByRole('button', { name: 'Yeni şarkı' }).click();
  await page.getByLabel('Yeni şarkının adı').fill('Dördüncü');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Şarkı sınırına ulaştın' })).toBeVisible();
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByRole('link', { name: 'Dördüncü' })).toHaveCount(0);
});

test('song fields and sections autosave and keep order', async ({ page }) => {
  await signIn(page, uniqueEmail('fields'));
  await createTeam(page, 'Alan Grubu');
  await createSong(page, 'Gece Treni');
  const songUrl = page.url();

  await page.getByLabel('Ton').fill('Am');
  await page.getByLabel('BPM').fill('92');
  await page.getByLabel('Durum').selectOption('demo');
  await page.getByLabel('Şarkı adı').fill('Gece Treni 2');
  await page.getByLabel('Şarkı adı').press('Tab');
  await settle(page);

  await page.getByLabel('BPM').fill('500');
  await page.getByLabel('BPM').press('Tab');
  await expect(page.getByRole('alert').filter({ hasText: 'BPM 20 ile 300' })).toBeVisible();

  await addSection(page, 'verse');
  await addSection(page, 'chorus');
  await sectionRow(page, 'Verse').getByLabel('Akorlar').fill('Am F C G');
  await settle(page);
  await sectionRow(page, 'Verse').getByRole('button', { name: 'Aşağı taşı' }).click();
  await expect(page.getByTestId('section-row').first().getByRole('heading')).toHaveText('Nakarat');

  await page.reload();
  await expect(page.getByLabel('Şarkı adı')).toHaveValue('Gece Treni 2');
  await expect(page.getByLabel('Ton')).toHaveValue('Am');
  await expect(page.getByLabel('BPM')).toHaveValue('92');
  await expect(page.getByLabel('Durum')).toHaveValue('demo');
  await expect(sectionRow(page, 'Verse').getByLabel('Akorlar')).toHaveValue('Am F C G');
  await expect(page.getByTestId('section-row').first().getByRole('heading')).toHaveText('Nakarat');

  // Typing and leaving right away (before the debounce) still saves.
  await createSong(page, 'İkinci');
  await page.goto(songUrl);
  await sectionRow(page, 'Nakarat').getByLabel('Akorlar').fill('F G Am');
  await page.getByRole('link', { name: 'İkinci' }).click();
  await expect(page).not.toHaveURL(songUrl);
  await page.goto(songUrl);
  await expect(sectionRow(page, 'Nakarat').getByLabel('Akorlar')).toHaveValue('F G Am');
});

test('concurrent edits never overwrite silently', async ({ browser }) => {
  const { owner, member, ownerName } = await setupTeamWithMember(browser, 'Çakışma Grubu');
  await createSong(owner, 'Ortak Şarkı');
  await addSection(owner, 'verse');
  await expect(sectionRow(owner, 'Verse')).toBeVisible();
  await member.goto(owner.url());
  const memberChords = sectionRow(member, 'Verse').getByLabel('Akorlar');
  const ownerChords = sectionRow(owner, 'Verse').getByLabel('Akorlar');

  // Member's save cannot reach the server while the owner changes the same field.
  await member.context().setOffline(true);
  await memberChords.fill('Dm');
  await memberChords.press('Tab');
  await ownerChords.fill('Em');
  await ownerChords.press('Tab');
  await settle(owner);
  await member.context().setOffline(false);
  await expect(member.getByText(`${ownerName} bunu değiştirdi`)).toBeVisible({ timeout: 10_000 });
  await member.getByRole('button', { name: 'Yenisini gör' }).click();
  await expect(memberChords).toHaveValue('Em');

  await member.context().setOffline(true);
  await memberChords.fill('Dm7');
  await memberChords.press('Tab');
  await ownerChords.fill('Em7');
  await ownerChords.press('Tab');
  await settle(owner);
  await member.context().setOffline(false);
  await member.getByRole('button', { name: 'Benimkini kaydet' }).click({ timeout: 10_000 });
  await settle(member);
  await owner.reload();
  await expect(ownerChords).toHaveValue('Dm7');

  await owner.context().close();
  await member.context().close();
});

test('strangers get 404; trashed songs show a notice', async ({ page, browser }) => {
  await signIn(page, uniqueEmail('trash'));
  await createTeam(page, 'Çöp Grubu');
  await createSong(page, 'Silinecek');
  const songUrl = page.url();

  const stranger = await (await browser.newContext()).newPage();
  await signIn(stranger, uniqueEmail('stranger'));
  expect((await stranger.goto(songUrl))?.status()).toBe(404);
  await stranger.context().close();

  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Çöpe taşı' }).click();
  await expect(page.getByRole('link', { name: 'Silinecek' })).toHaveCount(0);
  await page.goto(songUrl);
  await expect(page.getByText('Bu şarkı çöpte.')).toBeVisible();
});
