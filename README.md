# Aiasist Stüdyo

**İşletmeler ve içerik üreticileri (influencer’lar) için tüm sosyal medya hesaplarını tek merkezden yönetme, yapay zeka ile içerik üretme, dahili açık tasarım stüdyosunda görsel hazırlama ve çoklu kanala eşzamanlı paylaşım web platformu.**

*Omnichannel AI Social Media Content Studio & Publishing Hub for businesses and creators — manage all accounts in one place, generate platform-tailored copy with RAG grounding, design visuals in the built-in HTML5 Canvas studio, and publish across channels simultaneously.*

---

## Türkçe Dokümantasyon

### Öne Çıkan Özellikler

1. **Çok Kanallı Sosyal Medya Yönetimi (8 Platform)**
   - **Instagram, TikTok, YouTube, X (Twitter), LinkedIn, Facebook, Threads ve Pinterest** hesaplarını tek panelden ekleme, duraklatma/etkinleştirme, bağlantı testi ve kaldırma.
   - **Şeffaf Bağlantı Mimarisi:** Resmî OAuth uygulamaları geliştirici onayı gerektirdiğinden geliştirme/test için **Sandbox Modu** varsayılandır. Gerçek otomasyon için n8n, Make, Zapier veya özel uç noktalarınıza **Webhook Modu** ile JSON payload ve şifrelenmiş Bearer token gönderebilirsiniz.

2. **İçerik Üret & Çoklu Paylaş Editörü**
   - Tek bir ana metin veya yapay zeka konu fikrinden tüm seçili platformlara özel uyarlanmış varyantlar üretme (**Platforma Göre AI Uyarla**).
   - **Canlı Platform Hazırlık Kontrolü:** Karakter sınırı (örn. X: 280), hashtag limiti, medya gereksinimi, en-boy oranı uyumu ve başlık kontrolü.
   - **Kısmi Hata İzolasyonu & Yeniden Deneme:** Bir kanal (ör. duraklatılmış hesap veya webhook hatası) başarısız olduğunda diğer kanallar yayınlanır; gönderi `Kısmi Başarı` olarak işaretlenir ve yalnızca hatalı hedef tek tıkla yeniden denenebilir.
   - **Zamanlanmış Yayın & Arka Plan Zamanlayıcısı:** Gelecek tarih/saate planlanan gönderiler sunucudaki 30 saniyelik zamanlayıcı tarafından otomatik işlenir.

3. **Dahili Açık Tasarım Stüdyosu (HTML5 Canvas)**
   - Harici ücretli tasarım aracı gerektirmeden **1:1 (Instagram)**, **4:5 (IG Feed)**, **9:16 (Reels/TikTok)**, **16:9 (YouTube/X/LinkedIn)** ve **2:3 (Pinterest)** oranlarında görsel tasarlama.
   - 6 editoryal şablon, Marka Kiti renk/handle eşitleme, fotoğraf yükleme + karartma katmanı, Reels/TikTok güvenli alan rehberi, PNG indirme ve **Kaydet & Paylaşıma Ekle** kısayolu.

4. **AI Stratejist & İçerik Asistanı (Streaming SSE)**
   - Çok turlu sohbet ve kalıcı konuşma geçmişi (yeniden adlandırma/silme).
   - **Çoklu Sağlayıcı Desteği:**
     - **Yerel Aiasist Strateji Motoru** (API anahtarı olmadan anında çalışır).
     - **Google Gemini REST API** (`gemini-2.5-flash` vb. — SSE streaming).
     - **OpenAI Uyumlu API** (OpenAI, Groq, OpenRouter, Ollama, LM Studio — ayarlanabilir `baseUrl` + model).
   - **Sesli Giriş & Sesli Yanıt (STT / TTS):** Türkçe (`tr-TR`) Web Speech API dikte ve mesaj sesli okuma desteği.
   - **Taslağa Gönder:** AI yanıtını tek tıkla çoklu paylaşım editörüne taşıma.

5. **Marka Hafızası (RAG) & Medya Kütüphanesi**
   - Marka dili kılavuzu, ürün kataloğu ve SSS içeriklerini metin veya dosya (`.txt`, `.md`, `.csv`, `.json`, `.html`, metin tabanlı `.pdf`) olarak yükleme.
   - Türkçe karakter uyumlu tokenizer + **BM25 + ek ön-ek (prefix) eşleştirme** ile çevrimdışı kaynak geri getirme.
   - AI sohbet ve içerik uyarlamalarında kaynak gösterimi (`Kaynak: ...`), parça (chunk) görüntüleme ve canlı RAG arama testi.

6. **İçerik Takvimi, Görevler/Hatırlatıcılar & Notlar**
   - Aylık editoryal takvimde planlı/yayınlanmış/taslak gönderiler.
   - Öncelik, bitiş tarihi, gecikmiş rozeti ve platform bağlantılı görev/hatırlatıcı takibi.
   - Etiketli, sabitlenebilir ve **Taslağa Gönder** destekli içerik notları.

7. **Güvenlik ve Çoklu Oturum Yönetimi**
   - `scrypt` + rastgele tuz (salt) ile parola özetleme ve `timingSafeEqual` doğrulama.
   - Sunucu tarafında SQLite `sessions` tablosunda SHA-256 özetli HTTP-only oturum çerezleri.
   - Aktif cihaz/tarayıcı oturumlarını listeleme, tekil oturum kapatma ve **Diğer Tüm Oturumları Kapat**.
   - AI API anahtarları ve sosyal medya token’ları **AES-256-GCM** ile şifrelenerek saklanır; istemciye yalnızca maskelenmiş önizleme döner.
   - Her veritabanı sorgusunda `user_id` bazlı tam kiracı (tenant) izolasyonu.

---

### Hızlı Kurulum ve Çalıştırma

```bash
# 1. Bağımlılıkları kurun
npm install

# 2. (İsteğe bağlı) .env oluşturun
cp .env.example .env

# 3. Geliştirme modu (Sunucu :3001 + Vite :5173)
npm run dev

# 4. Üretim derlemesi ve başlatma
npm run build
npm start
```

> Uygulama `http://localhost:3001` adresinde açılır. Giriş ekranındaki **Demo Stüdyoyu Aç (Kava Roastery)** düğmesiyle örnek hesaplar, RAG marka belgeleri, planlı gönderiler ve görevlerle dolu alanı tek tıkla inceleyebilirsiniz.

### Test ve Doğrulama Komutları

```bash
npm run typecheck   # Sunucu ve istemci TypeScript kontrolü
npm run build       # Vite istemci + tsc sunucu üretim derlemesi
npm test            # Vitest birim ve API entegrasyon testleri (16 test)
```

---

## English Documentation

### Overview

**Aiasist Studio** is a full-stack TypeScript web application built for businesses and creators to manage multiple social media accounts from a single hub, generate brand-grounded content with AI, design platform-ready visuals in a built-in HTML5 Canvas studio, and publish across channels simultaneously.

### Key Capabilities

- **8 Social Platforms:** Instagram, TikTok, YouTube, X (Twitter), LinkedIn, Facebook, Threads, and Pinterest with per-platform character/hashtag/media validation rules.
- **Honest Publishing Modes:** Default **Sandbox Mode** (with deterministic simulated analytics clearly labeled) plus optional **Webhook Mode** to dispatch signed JSON payloads to n8n, Make, Zapier, or custom relays.
- **Partial-Failure Isolation:** If one target account fails (e.g., paused account, char limit overflow, webhook 500), remaining accounts still publish and failed targets can be retried individually.
- **Built-in Open Design Studio:** HTML5 Canvas designer with 5 aspect ratio presets (`1:1`, `4:5`, `9:16`, `16:9`, `2:3`), 6 editorial templates, brand kit sync, photo overlays with scrim slider, Reels/TikTok safe-zone guides, PNG download, and direct attachment to the Composer.
- **Streaming Multi-Provider AI Chat:** Built-in zero-key Turkish local strategy engine + **Google Gemini REST API** + **OpenAI-compatible endpoints** (OpenAI, Groq, OpenRouter, Ollama) with SSE streaming, XSS-safe Markdown rendering, Turkish STT/TTS (Web Speech API), and send-to-composer actions.
- **Offline Turkish RAG Knowledge Base:** Document ingestion (`.txt`, `.md`, `.csv`, `.json`, `.html`, text `.pdf`), overlapping chunk indexing, Turkish-aware BM25 + prefix retrieval, source citation chips, and live search tester.
- **Editorial Calendar, Tasks & Notes:** Monthly content calendar, background scheduled-post worker (30s interval), reminders with overdue indicators, and pinnable notes convertible to post drafts.
- **Auth & Multi-Session Security:** Salted `scrypt` passwords, SQLite-backed SHA-256 session tokens via `HttpOnly` cookies, active session list/revocation, AES-256-GCM encrypted API keys at rest (masked previews only), and strict per-user tenant isolation.

### Architecture

```text
├── server/
│   ├── index.ts          # HTTP server entry + scheduled post worker
│   ├── app.ts            # Express app factory & security headers
│   ├── db.ts             # node:sqlite schema, WAL mode, audit logs
│   ├── security.ts       # scrypt, session tokens, AES-256-GCM crypto
│   ├── platforms.ts      # Single source of truth for 8 platform specs & rules
│   ├── rag.ts            # Turkish tokenizer, chunker, file extractor, BM25
│   ├── ai.ts             # Local engine + Gemini SSE + OpenAI-compat SSE
│   ├── publishers.ts     # Sandbox & webhook publisher adapter + isolation
│   ├── seed.ts           # "Kava Roastery" Turkish demo workspace seeder
│   └── routes/           # auth, accounts, posts, media, knowledge, chat, workspace
├── client/               # React + Vite + TypeScript + modular Vanilla CSS
│   └── src/
│       ├── styles/       # tokens.css, base.css, components.css, studio.css
│       ├── components/   # AuthScreen, Sidebar, PostPreview, SafeMarkdown, Icons
│       └── pages/        # Overview, Composer, DesignStudio, Chat, Accounts, Knowledge, CalendarTasks, Settings
└── tests/                # Vitest unit & Supertest API integration suites
```

### Scripts & Requirements

- **Node.js 22+** (uses native `node:sqlite` — zero native C++ build dependencies).
- `npm run dev` — Concurrent server & Vite dev server with `/api` proxy.
- `npm run build` — Production build (`client/dist` + `dist/server`).
- `npm start` — Runs production app on `http://localhost:3001`.
- `npm run typecheck && npm test` — Full static type checking and 16 automated tests.
