import { expect, test, type Page } from '@playwright/test';
import { addSection, createSong, sectionRow, setupTeamWithMember, toneWav } from './helpers';

test('members comment on each other\'s lyric ideas, whole-song recordings and the song', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Her Yere Yorum');
  await createSong(owner, 'Yorumluk');
  await addSection(owner, 'verse');
  await sectionRow(owner, 'Verse').getByRole('button', { name: 'Söz fikri ekle' }).click();
  await sectionRow(owner, 'Verse').getByLabel('Söz fikri', { exact: true }).fill('gece yarısı şehir susar');
  await sectionRow(owner, 'Verse').getByRole('button', { name: 'Kaydet' }).click();
  const lyric = (p: Page) => sectionRow(p, 'Verse').getByTestId('lyric-idea');
  await expect(lyric(owner)).toHaveCount(1);
  await member.goto(owner.url());

  // The owner's lyric idea: the comment reaches the owner live and stays out of the section thread.
  await lyric(member).getByRole('button', { name: 'Yorum yap' }).click();
  await lyric(member).getByPlaceholder('Yorum veya not yaz…').fill('susar yerine uyur?');
  await lyric(member).getByRole('button', { name: 'Gönder' }).click();
  await expect(lyric(member).getByTestId('comment')).toContainText('susar yerine uyur?');
  await lyric(owner).getByRole('button', { name: '1 yorum' }).click({ timeout: 5_000 });
  await expect(lyric(owner).getByTestId('comment')).toContainText('susar yerine uyur?');
  await expect(sectionRow(owner, 'Verse').getByTestId('section-comments').getByTestId('comment')).toHaveCount(0);

  // Closing the thread keeps a half-written comment.
  await lyric(member).getByPlaceholder('Yorum veya not yaz…').fill('yarım kalan');
  await lyric(member).getByRole('button', { name: '1 yorum' }).click();
  await expect(lyric(member).getByPlaceholder('Yorum veya not yaz…')).toBeHidden();
  await lyric(member).getByRole('button', { name: '1 yorum' }).click();
  await expect(lyric(member).getByPlaceholder('Yorum veya not yaz…')).toHaveValue('yarım kalan');

  // The song itself.
  const song = (p: Page) => p.getByRole('region', { name: 'Şarkı hakkında yorumlar' });
  await song(member).getByPlaceholder('Yorum veya not yaz…').fill('yarım ton aşağı çalalım');
  await song(member).getByRole('button', { name: 'Gönder' }).click();
  await expect(song(owner).getByTestId('comment')).toContainText('yarım ton aşağı çalalım', { timeout: 5_000 });
  await expect(owner.getByTestId('activity-feed')).toContainText('Yorumluk şarkısına yorum yazdı', { timeout: 5_000 });

  // The owner's whole-song recording, linked to a moment.
  const take = (p: Page) => p.getByRole('region', { name: 'Tam şarkı kayıtları' }).getByTestId('recording-item');
  await owner.getByRole('region', { name: 'Tam şarkı kayıtları' }).getByLabel('Dosya yükle').setInputFiles(toneWav());
  await expect(take(member)).toHaveCount(1, { timeout: 5_000 });
  await take(member).locator('audio').evaluate((a: HTMLAudioElement) => {
    a.currentTime = 1;
    a.dispatchEvent(new Event('pause'));
  });
  await take(member).getByRole('button', { name: 'Yorum yap' }).click();
  await take(member).getByPlaceholder('Yorum veya not yaz…').fill('burada davul girsin');
  await take(member).getByRole('button', { name: 'Gönder' }).click();
  await expect(take(member).getByRole('button', { name: '0:01 anına git' })).toBeVisible();

  // Anyone deletes; the other member sees it.
  await lyric(owner).getByRole('button', { name: 'Yorumu sil' }).click();
  await expect(lyric(member).getByTestId('comment')).toHaveCount(0, { timeout: 5_000 });
});
