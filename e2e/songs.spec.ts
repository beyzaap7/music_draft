import { expect, test, type Page } from '@playwright/test';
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
  await expect(page.getByRole('link', { exact: true, name: 'Dördüncü' })).toHaveCount(0);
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
  await expect(page.getByTestId('section-row').first().getByRole('heading', { level: 3 })).toHaveText('Nakarat');

  await page.reload();
  await expect(page.getByLabel('Şarkı adı')).toHaveValue('Gece Treni 2');
  await expect(page.getByLabel('Ton')).toHaveValue('Am');
  await expect(page.getByLabel('BPM')).toHaveValue('92');
  await expect(page.getByLabel('Durum')).toHaveValue('demo');
  await expect(sectionRow(page, 'Verse').getByLabel('Akorlar')).toHaveValue('Am F C G');
  await expect(page.getByTestId('section-row').first().getByRole('heading', { level: 3 })).toHaveText('Nakarat');

  // Typing and leaving right away (before the debounce) still saves.
  await createSong(page, 'İkinci');
  await page.goto(songUrl);
  await sectionRow(page, 'Nakarat').getByLabel('Akorlar').fill('F G Am');
  await page.getByRole('link', { exact: true, name: 'İkinci' }).click();
  await expect(page).not.toHaveURL(songUrl);
  await page.goto(songUrl);
  await expect(sectionRow(page, 'Nakarat').getByLabel('Akorlar')).toHaveValue('F G Am');
});

test('sections are dragged into a new order, by mouse and by touch; a member deletes one', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Sürükleme Grubu');
  await createSong(owner, 'Sıralı');
  for (const [i, kind] of ['intro', 'verse', 'verse', 'chorus'].entries()) {
    await addSection(owner, kind);
    await expect(owner.getByTestId('section-row')).toHaveCount(i + 1);
  }
  const titles = (p: Page) => p.getByTestId('section-row').getByRole('heading', { level: 3 });
  await expect(titles(owner)).toHaveText(['Giriş', 'Verse 1', 'Verse 2', 'Nakarat']);
  await expect(owner.getByLabel('Bölüm adı')).toHaveCount(0);

  // Mouse: the chorus goes to the top.
  await owner.setViewportSize({ width: 1280, height: 2600 });
  const handle = (p: Page, name: string) => p.getByRole('button', { name: `${name} bölümünü sürükle` });
  const from = (await handle(owner, 'Nakarat').boundingBox())!;
  const to = (await handle(owner, 'Giriş').boundingBox())!;
  await owner.mouse.move(from.x + 20, from.y + 20);
  await owner.mouse.down();
  await owner.mouse.move(from.x + 20, from.y - 40, { steps: 5 });
  await owner.mouse.move(to.x + 20, to.y + 10, { steps: 15 });
  await owner.mouse.up();
  await expect(titles(owner)).toHaveText(['Nakarat', 'Giriş', 'Verse 1', 'Verse 2']);

  // The other member sees it live, and it survives a reload.
  await member.goto(owner.url());
  await expect(titles(member)).toHaveText(['Nakarat', 'Giriş', 'Verse 1', 'Verse 2']);

  // Touch on a phone-sized page: the intro goes below the first verse.
  const phone = await (await browser.newContext({ storageState: await member.context().storageState(), hasTouch: true, isMobile: true, viewport: { width: 390, height: 3600 } })).newPage();
  await phone.goto(owner.url());
  await expect(titles(phone)).toHaveCount(4);
  const a = (await handle(phone, 'Giriş').boundingBox())!;
  const b = (await handle(phone, 'Verse 1').boundingBox())!;
  const cdp = await phone.context().newCDPSession(phone);
  const x = a.x + 20;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: a.y + 20 }] });
  for (let i = 1; i <= 15; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: a.y + 20 + ((b.y - a.y + 20) * i) / 15 }] });
    await phone.waitForTimeout(20);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(titles(phone)).toHaveText(['Nakarat', 'Verse 1', 'Giriş', 'Verse 2']);
  await expect(titles(owner)).toHaveText(['Nakarat', 'Verse 1', 'Giriş', 'Verse 2'], { timeout: 5_000 });

  // A member deletes a section the owner added; the owner sees it go.
  member.once('dialog', (d) => d.accept());
  await sectionRow(member, 'Giriş').getByRole('button', { name: 'Bölümü sil' }).click();
  await expect(titles(member)).toHaveText(['Nakarat', 'Verse 1', 'Verse 2']);
  await expect(titles(owner)).toHaveText(['Nakarat', 'Verse 1', 'Verse 2'], { timeout: 5_000 });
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
  await expect(page.getByRole('link', { exact: true, name: 'Silinecek' })).toHaveCount(0);
  await page.goto(songUrl);
  await expect(page.getByText('Bu şarkı çöpte.')).toBeVisible();
});

test('lyric ideas: add, select one, permissions', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Söz Grubu');
  await createSong(owner, 'Sözlü Şarkı');
  await addSection(owner, 'verse');
  const verse = sectionRow(owner, 'Verse');
  const ideas = verse.getByTestId('lyric-idea');

  for (const body of ['Birinci fikir', 'İkinci fikir']) {
    await verse.getByRole('button', { name: 'Söz fikri ekle' }).click();
    await verse.getByLabel('Söz fikri').fill(body);
    await verse.getByRole('button', { name: 'Kaydet' }).click();
    await expect(ideas.filter({ hasText: body })).toHaveCount(1);
  }

  await ideas.filter({ hasText: 'İkinci fikir' }).getByRole('button', { name: 'Seçilen yap' }).click();
  await expect(ideas.filter({ hasText: 'İkinci fikir' }).getByText('Seçilen', { exact: true })).toBeVisible();
  await owner.reload();
  await expect(ideas.first()).toContainText('İkinci fikir');
  await expect(ideas.first().getByText('Seçilen', { exact: true })).toBeVisible();

  await ideas.filter({ hasText: 'Birinci fikir' }).getByRole('button', { name: 'Seçilen yap' }).click();
  await expect(ideas.filter({ has: owner.getByText('Seçilen', { exact: true }) })).toHaveCount(1);
  await expect(ideas.filter({ has: owner.getByText('Seçilen', { exact: true }) })).toContainText('Birinci fikir');

  // Member: can select, add and delete, cannot edit the owner's ideas.
  await member.goto(owner.url());
  const mVerse = sectionRow(member, 'Verse');
  const ownerIdea = mVerse.getByTestId('lyric-idea').filter({ hasText: 'İkinci fikir' });
  await expect(ownerIdea.getByRole('button', { name: 'Sil' })).toBeVisible();
  await expect(ownerIdea.getByRole('button', { name: 'Düzenle' })).toHaveCount(0);
  await ownerIdea.getByRole('button', { name: 'Seçilen yap' }).click();
  await expect(mVerse.getByTestId('lyric-idea').first()).toContainText('İkinci fikir');
  await mVerse.getByRole('button', { name: 'Söz fikri ekle' }).click();
  await mVerse.getByLabel('Söz fikri').fill('Üyenin fikri');
  await mVerse.getByRole('button', { name: 'Kaydet' }).click();
  const own = mVerse.getByTestId('lyric-idea').filter({ hasText: 'Üyenin fikri' });
  await own.getByRole('button', { name: 'Düzenle' }).click();
  await own.getByRole('textbox', { name: 'Söz' }).fill('Üyenin fikri, düzeltilmiş');
  await own.getByRole('textbox', { name: 'Söz' }).press('Tab');
  await settle(member);
  await member.reload();
  await expect(mVerse.getByTestId('lyric-idea').filter({ hasText: 'Üyenin fikri, düzeltilmiş' })).toHaveCount(1);

  // Owner deletes the member's idea.
  await owner.reload();
  owner.once('dialog', (d) => d.accept());
  await ideas.filter({ hasText: 'Üyenin fikri' }).getByRole('button', { name: 'Sil' }).click();
  await expect(ideas.filter({ hasText: 'Üyenin fikri' })).toHaveCount(0);

  await owner.context().close();
  await member.context().close();
});

test('trash: restore within the limit; members trash and restore too', async ({ browser }) => {
  const { owner, member, teamUrl } = await setupTeamWithMember(browser, 'Geri Al Grubu');
  for (const t of ['A şarkısı', 'B şarkısı', 'C şarkısı']) await createSong(owner, t);

  const trash = async (title: string) => {
    await owner.getByRole('link', { exact: true, name: title }).click();
    await expect(owner.getByLabel('Şarkı adı')).toHaveValue(title);
    owner.once('dialog', (d) => d.accept());
    await owner.getByRole('button', { name: 'Çöpe taşı' }).click();
    await expect(owner.getByRole('link', { exact: true, name: title })).toHaveCount(0);
  };

  await trash('A şarkısı');
  await owner.getByRole('link', { exact: true, name: 'Çöp kutusu' }).click();
  const row = owner.getByTestId('trash-row').filter({ hasText: 'A şarkısı' });
  await expect(row).toContainText('30 gün kaldı');
  await row.getByRole('button', { name: 'Geri al' }).click();
  await expect(owner.getByRole('link', { exact: true, name: 'A şarkısı' })).toBeVisible();
  await expect(owner.getByText('Çöp kutusu boş.')).toBeVisible();

  await trash('A şarkısı');
  await createSong(owner, 'D şarkısı');
  await owner.getByRole('link', { exact: true, name: 'Çöp kutusu' }).click();
  await owner.getByTestId('trash-row').filter({ hasText: 'A şarkısı' }).getByRole('button', { name: 'Geri al' }).click();
  await expect(owner.getByRole('dialog', { name: 'Şarkı sınırına ulaştın' })).toBeVisible();

  await member.goto(teamUrl);
  await member.getByRole('link', { exact: true, name: 'B şarkısı' }).click();
  await expect(member.getByLabel('Şarkı adı')).toHaveValue('B şarkısı');
  member.once('dialog', (d) => d.accept());
  await member.getByRole('button', { name: 'Çöpe taşı' }).click();
  await expect(member.getByRole('link', { exact: true, name: 'B şarkısı' })).toHaveCount(0);
  await member.getByRole('link', { exact: true, name: 'Çöp kutusu' }).click();
  await member.getByTestId('trash-row').filter({ hasText: 'B şarkısı' }).getByRole('button', { name: 'Geri al' }).click();
  await expect(member.getByRole('link', { exact: true, name: 'B şarkısı' })).toBeVisible();

  await owner.context().close();
  await member.context().close();
});

test('typing during an in-flight save and leaving still saves everything', async ({ page }) => {
  await signIn(page, uniqueEmail('inflight'));
  await createTeam(page, 'Uçuş Grubu');
  await createSong(page, 'Yavaş');
  const songUrl = page.url();
  await addSection(page, 'verse');
  await createSong(page, 'Diğer');
  await page.goto(songUrl);
  // Slow down server actions so the second edit lands while the first save is in flight.
  await page.route('**/*', async (route) => {
    if (route.request().method() === 'POST' && route.request().headers()['next-action']) await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  const chords = sectionRow(page, 'Verse').getByLabel('Akorlar');
  await chords.fill('Am');
  await expect(page.getByText('Kaydediliyor…')).toBeVisible();
  await chords.fill('Am G');
  await page.getByRole('link', { exact: true, name: 'Diğer' }).click();
  await expect(page).not.toHaveURL(songUrl);
  await page.unrouteAll({ behavior: 'wait' });
  await page.waitForTimeout(4000);
  await page.goto(songUrl);
  await expect(sectionRow(page, 'Verse').getByLabel('Akorlar')).toHaveValue('Am G');
});

test('a long Turkish lyric idea can be edited', async ({ page }) => {
  await signIn(page, uniqueEmail('longlyric'));
  await createTeam(page, 'Uzun Söz Grubu');
  await createSong(page, 'Uzun');
  await addSection(page, 'verse');
  const verse = sectionRow(page, 'Verse');
  const long = 'ş'.repeat(3990);
  await verse.getByRole('button', { name: 'Söz fikri ekle' }).click();
  await verse.getByLabel('Söz fikri').fill(long);
  await verse.getByRole('button', { name: 'Kaydet' }).click();
  const idea = verse.getByTestId('lyric-idea');
  await idea.getByRole('button', { name: 'Düzenle' }).click();
  await idea.getByRole('textbox', { name: 'Söz' }).fill(long + ' son');
  await idea.getByRole('textbox', { name: 'Söz' }).press('Tab');
  await settle(page);
  await page.reload();
  await expect(verse.getByTestId('lyric-idea')).toContainText(' son');
});
