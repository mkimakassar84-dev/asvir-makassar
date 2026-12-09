# MIRA (Makassar Intelligent Response Assistant)

PWA chat AI (Gemini) untuk cabang Makassar — performa cabang, piutang, KPI personel, dan stok produk. 100% gratis (Cloudflare Workers + KV free tier, hosting statis gratis).

> **Status: Backend sudah live** — `https://asvir-makassar.mkimakassar84.workers.dev` (KV, secrets, dan sync sudah dikonfigurasi). `index.html` sudah menunjuk ke URL ini. Yang tersisa: deploy frontend (langkah 2 di bawah).

## Struktur File
- `worker.js` — Backend Cloudflare Worker (`/chat`, `/sync`, `/status`)
- `wrangler.toml` — Konfigurasi Worker
- `index.html` — Frontend chat UI (Tailwind CDN + vanilla JS, streaming SSE)
- `manifest.json`, `sw.js`, `assets/mira-avatar.jpg` — PWA

## 1. Deploy Backend (Cloudflare Worker) — Gratis

```bash
npm install -g wrangler
wrangler login
```

Buat KV namespace, lalu tempel `id` yang muncul ke `wrangler.toml` (ganti `REPLACE_WITH_KV_NAMESPACE_ID`):
```bash
wrangler kv namespace create SHEET_CACHE
```

Set 2 secret (jangan pernah ditulis langsung di kode):
```bash
wrangler secret put GEMINI_API_KEY
wrangler secret put SYNC_TOKEN
```
- `GEMINI_API_KEY`: ambil gratis di https://aistudio.google.com/apikey
- `SYNC_TOKEN`: bikin sendiri, string acak apa saja (mis. `hasil dari` `openssl rand -hex 16`), dipakai untuk mengunci endpoint `/sync` agar tidak bisa dipicu orang lain.

Deploy:
```bash
wrangler deploy
```
Catat URL yang muncul, contoh: `https://asvir-makassar.NAMA-ANDA.workers.dev`

Jalankan sync pertama kali (isi KV dengan data sheet):
```
https://asvir-makassar.NAMA-ANDA.workers.dev/sync?token=ISI_SYNC_TOKEN_ANDA
```
Buka URL itu di browser — kalau berhasil akan muncul JSON ringkasan data yang tersimpan.

**Jadwalkan sync otomatis (opsional tapi disarankan):** tambahkan Cron Trigger di dashboard Cloudflare (Workers → asvir-makassar → Triggers → Cron Triggers) yang memanggil worker secara berkala, atau pakai layanan ping gratis (mis. cron-job.org) untuk hit URL `/sync?token=...` tiap beberapa jam.

## 2. Deploy Frontend (GitHub Pages — Gratis)

1. Buka [index.html](index.html), ganti baris:
   ```js
   const API_BASE = 'https://asvir-makassar.<SUBDOMAIN-ANDA>.workers.dev';
   ```
   dengan URL Worker asli dari langkah 1.
2. Push folder ini ke repo GitHub baru (atau upload lewat GitHub web "Add file → Upload files").
3. Repo → Settings → Pages → Source: `Deploy from branch`, branch `main`, folder `/root` → Save.
4. Tunggu ~1 menit, situs akan live di `https://USERNAME.github.io/NAMA-REPO/`.

**Alternatif Vercel:** import repo di vercel.com, tanpa build command (proyek ini statis), deploy otomatis.

## 3. Hubungkan CORS

Setelah frontend online, set `ALLOWED_ORIGIN` di `wrangler.toml` ke domain frontend Anda (mis. `https://username.github.io`), lalu `wrangler deploy` ulang. Selama masih tahap testing, `"*"` (default) aman dipakai.

## Catatan Model Gemini

Default dipakai `gemini-3.5-flash-lite` (terbukti stabil di free tier, 250K token/menit). Jika ingin ganti model, edit `GEMINI_MODEL` di `wrangler.toml`.

## Sumber Data

- Performa cabang, piutang, stok: Google Sheet publik "Sistem Integrasi Makassar 2026" (dibaca via CSV export, tanpa API key).
- KPI Personel: Apps Script Web App yang sudah ada dan terbukti jalan (dipakai bersama dengan aplikasi "Daeng Falcom").

Jika struktur kolom sheet berubah di kemudian hari, sesuaikan bagian `handleSync()` di `worker.js`.


## Saklar tahun data (2026 / 2027)

Variabel `TAHUN_AKTIF` di `wrangler.toml` menentukan workbook yang dibaca MIRA:

- `"auto"` (**bawaan**) = mengikuti kalender WITA (UTC+8). Selama 2026 MIRA membaca workbook 2026; tepat 1 Januari 2027 pukul 00.00 WITA
  MIRA pindah sendiri ke workbook 2027 pada sinkronisasi cron berikutnya (maks. 10 menit) — tanpa deploy ulang. Setelah 2027 tetap memakai
  susunan 2027 sampai ada `LAYOUT` baru.
- `"2026"` / `"2027"` = mengunci tahunnya, apa pun kalendernya.
- Workbook 2026 (ID `1_uou6JDGV-Tm80oALMrduuj9ZIVWM1r9ppuQsYq7_qo`) selalu dibaca; workbook 2027 ID `1J3YJaE0L9s1HWFr-djaIGAHM8Rgbqjs2SEqdBNS9IGI`.
  Kolom "tahun lalu" Sales SUM 2027 dibaca dari sheet 2027 itu sendiri.

Perbedaan susunan kolom antar tahun dikumpulkan di objek `LAYOUT` (Rev SUM, AR, blok YoY Sales SUM). Grand Data dan sheet bulanan
dibaca menurut nama kolom, jadi tidak terpengaruh kolom Kode Pelanggan yang disisipkan.

**Status 9 Des 2026:** baris "CONTOH" di sheet 2027 sudah dihapus (periksa lagi bila ada yang menambah contoh baru: Jan-Des, Grand Data, Rev SUM, AR, PO Gudang). Kalau ada baris contoh,
MIRA akan menjawab dari angka contoh itu begitu pindah tahun.

Mengunci manual: ubah `TAHUN_AKTIF` di `wrangler.toml` -> `npx wrangler deploy` -> panggil `/sync?token=...` (atau tunggu cron 10 menit).
Nama field internal kini netral tahun: `...Ini` = tahun aktif, `...Lalu` = tahun sebelumnya.
