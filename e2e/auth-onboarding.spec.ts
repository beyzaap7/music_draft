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

test('a signed-in browser is remembered: no login form and no second email', async ({ page, context }) => {
  const email = uniqueEmail('remember');
  await page.goto('/login');
  const staleTab = await context.newPage();
  await staleTab.goto('/login');
  await signIn(page, email);
  await createTeam(page, 'Hatırlayanlar');
  const teamUrl = page.url();

  // The session cookie outlives the browser session.
  const auth = (await context.cookies()).filter((c) => c.name.includes('auth-token'));
  expect(auth.length).toBeGreaterThan(0);
  for (const c of auth) expect(c.expires).toBeGreaterThan(Date.now() / 1000 + 30 * 86_400);

  await page.goto('/login');
  await expect(page).toHaveURL(teamUrl);

  // A login form opened before signing in continues without sending an email.
  await staleTab.getByLabel('E-posta').fill(email);
  await staleTab.getByRole('button', { name: 'Giriş bağlantısı gönder' }).click();
  await expect(staleTab).toHaveURL(teamUrl);

  // A used or expired link offers to continue with the remembered account.
  await page.goto('/auth/confirm?token_hash=expired&type=email');
  await expect(page.getByText(`${email} olarak giriş yaptın.`)).toBeVisible();
  await page.getByRole('link', { name: 'Bu hesapla devam et' }).click();
  await expect(page).toHaveURL(teamUrl);
});

test('switching accounts signs out this browser only and keeps the destination', async ({ page, browser }) => {
  const email = uniqueEmail('switch');
  await signIn(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
  const other = await (await browser.newContext()).newPage();
  // Auth allows one email per second and address.
  await other.waitForTimeout(1500);
  await signIn(other, email);
  await expect(other).toHaveURL(/\/onboarding$/);

  const invite = '/invite/00000000-0000-0000-0000-000000000000';
  await page.goto(invite);
  await page.getByRole('button', { name: 'Çıkış yap, başka hesapla gir' }).click();
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent(invite)}`);
  await signIn(page, uniqueEmail('second'), `/login?next=${encodeURIComponent(invite)}`);
  await expect(page).toHaveURL(invite);

  await other.goto('/login');
  await expect(other).toHaveURL(/\/onboarding$/);
  await other.context().close();
});
