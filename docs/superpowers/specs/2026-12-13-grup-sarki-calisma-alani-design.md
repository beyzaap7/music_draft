# Grup Şarkı Çalışma Alanı – Tasarım

Tarih: 2026-12-13 · Referans UI: https://claude.ai/artifact/A8dmwwZtayAoN7LEKGpSrw ("Gece Treni" masaüstü + telefon ekranı)

## 1. Amaç ve neden

Bir müzik grubunun şarkı yazma sürecini (ses kayıtları, söz fikirleri, akorlar, yorumlar) dağınık mesajlaşmadan çıkarıp tek bir yerde, bölüm bölüm toplamak. İlk kullanıcı kendi grubumuz (4 kişi: söz/melodi, vokal, gitar, davul). Ürün baştan çok gruplu kurulur ki başka gruplar da kayıt olup temel özellikleri kullanabilsin; ileride ücretli üyelik.

## 2. Hedefler / hedef dışı / anti-hedefler

**Hedefler (v1)**
- Ekip oluşturma, e-posta ile davet, üyelik.
- Ekip başına şarkılar: başlık, ton, BPM, durum (Fikir / Demo / Hazır).
- Şarkı = sıralı bölümler (Verse, Pre-Chorus, Nakarat, Bridge, özel ad). Her bölümde: akor dizisi, söz fikirleri (birden çok, biri "seçilen"), ses kayıtları (birden çok, biri "seçilen"), yorumlar (kayıtta saniyeye bağlanabilir, ör. "0:12").
- Tarayıcıdan mikrofonla kayıt + dosya yükleme.
- "Tam şarkıyı dinle": her bölümün seçilen kaydını bölüm sırasıyla arka arkaya çalar (miksaj yok).
- Son hareketler akışı; başka üye bir şey eklediğinde açık ekran birkaç saniyede güncellenir.
- Teori motoru (kural tabanlı) + AI açıklama katmanı (bkz. §5).
- Masaüstü ve telefonda kullanılabilir (responsive; referans telefon ekranı var).

**Hedef dışı (v1)**
- Ödeme altyapısı (Stripe vb.). Plan alanı ve limitler var, ödeme yok.
- Aynı metni aynı anda birden çok kişinin harf harf düzenlemesi (Google Docs tarzı).
- Çok kanallı miksaj, efekt, DAW özellikleri.
- Native mobil uygulama.

**Anti-hedefler (çalışsa bile başarısızlık sayılır)**
- Kayıt kaybı (yükleme yarıda kalınca sessizce kaybolması).
- Telefonda kayıt almanın zahmetli olması (grubun asıl kullanım anı prova/an).
- Teori motorunun yanlış akor/ton söylemesi (güven kaybı).
- Uygulamanın bir DAW'a dönüşmesi; basitlik ana değer.

## 3. Kısıtlar

- Başlangıç maliyeti ~0: ücretsiz katmanlar (Vercel, Supabase, gerekirse Cloudflare R2, ücretsiz AI API kotası).
- Ücretsiz plan limitleri: ekip başına **3 şarkı**, **500 MB** toplam kayıt, **günde 10 AI önerisi**. Limitler tek bir yerde (config + DB kuralı) tanımlı, ekip `plan` alanına göre ('free' | 'pro'). Kendi ekibimiz 'pro' işaretlenir.
- Arayüz dili v1'de Türkçe; metinler tek bir sözlük dosyasında (ileride İngilizce için).

## 4. Yaklaşımlar

| | Yaklaşım | Artı | Eksi |
|---|---|---|---|
| **A (seçilen)** | Next.js + Supabase (Postgres, Auth, Storage, Realtime) + Vercel | En hızlı, 0 TL başlangıç, ilişkisel veri ve RLS ile ekip/limit kuralları DB'de, 21st.dev (React/shadcn) ile birebir uyum | Supabase'e kısmi bağımlılık (altı standart Postgres, taşınabilir) |
| B | Next.js + Firebase | Hızlı başlangıç | İç içe ilişkisel veri ve "3 şarkı" kuralı belge DB'de zahmetli; fatura öngörüsü zayıf |
| C | Kendi sunucu (Node + Postgres + R2, VPS) | Tam kontrol | Auth, realtime, yedek, güvenlik hepsi bizde; bu aşamada zaman kaybı |

Kullanıcı A'yı seçti.

## 5. Kararlaştırılan "nasıl"

**Yığın:** Next.js (App Router, TypeScript), Tailwind + shadcn/ui, Supabase (Postgres + RLS, Auth e-posta magic link, Storage, Realtime), Vercel. Ses dosyaları Supabase Storage'da; 1 GB'a yaklaşınca Cloudflare R2'ye taşınabilecek şekilde depolama erişimi tek modülden geçer.

**Veri modeli (özet):** `profiles`, `teams (plan)`, `team_members (role: owner|member, rol etiketi: "vokal" vb.)`, `invites`, `songs (team_id, title, key, bpm, status)`, `sections (song_id, kind, label, position, chords, bars_per_chord)`, `lyric_ideas (section_id, author_id, body, is_selected)`, `recordings (section_id, author_id, storage_path, duration_sec, size_bytes, label, is_selected)`, `comments (section_id, recording_id?, at_sec?, author_id, body)`, `activity (team_id, actor_id, verb, target)`, `ai_usage (team_id, date, count)`. Tüm tablolarda RLS: kullanıcı yalnızca üyesi olduğu ekibin verisini görür/yazar. Şarkı limiti ve depolama limiti DB tarafında (trigger/policy) zorlanır, UI yalnızca gösterir.

**Canlı güncelleme:** Supabase Realtime ile şarkı sayfası ilgili tablolardaki değişiklikleri dinler; çakışmada "son yazan kazanır" (alan bazında).

**Kayıt:** MediaRecorder (tarayıcı), telefon dahil. Yükleme kesilirse kayıt yerelde (IndexedDB) tutulup tekrar denenir (anti-hedef: kayıt kaybı). Dosya yükleme de desteklenir (m4a/mp3/wav/webm).

**Teori motoru (kural tabanlı, ücretsiz, sınırsız):** tonal.js üzerine.
- Bölüm akorlarından ton tahmini; akorların tona uyumu (tona yabancı akorları işaretleme, ör. Am tonunda E = dominant, geçerli).
- Hedef bölüm için akor dizisi önerileri (ör. farklı akordan giriş, paralel majör rengi, aynı akorlar hızlı değişim) — referans UI'daki 3 öneri tipi.
- Verse ↔ Nakarat kontrast skoru (akor farklılığı; melodi aralığı ve ritim yoğunluğu v1'de kullanıcı girdisi/etiket, otomatik ses analizi değil).
- Öneriyi "Dinle": basit sentezle (Web Audio / Tone.js) akorları çalar.

**AI katmanı (ücretsiz model):** Teori motorunun çıktısını alır, öneriyi Türkçe açıklar ve söz/tarza göre varyasyon önerir; hesap yapmaz. Sağlayıcı tek bir adaptör arkasında (başlangıç: Gemini veya Groq ücretsiz katmanı), env değişkeniyle değiştirilebilir. Ekip başına günlük limit (`ai_usage`). Ücretsiz katmanın verileri eğitimde kullanabileceği kullanıcıya ayarlarda belirtilir.

**Tasarım süreci:** Canvas'taki iki ekran referans. Figma'ya aktarılıp tasarım sistemi (renk, tipografi, bileşenler) orada netleştirilir; mevcut görünüm: Inter + Space Grotesk + JetBrains Mono, zemin #F5F4F0, koyu #1B1B1F, vurgu #4338CA. Bileşenler (sekme, kayıt kartı, ses oynatıcı, davet formu, boş durumlar) 21st.dev'den yapı/davranış olarak alınır, görünüm bizim token'larımızla.

## 6. Ekranlar (v1)

1. Giriş (magic link) → ekip yoksa "ekip oluştur".
2. Şarkı sayfası (referans masaüstü/telefon): sol panel ekip/üyeler/davet/son hareketler; şarkı sekmeleri; başlık + ton/BPM/durum; bölüm tablosu (akor · söz · kayıtlar); armoni asistanı paneli.
3. Davet kabul sayfası.
4. Ekip ayarları: üyeler, plan ve limit kullanımı (şarkı x/3, depolama, AI günlük).
5. Limit dolunca: "Pro'ya geç" bilgi ekranı (ödeme yok; "bize yaz" bağlantısı).

## 7. Aşamalar

1. Tasarım sistemi (Figma) + iskelet proje, auth, ekip/davet.
2. Şarkı + bölüm + söz + akor CRUD, canlı güncelleme, son hareketler.
3. Kayıt/yükleme/oynatma, seçilen kayıt, tam şarkı dinleme, yorumlar.
4. Teori motoru + asistan paneli.
5. AI açıklama katmanı + limitler + ayarlar ekranı.
6. Kendi grubumuzla deneme; sonra herkese açık kayıt.

## 8. Uygulayıcı kontrolü sonrası kararlar (Claude'un kararları, kullanıcı kontrol edecek)

- **Limitler:** Depolama ekip başına sayılır, kayıt silinince düşer. Kayıt başına üst sınır 25 MB / 10 dk. Şarkı limiti silinmemiş tüm şarkıları sayar (durum fark etmez). Limit aşan yükleme reddedilir ama kayıt yerelde kalır ve kullanıcıya "yer aç veya Pro" denir; sessizce silinmez. Silme: 30 gün geri alınabilir çöp kutusu (soft delete); çöptekiler limite sayılmaz.
- **Kayıt güvenliği:** Kayıt sırasında parçalar sürekli IndexedDB'ye yazılır; yerel kopya sunucu onayı gelene kadar silinmez. iOS Safari için mp4/aac, diğerleri webm/opus. Kayıt ekranında "ekranı kilitleme" uyarısı + Wake Lock API.
- **Davet:** Hesabı olmayan da kabul edebilir (magic link ile kaydolur, sonra katılır). Davet linki davet edilen e-postaya bağlı, 7 gün geçerli, geri alınabilir. Kullanıcı birden çok ekipte olabilir; sol panelde ekip değiştirici.
- **AI limiti:** Yalnızca başarılı AI yanıtları sayılır; gün sınırı Berlin saatiyle (Europe/Berlin, kullanıcı kararı).
- **Yetkiler (kullanıcı onayladı):** Tüm üyeler şarkı, bölüm, söz, akor, kayıt ekler ve "seçilen"i değiştirir. Üye yalnızca kendi kaydını/sözünü/yorumunu siler; başkasınınkini yalnızca ekip sahibi siler. Davet, üye çıkarma, şarkı silme ve plan yalnızca ekip sahibi. Pro: günde 100. Bir ekibi 'pro' yapmak v1'de elle (DB). Eğitim verisi uyarısı tüm planlarda.
- **Eşzamanlı düzenleme:** Söz/akor alanları yazmayı bırakınca (debounce ~1 sn) kaydedilir; `updated_at` kontrolüyle, biri alanı düzenlerken başka biri değiştirirse üzerine yazılmaz, "Deniz bunu değiştirdi – yenisini gör / benimkini kaydet" uyarısı çıkar.
- **Teori motoru girdisi:** Akorlar serbest metin akor sembolleri (Am7/G, Bbmaj7, F#m), tonal.js ile ayrıştırılır; çözülemeyen sembol işaretlenir, hesaba katılmaz. Şarkı tonu kullanıcı girer; motorun ton tahmini yalnızca öneri, 3'ten az akorda veya düşük güvende "emin değilim" der, iddia etmez. Melodi aralığı ve ritim yoğunluğu v1'de sabit etiketler (aralık: dar/orta/geniş; ritim: seyrek/orta/yoğun), kontrast skoru bunlar + akor farkından.
- **Tam şarkı dinleme:** Bölümler arası kısa boşluk kabul; seçilen kaydı olmayan bölüm atlanır ve oynatıcıda "Bridge: kayıt yok" gösterilir. Bir sonraki kayıt önceden yüklenir.

## 9. Uygulayıcıya bırakılanlar

Klasör yapısı, test araçları, state yönetimi, ses formatı/bitrate, realtime abonelik ayrıntısı, tonal.js dışı küçük kütüphaneler, hangi ücretsiz AI sağlayıcısının ilk seçileceği (adaptör arkasında), e-posta gönderim servisi (Supabase yerleşik başlangıçta yeterli).
