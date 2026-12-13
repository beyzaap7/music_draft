import { expect, test } from '@playwright/test';
import { createTeam, readMagicLink, signIn, uniqueEmail } from './helpers';

test('owner invites, invitee joins, owner removes; revoked link shows error', async ({ page, browser }) => {
  const ownerEmail = uniqueEmail('owner');
  const denizEmail = uniqueEmail('deniz');

  await signIn(page, ownerEmail);
  await createTeam(page, 'Paslı Teller');
  const teamPath = new URL(page.url()).pathname;

  // Owner invites Deniz.
  let since = Date.now();
  await page.getByRole('button', { name: 'E-posta ile davet et' }).click();
  await page.getByLabel('E-posta').fill(denizEmail);
  await page.getByRole('button', { name: 'Davet gönder' }).click();
  await expect(page.getByText('Davet gönderildi.')).toBeVisible();

  // Deniz (no account) opens the emailed link, signs in, joins.
  const denizCtx = await browser.newContext();
  const deniz = await denizCtx.newPage();
  await deniz.goto(await readMagicLink(denizEmail, since));
  await expect(deniz).toHaveURL(/\/invite\/[0-9a-f-]{36}$/);
  await deniz.getByRole('button', { name: 'Katıl' }).click();
  await expect(deniz).toHaveURL(new RegExp(`${teamPath}$`));
  await expect(deniz.locator('[data-testid="team-name"]:visible')).toHaveText('Paslı Teller');
  // A member (not owner) does not see the invite button.
  await expect(deniz.getByRole('button', { name: 'E-posta ile davet et' })).toHaveCount(0);

  // Owner sees Deniz in member list and removes them.
  await page.reload();
  const row = page.getByTestId('member-row').filter({ hasText: denizEmail.split('@')[0] });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Çıkar' }).click();
  await expect(row).toHaveCount(0);

  // Owner invites again, revokes; the revoked link shows an error.
  const secondEmail = uniqueEmail('ece');
  since = Date.now();
  await page.getByRole('button', { name: 'E-posta ile davet et' }).click();
  await page.getByLabel('E-posta').fill(secondEmail);
  await page.getByRole('button', { name: 'Davet gönder' }).click();
  await expect(page.getByText('Davet gönderildi.')).toBeVisible();
  const link = await readMagicLink(secondEmail, since);
  await page.getByTestId('pending-invite').filter({ hasText: secondEmail }).getByRole('button', { name: 'Daveti geri al' }).click();
  await expect(page.getByTestId('pending-invite').filter({ hasText: secondEmail })).toHaveCount(0);

  const eceCtx = await browser.newContext();
  const ece = await eceCtx.newPage();
  await ece.goto(link);
  await expect(ece.getByText('Bu davet geri alınmış.')).toBeVisible();

  await denizCtx.close();
  await eceCtx.close();
});
