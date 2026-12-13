# Plan 1 – Temel Altyapı (tasarım sistemi, giriş, ekip, davet) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bir kullanıcının e-posta linkiyle giriş yapıp ekip kurabildiği, e-postayla üye davet edebildiği ve ekipler arasında geçiş yapabildiği, tasarım sistemine oturmuş çalışan bir iskelet.

**Architecture:** Next.js App Router (TypeScript) + Supabase. Tüm yetki kuralları Postgres RLS ve `security definer` RPC'lerde; Next.js tarafı ince (server actions çağırır). Plan limitleri tek bir TS config + DB'de aynı değerler.

**Tech Stack:** Next.js 15, TypeScript, Tailwind v4, shadcn/ui (21st.dev bileşenleri yapı referansı), Supabase (CLI local stack, Postgres, Auth magic link, pgTAP), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-13-grup-sarki-calisma-alani-design.md`

## Yol haritası (her biri ayrı plan; bir önceki bitince yazılır)

1. **Bu plan:** tasarım sistemi + iskelet + giriş + ekip/davet/yetkiler.
2. Şarkı/bölüm/söz/akor CRUD, 3 şarkı limiti, çöp kutusu, canlı güncelleme, çakışma uyarısı, son hareketler.
3. Kayıt (MediaRecorder + IndexedDB parça yedeği + Wake Lock), yükleme, depolama limiti, oynatma, seçilen kayıt, tam şarkı dinleme, yorumlar.
4. Teori motoru (tonal.js) + asistan paneli + akor dinleme.
5. AI adaptörü + günlük limit (Europe/Berlin) + ekip ayarları/limit ekranı.
6. Kendi grupla deneme, hata düzeltme, herkese açık kayıt.

## Global Constraints

- Arayüz dili Türkçe; tüm kullanıcıya görünen metinler `src/lib/i18n/tr.ts` içinde.
- Plan değerleri (spec §3, §8): free → 3 şarkı, 500 MB depolama, günde 10 AI, kayıt başına 25 MB / 600 sn; pro → şarkı ve depolama sınırsız (`null`), günde 100 AI.
- `teams.plan` kullanıcı tarafından değiştirilemez; v1'de yalnızca elle (SQL) 'pro' yapılır.
- Yetkiler (spec §8): davet, üye çıkarma, şarkı silme, plan yalnızca ekip sahibi.
- Davet: e-postaya bağlı, 7 gün geçerli, geri alınabilir, tek kullanımlık; kullanıcı birden çok ekipte olabilir.
- Tasarım token'ları: zemin `#F5F4F0`, koyu `#1B1B1F`, vurgu `#4338CA`, kenar `#E0DED7`, ikincil metin `#5F5E66`; yazı tipleri Inter (gövde), Space Grotesk (başlık), JetBrains Mono (akor). Metin kontrastı ≥ 4.5:1, dokunma hedefi ≥ 44 px.
- Önkoşul: Node 20+, Docker Desktop (Supabase local için), Supabase CLI.

## Review Focus

1. Ekip sahibi istemciden `teams.plan = 'pro'` yazmaya çalışır → reddedilmeli (Task 3 pgTAP).
2. Davet linki başka e-postayla oturum açmış birine açılır → katılım reddedilmeli, anlaşılır mesaj (Task 3 pgTAP + Task 5 UI).
3. Süresi dolmuş / geri alınmış / kullanılmış davet → üyelik oluşmamalı, sebebi söyleyen mesaj (Task 3 pgTAP).
4. Ekibi olmayan kullanıcı giriş yapar → onboarding'e; birden çok ekibi olan → son seçtiği ekip açılır (Task 4 Playwright).
5. Sahip kendini çıkarmaya ya da üye başka üyeyi çıkarmaya çalışır → reddedilmeli (Task 3 pgTAP).

---

### Task 1: Proje iskeleti, git, araçlar

**Files:**
- Create: Next.js projesi (repo kökü), `vitest.config.ts`, `playwright.config.ts`, `src/lib/plans.ts`, `src/lib/i18n/tr.ts`, `.env.local.example`, `.gitignore`
- Test: `tests/unit/plans.test.ts`

**Interfaces:**
- Produces: `type Plan = 'free' | 'pro'`; `PLAN_LIMITS: Record<Plan, { songs: number | null; storageBytes: number | null; aiPerDay: number; maxRecordingBytes: number; maxRecordingSec: number }>`; `t: typeof tr` (sözlük nesnesi, `tr.auth.loginTitle` gibi iç içe anahtarlar).

- [ ] **Step 1:** `git init`, `npx create-next-app@latest . --ts --tailwind --app --src-dir --eslint --use-npm --no-turbopack`, `npx shadcn@latest init`, `npm i @supabase/supabase-js @supabase/ssr`, `npm i -D vitest @playwright/test`, `npx supabase init`.
- [ ] **Step 2: Failing test** `tests/unit/plans.test.ts`:

```ts
import { PLAN_LIMITS } from '@/lib/plans';
test('free plan limits match spec', () => {
  expect(PLAN_LIMITS.free).toEqual({ songs: 3, storageBytes: 500 * 1024 * 1024, aiPerDay: 10, maxRecordingBytes: 25 * 1024 * 1024, maxRecordingSec: 600 });
});
test('pro plan limits match spec', () => {
  expect(PLAN_LIMITS.pro).toMatchObject({ songs: null, storageBytes: null, aiPerDay: 100 });
});
```

- [ ] **Step 3:** `npx vitest run tests/unit/plans.test.ts` → FAIL (module not found).
- [ ] **Step 4:** `src/lib/plans.ts` ve `src/lib/i18n/tr.ts` (başlangıç anahtarları: auth, onboarding, team, invite, errors) yaz.
- [ ] **Step 5:** Aynı komut → PASS. `npm run build` → başarılı.
- [ ] **Step 6:** Commit `chore: scaffold next + supabase + plan limits`.

### Task 2: Tasarım sistemi (Figma → token'lar → shadcn tema)

**Files:**
- Modify: `src/app/globals.css` (CSS değişkenleri), `src/app/layout.tsx` (next/font: Inter, Space Grotesk, JetBrains Mono)
- Create: `src/components/ui/*` (shadcn: button, input, label, card, dropdown-menu, sonner, avatar)

**Interfaces:**
- Produces: Tailwind sınıfları `bg-background`, `text-foreground`, `bg-primary`, `border-border`, `text-muted-foreground`, `font-display`, `font-mono`.

- [ ] **Step 1:** Figma MCP: yeni dosya "Grup Şarkı – Tasarım Sistemi"; Global Constraints'teki renk ve yazı tiplerini Figma değişkenleri/text style olarak oluştur; canvas'taki iki ekranı (masaüstü + telefon) referans çerçeve olarak ekle. Doğrulama: `get_screenshot` ile değişken sayfası görünür.
- [ ] **Step 2:** 21st.dev `find`: "team switcher dropdown", "magic link login form", "invite members form" (her biri ayrı sorgu). Yapıyı al, görünüm bizim token'larımızla. Kullanılan bileşen linklerini commit mesajına yaz.
- [ ] **Step 3:** Token'ları `globals.css`'e (shadcn değişkenleri: `--background #F5F4F0`, `--foreground #1B1B1F`, `--primary #4338CA`, `--border #E0DED7`, `--muted-foreground #5F5E66`) ve fontları `layout.tsx`'e işle; `npx shadcn add button input label card dropdown-menu sonner avatar`.
- [ ] **Step 4:** Doğrulama: `npm run build` başarılı; `mcp__claude_ai_21st__check` değiştirilen dosyalarda kritik bulgu yok.
- [ ] **Step 5:** Commit `feat: design tokens and base ui`.

### Task 3: Veritabanı şeması + RLS + RPC'ler

**Files:**
- Create: `supabase/migrations/20261213000001_teams.sql`
- Test: `supabase/tests/teams_rls.test.sql` (pgTAP)

**Interfaces:**
- Produces (tablolar): `profiles(id uuid pk → auth.users, display_name text, last_team_id uuid null)`, `teams(id uuid, name text, plan text check in ('free','pro') default 'free', owner_id uuid, created_at)`, `team_members(team_id, user_id, role text check in ('owner','member'), role_label text null, joined_at, pk(team_id,user_id))`, `invites(id uuid, team_id, email citext, token uuid unique default gen_random_uuid(), invited_by uuid, expires_at timestamptz default now() + interval '7 days', revoked_at, accepted_at)`.
- Produces (fonksiyonlar): `is_team_member(team uuid) returns bool`, `is_team_owner(team uuid) returns bool` (security definer, stable); RPC `create_team(p_name text) returns uuid` (takım + owner üyeliği atomik); RPC `accept_invite(p_token uuid) returns uuid` (team_id; hata kodları: `invite_not_found`, `invite_expired`, `invite_revoked`, `invite_used`, `invite_email_mismatch`); RPC `remove_member(p_team uuid, p_user uuid) returns void` (hata: `not_owner`, `cannot_remove_owner`); trigger: `auth.users` insert → `profiles` satırı.
- RLS: `teams` select = üye; update yalnızca sahip ve **yalnızca `name` kolonu** (`revoke update on teams from authenticated; grant update(name) on teams to authenticated`). `team_members` select = aynı ekibin üyesi; insert/delete yalnızca RPC üzerinden (doğrudan politika yok), üye kendi `role_label`'ını güncelleyebilir. `invites` select/insert/update = sahip. `profiles` select = kendisi veya ortak ekip üyesi; update = kendisi.

- [ ] **Step 1: Failing pgTAP testleri** (her biri `tests.authenticate_as(...)` ile; yardımcılar için `basejump-supabase_test_helpers` kullan):
  - `create_team` çağıranı `owner` yapar.
  - Üye olmayan `teams` satırını göremez (`results_eq` boş).
  - Sahip `update teams set plan='pro'` → `throws_ok` (izin hatası).
  - Sahip `update teams set name='X'` → başarılı.
  - Doğru e-postayla `accept_invite` → üyelik oluşur, `accepted_at` dolar.
  - Farklı e-posta → `throws_ok(..., 'invite_email_mismatch')`.
  - `expires_at` geçmiş → `invite_expired`; `revoked_at` dolu → `invite_revoked`; ikinci kullanım → `invite_used`.
  - Üye `remove_member` → `not_owner`; sahip kendini → `cannot_remove_owner`; sahip üyeyi → üyelik silinir.
  - Üye `invites` insert → reddedilir.
- [ ] **Step 2:** `npx supabase start` sonra `npx supabase test db` → FAIL.
- [ ] **Step 3:** Migration'ı yaz (yukarıdaki Interfaces birebir).
- [ ] **Step 4:** `npx supabase db reset && npx supabase test db` → tüm testler PASS.
- [ ] **Step 5:** `npx supabase gen types typescript --local > src/lib/supabase/database.types.ts`; commit `feat: teams schema with rls`.

### Task 4: Giriş (magic link), oturum, onboarding, ekip geçişi

**Files:**
- Create: `src/lib/supabase/server.ts`, `src/lib/supabase/client.ts`, `src/middleware.ts`, `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`, `src/app/onboarding/page.tsx`, `src/app/t/[teamId]/layout.tsx`, `src/app/t/[teamId]/page.tsx`, `src/app/page.tsx`, `src/features/teams/actions.ts`, `src/components/team-switcher.tsx`, `src/components/app-sidebar.tsx`
- Test: `e2e/auth-onboarding.spec.ts`

**Interfaces:**
- Consumes: `create_team`, `profiles.last_team_id`, `database.types.ts`.
- Produces: `createServerClient(): SupabaseClient<Database>` (`server.ts`), `createBrowserClient()` (`client.ts`); server action `createTeam(formData): Promise<{ error?: string }>` → `/t/<id>`'e yönlendirir; server action `switchTeam(teamId: string)` → `profiles.last_team_id` günceller ve yönlendirir. `/` rotası: oturum yok → `/login`; ekip yok → `/onboarding`; varsa `last_team_id` (yoksa ilk ekip) → `/t/<id>`. `/t/[teamId]` üye değilse `notFound()`.

- [ ] **Step 1: Failing e2e** (Playwright; magic link'i local Supabase'in Mailpit'inden `http://127.0.0.1:54324/api/v1/messages` ile oku):
  - Yeni e-posta giriş → onboarding görünür → "Paslı Teller" ekibi kurulur → `/t/<id>` sidebar'da "Paslı Teller".
  - Aynı kullanıcı ikinci ekip "Yan Proje" kurar → switcher'dan "Paslı Teller" seçilir → çıkış/giriş sonrası `/` "Paslı Teller"i açar.
  - Üye olmadığı `/t/<başka-id>` → 404.
- [ ] **Step 2:** `npx playwright test e2e/auth-onboarding.spec.ts` → FAIL.
- [ ] **Step 3:** Dosyaları uygula; UI Task 2 bileşenleri ve `tr.ts` metinleriyle; sidebar canvas'taki koyu panel düzeninde (ekip adı, üyeler listesi, davet butonu yeri).
- [ ] **Step 4:** Aynı komut → PASS; `npm run build` başarılı.
- [ ] **Step 5:** Commit `feat: magic link auth, onboarding, team switcher`.

### Task 5: Davet gönderme, kabul, geri alma, üye çıkarma

**Files:**
- Create: `src/features/teams/invite-actions.ts`, `src/app/invite/[token]/page.tsx`, `src/components/invite-dialog.tsx`, `src/components/member-list.tsx`, `src/lib/invite-errors.ts`
- Test: `tests/unit/invite-errors.test.ts`, `e2e/invite.spec.ts`

**Interfaces:**
- Consumes: `accept_invite`, `remove_member`, `is_team_owner`.
- Produces: `createInvite(teamId: string, email: string): Promise<{ error?: string }>` (davet satırı + Supabase `auth.admin.inviteUserByEmail` yerine `signInWithOtp` ile `/invite/<token>` yönlendirmeli e-posta; service role yalnızca sunucuda); `revokeInvite(inviteId: string)`; `removeMember(teamId: string, userId: string)`; `inviteErrorMessage(code: string): string` → `tr.invite.errors[code]`, bilinmeyen kod için `tr.errors.generic`.

- [ ] **Step 1: Failing unit test:** `inviteErrorMessage('invite_expired')` → `'Bu davetin süresi dolmuş. Ekip sahibinden yeni davet iste.'`; `'invite_email_mismatch'` → `'Bu davet başka bir e-posta adresine gönderilmiş.'`; `'xyz'` → `tr.errors.generic`.
- [ ] **Step 2: Failing e2e:** sahip "deniz@example.com"u davet eder → Mailpit'teki linkle Deniz (hesabı yok) giriş yapar → `/invite/<token>` "Katıl" → Deniz'in sidebar'ında ekip görünür; sahip üye listesinde Deniz'i görür ve çıkarır; geri alınmış davet linki açılınca hata mesajı görünür; üye (sahip olmayan) davet butonunu görmez.
- [ ] **Step 3:** `npx vitest run tests/unit/invite-errors.test.ts` ve `npx playwright test e2e/invite.spec.ts` → FAIL.
- [ ] **Step 4:** Uygula.
- [ ] **Step 5:** İki komut → PASS; `npx supabase test db` hâlâ PASS.
- [ ] **Step 6:** `mcp__claude_ai_21st__check` ile değişen UI dosyaları; geçerli bulguları düzelt. Commit `feat: invites and member management`.

### Task 6: Yayına alma (Vercel + Supabase cloud)

**Files:**
- Create: `docs/deploy.md` (adımlar, env değişkenleri listesi)

- [ ] **Step 1:** Supabase cloud projesi (bölge: Frankfurt `eu-central-1`); `npx supabase link` + `npx supabase db push`.
- [ ] **Step 2:** Auth ayarları: Site URL ve redirect `https://<vercel-domain>/auth/callback`.
- [ ] **Step 3:** Vercel projesi; env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- [ ] **Step 4:** Doğrulama: canlı adreste kendi e-postanla giriş → ekip kur → bir grup üyesini davet et → kabul eder.
- [ ] **Step 5:** Commit `docs: deploy guide`.
