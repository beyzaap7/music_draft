import { expect, test } from '@playwright/test';
import { createSong, createTeam, signIn, uniqueEmail } from './helpers';

test('create songs up to the free limit; the fourth shows the limit dialog', async ({ page }) => {
  await signIn(page, uniqueEmail('songs'));
  await createTeam(page, 'Gece Grubu');
  await expect(page.getByText('Henüz şarkı yok. İlk şarkını ekle.')).toBeVisible();

  await createSong(page, 'Gece Treni');
  await expect(page.getByRole('heading', { name: 'Gece Treni' })).toBeVisible();
  await expect(page.getByText('1/3 şarkı')).toBeVisible();

  // The team root opens the first song.
  await page.goto(page.url().replace(/\/s\/.*$/, ''));
  await expect(page).toHaveURL(/\/s\/[0-9a-f-]{36}$/);

  await createSong(page, 'İkinci');
  await createSong(page, 'Üçüncü');
  await expect(page.getByText('3/3 şarkı')).toBeVisible();

  await page.getByRole('button', { name: 'Yeni şarkı' }).click();
  await page.getByLabel('Şarkı adı').fill('Dördüncü');
  await page.getByRole('button', { name: 'Ekle' }).click();
  await expect(page.getByRole('dialog', { name: 'Şarkı sınırına ulaştın' })).toBeVisible();
  await page.getByRole('button', { name: 'Tamam' }).click();
  await expect(page.getByRole('link', { name: 'Dördüncü' })).toHaveCount(0);
});
