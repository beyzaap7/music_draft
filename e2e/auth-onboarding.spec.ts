import { expect, test } from '@playwright/test';
import { createTeam, signIn, uniqueEmail } from './helpers';

test('new user signs in, onboards and lands in team', async ({ page }) => {
  await signIn(page, uniqueEmail('new'));
  await expect(page).toHaveURL(/\/onboarding$/);
  await createTeam(page, 'Paslı Teller');
  await expect(page.locator('[data-testid="sidebar"]:visible').getByText('Paslı Teller')).toBeVisible();
});

test('last selected team opens after sign out and sign in', async ({ page }) => {
  const email = uniqueEmail('multi');
  await signIn(page, email);
  await createTeam(page, 'Paslı Teller');
  await page.getByRole('link', { name: 'Yeni ekip' }).click();
  await createTeam(page, 'Yan Proje');

  await page.getByRole('button', { name: 'Ekip değiştir' }).click();
  await page.getByRole('menuitem', { name: 'Paslı Teller' }).click();
  await expect(page.locator('[data-testid="team-name"]:visible')).toHaveText('Paslı Teller');

  await page.getByRole('button', { name: 'Çıkış yap' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, email);
  await expect(page.locator('[data-testid="team-name"]:visible')).toHaveText('Paslı Teller');
});

test('non-member gets 404 for another team', async ({ page, browser }) => {
  const otherCtx = await browser.newContext();
  const other = await otherCtx.newPage();
  await signIn(other, uniqueEmail('other'));
  await createTeam(other, 'Başka Grup');
  const foreignUrl = new URL(other.url()).pathname;
  await otherCtx.close();

  await signIn(page, uniqueEmail('outsider'));
  const res = await page.goto(foreignUrl);
  expect(res?.status()).toBe(404);
});
