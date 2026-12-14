import { expect, test } from '@playwright/test';
import { addSection, createSong, sectionRow, settle, setupTeamWithMember, uploadRecording } from './helpers';

test('changes by one member appear for the other without reloading', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Canlı Grup');
  await createSong(owner, 'Canlı Şarkı');
  await addSection(owner, 'verse');
  await expect(sectionRow(owner, 'Verse')).toBeVisible();
  await member.goto(owner.url());
  await expect(sectionRow(member, 'Verse')).toBeVisible();

  // Member adds a section → owner sees it.
  await addSection(member, 'chorus');
  await expect(sectionRow(owner, 'Nakarat')).toBeVisible({ timeout: 5_000 });

  // Owner edits chords → member sees them; member's own unsaved text is kept.
  // By position: once the label autosaves, the row is no longer titled "Nakarat".
  const memberLabel = member.getByTestId('section-row').nth(1).getByLabel('Bölüm adı');
  await memberLabel.fill('Büyük nakarat');
  await sectionRow(owner, 'Verse').getByLabel('Akorlar').fill('Am G');
  await sectionRow(owner, 'Verse').getByLabel('Akorlar').press('Tab');
  await expect(sectionRow(member, 'Verse').getByLabel('Akorlar')).toHaveValue('Am G', { timeout: 5_000 });
  await expect(memberLabel).toHaveValue('Büyük nakarat');
  await settle(member);

  // Member's lyric idea shows up in the owner's recent activity.
  const verse = sectionRow(member, 'Verse');
  await verse.getByRole('button', { name: 'Söz fikri ekle' }).click();
  await verse.getByLabel('Söz fikri').fill('Canlı söz');
  await verse.getByRole('button', { name: 'Kaydet' }).click();
  await expect(owner.getByTestId('activity-feed')).toContainText('Verse bölümüne söz ekledi', { timeout: 5_000 });

  // Owner creates a song → a new tab appears for the member.
  await createSong(owner, 'Yepyeni');
  await expect(member.getByRole('link', { exact: true, name: 'Yepyeni' })).toBeVisible({ timeout: 5_000 });

  await owner.context().close();
  await member.context().close();
});

test('recordings and comments appear live for the other member', async ({ browser }) => {
  const { owner, member } = await setupTeamWithMember(browser, 'Canlı Kayıt');
  await createSong(owner, 'Canlı Kayıt Şarkısı');
  await addSection(owner, 'verse');
  await expect(sectionRow(owner, 'Verse')).toBeVisible();
  await member.goto(owner.url());
  await expect(sectionRow(member, 'Verse')).toBeVisible();

  await uploadRecording(owner, 'Verse');
  await expect(sectionRow(member, 'Verse').getByTestId('recording-item')).toHaveCount(1, { timeout: 5_000 });
  await expect(member.getByTestId('activity-feed')).toContainText('Verse bölümüne kayıt ekledi', { timeout: 5_000 });

  await sectionRow(member, 'Verse').getByPlaceholder('Yorum yaz…').fill('harika giriş');
  await sectionRow(member, 'Verse').getByRole('button', { name: 'Gönder' }).click();
  await expect(sectionRow(owner, 'Verse').getByTestId('comment')).toContainText('harika giriş', { timeout: 5_000 });

  // Deletions log no activity; they still reach the other member.
  owner.once('dialog', (d) => d.accept());
  await sectionRow(owner, 'Verse').getByRole('button', { name: 'Kaydı sil' }).click();
  await expect(sectionRow(member, 'Verse').getByTestId('recording-item')).toHaveCount(0, { timeout: 5_000 });

  await owner.context().close();
  await member.context().close();
});
