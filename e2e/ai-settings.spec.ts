import { expect, test, type Page } from '@playwright/test';
import { addSection, adminClient, createSong, createTeam, sectionRow, settle, signIn, uniqueEmail } from './helpers';

// Needs the dev server started with AI_PROVIDER=fake (playwright.config.ts sets it for its own server).

async function songWithVerse(page: Page, team: string) {
  await signIn(page, uniqueEmail('ai'));
  await createTeam(page, team);
  await createSong(page, 'Yağmur');
  await page.getByLabel('Ton').fill('Am');
  await addSection(page, 'verse');
  await expect(sectionRow(page, 'Verse')).toBeVisible();
  await sectionRow(page, 'Verse').getByLabel('Akorlar').fill('Am F C G');
  await settle(page);
  return page.getByRole('complementary', { name: 'Armoni asistanı' });
}

const teamIdOf = (page: Page) => new URL(page.url()).pathname.split('/')[2];

test('explains a suggestion', async ({ page }) => {
  const panel = await songWithVerse(page, 'AI Grubu');
  await panel.getByRole('button', { name: 'AI ile açıkla' }).first().click();
  await expect(panel.getByText(/Örnek açıklama/)).toBeVisible();
  await expect(panel.getByText('Bugün 1/10 AI önerisi kullanıldı')).toBeVisible();
  await expect(panel.getByText(/sağlayıcı gönderilen akor ve sözleri eğitimde kullanabilir/)).toBeVisible();
});

test('a style asks the AI for advice in that style', async ({ page }) => {
  const panel = await songWithVerse(page, 'Tarz Grubu');
  const submit = panel.getByRole('button', { name: 'Tarza göre öner' });
  await expect(submit).toBeDisabled();
  await panel.getByLabel('Tarz').fill('akustik');
  await panel.getByLabel('Tarz').press('Enter');
  await expect(panel.getByText(/Örnek açıklama \(akustik\)/)).toBeVisible();
  await panel.getByLabel('Tarz').fill('metal');
  await submit.click();
  await expect(panel.getByText(/Örnek açıklama \(metal\)/)).toBeVisible();
});

test('AI limit opens the Pro dialog', async ({ page }) => {
  const panel = await songWithVerse(page, 'Limit Grubu');
  const teamId = teamIdOf(page);
  const admin = adminClient();
  const { data: owner } = await admin.from('teams').select('owner_id').eq('id', teamId).single();
  const { data: day } = await admin.rpc('berlin_day', { ts: new Date().toISOString() });
  const rows = Array.from({ length: 10 }, () => ({ team_id: teamId, user_id: owner!.owner_id, day, status: 'ok' }));
  const { error } = await admin.from('ai_usage').insert(rows);
  expect(error).toBeNull();

  await panel.getByRole('button', { name: 'AI ile açıkla' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Bugünkü AI hakkı doldu' })).toBeVisible();
});

test('settings shows plan, usage and members', async ({ page }) => {
  const email = uniqueEmail('settings');
  await signIn(page, email);
  await createTeam(page, 'Ayar Grubu');
  await createSong(page, 'Tek Şarkı');
  await page.getByTestId('sidebar').getByRole('link', { name: 'Ayarlar' }).click();
  await expect(page.getByRole('heading', { name: 'Ekip ayarları' })).toBeVisible();
  await expect(page.getByTestId('plan-name')).toHaveText('Ücretsiz');
  await expect(page.getByTestId('usage-row').filter({ hasText: 'Şarkılar' })).toContainText('1/3');
  await expect(page.getByTestId('usage-row').filter({ hasText: 'Depolama' })).toContainText('0.0 MB / 500 MB');
  await expect(page.getByTestId('usage-row').filter({ hasText: 'AI (bugün)' })).toContainText('0/10');
  await expect(page.getByRole('main').getByRole('region', { name: 'Üyeler' }).getByText('Sahip')).toBeVisible();
  await expect(page.getByText(/sağlayıcı gönderilen akor ve sözleri eğitimde kullanabilir/)).toBeVisible();
});
