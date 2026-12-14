import { expect, test } from '@playwright/test';
import { addSection, createSong, createTeam, sectionRow, settle, signIn, uniqueEmail } from './helpers';

test('assistant marks fit, suggests, plays and applies', async ({ page }) => {
  await signIn(page, uniqueEmail('theory'));
  await createTeam(page, 'Teori Grubu');
  await createSong(page, 'Gece Treni');
  await page.getByLabel('Ton').fill('Am');
  await addSection(page, 'verse');
  await expect(sectionRow(page, 'Verse')).toBeVisible();
  await addSection(page, 'chorus');
  await expect(sectionRow(page, 'Nakarat')).toBeVisible();
  await sectionRow(page, 'Verse').getByLabel('Akorlar').fill('Am F C G');
  await sectionRow(page, 'Nakarat').getByLabel('Akorlar').fill('Am Bb E');
  await settle(page);

  const chorus = sectionRow(page, 'Nakarat');
  await expect(chorus.locator('[data-testid="chord-chip"][data-chord="Bb"]')).toHaveAttribute('data-fit', 'foreign');
  await expect(chorus.locator('[data-testid="chord-chip"][data-chord="E"]')).toHaveAttribute('data-fit', 'dominant');

  const panel = page.getByRole('complementary', { name: 'Armoni asistanı' });
  await expect(panel.getByText('Ton: Am')).toBeVisible();
  await expect(panel.getByLabel('Hedef bölüm').locator('option:checked')).toHaveText('Nakarat');
  await expect(panel.getByLabel('Karşılaştır').locator('option:checked')).toHaveText('Verse');
  await expect(panel.getByText(/Kontrast: \d+/).first()).toBeVisible();

  const faster = panel.getByRole('article').filter({ hasText: 'Aynı akorlar, hızlı değişim' });
  await faster.getByRole('button', { name: 'Dinle' }).click();
  await expect(faster.getByRole('button', { name: 'Durdur' })).toBeVisible();
  await faster.getByRole('button', { name: 'Durdur' }).click();
  await expect(faster.getByRole('button', { name: 'Dinle' })).toBeVisible();

  await faster.getByRole('button', { name: 'Uygula' }).click();
  await expect(chorus.getByLabel('Akorlar')).toHaveValue('Am Bb | E');

  await chorus.getByLabel('Melodi aralığı').selectOption('wide');
  await sectionRow(page, 'Verse').getByLabel('Melodi aralığı').selectOption('narrow');
  await settle(page);
  await expect(panel.getByText('Melodi aralığı: 100%')).toBeVisible();
});

test('an unreadable key is reported, not guessed', async ({ page }) => {
  await signIn(page, uniqueEmail('theorykey'));
  await createTeam(page, 'Ton Grubu');
  await createSong(page, 'Ton Testi');
  await page.getByLabel('Ton').fill('La');
  await addSection(page, 'verse');
  await sectionRow(page, 'Verse').getByLabel('Akorlar').fill('F C G');
  await settle(page);
  const panel = page.getByRole('complementary', { name: 'Armoni asistanı' });
  await expect(panel.getByText('"La" tonunu çözemedim. Örnek: Am, C, F#m.')).toBeVisible();
  await expect(panel.getByText('Ton tahmini: emin değilim.')).toBeVisible();
  await expect(sectionRow(page, 'Verse').locator('[data-testid="chord-chip"][data-fit="none"]')).toHaveCount(3);

  // Phone width: the panel sits below the table and nothing scrolls sideways.
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
