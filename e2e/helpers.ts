import { expect, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const MAILPIT = 'http://127.0.0.1:54324/api/v1';

type MailSummary = { ID: string; To: { Address: string }[]; Created: string };

export function uniqueEmail(name: string) {
  return `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

/** Waits for a new email to `to` that arrived after `since`, returns the first auth link in it. */
export async function readMagicLink(to: string, since: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/messages?limit=50`);
    const { messages } = (await res.json()) as { messages: MailSummary[] };
    const hit = messages.find(
      (m) => m.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()) && Date.parse(m.Created) >= since - 1000,
    );
    if (hit) {
      const msg = (await (await fetch(`${MAILPIT}/message/${hit.ID}`)).json()) as { HTML: string; Text: string };
      const body = (msg.HTML || msg.Text).replace(/&amp;/g, '&');
      const link = body.match(/https?:\/\/[^\s"'<>]+\/auth\/confirm\?[^\s"'<>]*/)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No magic link email for ${to}`);
}

/** Full magic-link sign-in from /login (or a page with `next`). */
export async function signIn(page: Page, email: string, path = '/login') {
  await page.goto(path);
  const since = Date.now();
  await page.getByLabel('E-posta').fill(email);
  await page.getByRole('button', { name: 'Giriş bağlantısı gönder' }).click();
  await expect(page.getByText('Bağlantı gönderildi. E-postanı kontrol et.')).toBeVisible();
  const link = await readMagicLink(email, since);
  await page.goto(link);
}

export async function createTeam(page: Page, name: string) {
  await page.getByLabel('Ekip adı').fill(name);
  await page.getByRole('button', { name: 'Ekibi oluştur' }).click();
  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}$/);
}

/** Creates a song from the song tabs and waits for its page. */
export async function createSong(page: Page, title: string) {
  await page.getByRole('button', { name: 'Yeni şarkı' }).click();
  await page.getByLabel('Yeni şarkının adı').fill(title);
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(page).toHaveURL(/\/t\/[0-9a-f-]{36}\/s\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('link', { exact: true, name: title })).toBeVisible();
}

/** Owner (with a team) and an invited member who joined, each in their own browser context. */
export async function setupTeamWithMember(browser: Browser, teamName = 'Ortak Grup') {
  const ownerEmail = uniqueEmail('owner');
  const memberEmail = uniqueEmail('member');
  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, ownerEmail);
  await createTeam(owner, teamName);
  const teamUrl = owner.url();

  const since = Date.now();
  await owner.getByRole('button', { name: 'E-posta ile davet et' }).click();
  await owner.getByLabel('E-posta').fill(memberEmail);
  await owner.getByRole('button', { name: 'Davet gönder' }).click();
  await expect(owner.getByText('Davet gönderildi.')).toBeVisible();

  const member = await (await browser.newContext()).newPage();
  await member.goto(await readMagicLink(memberEmail, since));
  await member.getByRole('button', { name: 'Katıl' }).click();
  await expect(member).toHaveURL(new RegExp(`${new URL(teamUrl).pathname}`));
  return { owner, member, teamUrl, ownerName: ownerEmail.split('@')[0] };
}

/** Waits until no autosave field has unsaved or in-flight changes. */
export async function settle(page: Page) {
  await expect(page.locator('[data-phase="dirty"], [data-phase="saving"], [data-phase="error"]')).toHaveCount(0);
}

export async function addSection(page: Page, kind: string) {
  await page.getByLabel('Bölüm türü').selectOption(kind);
  await page.getByRole('button', { name: 'Bölüm ekle' }).click();
}

export const sectionRow = (page: Page, name: string) => page.getByTestId('section-row').filter({ has: page.getByRole('heading', { name, exact: true }) });

/** Reads a variable from .env.local (Playwright does not load it). */
export function localEnv(name: string): string {
  const text = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
  const line = text.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : '';
}

/** A mono 16-bit PCM WAV tone (440 Hz) of `seconds`, for upload tests. */
export function toneWav(seconds = 2, name = 'tone.wav') {
  const rate = 8000;
  const samples = Math.round(rate * seconds);
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) buf.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
  return { name, mimeType: 'audio/wav', buffer: buf };
}

/** Uploads a file into a section's recordings and waits for the item to appear. */
export async function uploadRecording(page: Page, section: string, file = toneWav()) {
  const row = sectionRow(page, section);
  const before = await row.getByTestId('recording-item').count();
  await row.getByLabel('Dosya yükle').setInputFiles(file);
  await expect(row.getByTestId('recording-item')).toHaveCount(before + 1);
}

/** Service-role client for test setup that no user can do (e.g. filling the AI limit). */
export function adminClient() {
  return createClient(localEnv('NEXT_PUBLIC_SUPABASE_URL'), localEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
