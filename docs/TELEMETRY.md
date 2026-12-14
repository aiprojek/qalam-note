# Dokumentasi Sistem Telemetri, Laporan Bug & Error Recorder — Qalam Note

Dokumen ini menjelaskan **alasan & tujuan**, **alur kerja di Web, PWA, dan Native (APK/Desktop)**, **perekaman error otomatis dengan persetujuan pengguna**, **arsitektur keamanan 2 lapis**, **peta kecocokan variabel**, serta **panduan pengaturan langkah demi langkah** untuk sistem telemetri anonim dan penampung masukan/laporan error (*Bug*, *Saran Fitur*, *Pesan*, dan *Laporan Error Otomatis*) pada aplikasi **Qalam Note**.

> **Catatan:** Panduan ini ditujukan bagi **pemilik/pengelola hosting & rilis aplikasi**. Pengguna akhir tidak perlu mengatur apa pun. Seluruh nilai rahasia (*secret* & URL webhook) disimpan di panel Cloudflare / Google Apps Script, **tidak pernah** dimasukkan ke dalam kode sumber (`src/`) maupun repositori GitHub.

---

## 1. Alasan & Tujuan Adanya Telemetri

Karena **Qalam Note** berjalan secara *100% local-first* (seluruh buku catatan, catatan, tag, lampiran, dan kunci E2EE disimpan lokal di IndexedDB peramban tanpa akun atau server pusat wajib), pengembang tidak memiliki visibilitas dasar mengenai pemakaian aktif maupun kendala teknis di lapangan. Sistem ini dibuat dengan 4 tujuan utama:

1. **Mengukur Pemakaian Aktif Secara Valid (`Masa Aktif` & `Frekuensi Buka`)**
   Mengetahui jumlah perangkat aktif dan intensitas pemakaian melalui **metode ping 1× setiap kali aplikasi dibuka** (`action: "ping"`). Di Google Sheets, setiap pembukaan aplikasi menambah `total_pings` (`+1`), sementara `active_days` tetap menghitung hari unik (`+1` hanya saat tanggal lokal berbeda), tanpa melacak isi catatan atau aktivitas penulisan pengguna.
2. **Mengetahui Ragam Perangkat & Platform Pengguna (`device_type`)**
   Fungsi deteksi di `src/services/telemetryService.ts` otomatis mengidentifikasi model/OS dan runtime aplikasi sehingga Anda dapat membedakan pengguna:
   - **Web Browser** (`... · Browser`)
   - **PWA Terpasang** (`... · PWA`)
   - **Android APK** (`... · Android App (APK)` via Capacitor)
   - **iOS App** (`... · iOS App` via Capacitor)
   - **Desktop Electron** (`... · Desktop (Electron)`)
   - **Desktop Tauri** (`... · Desktop (Tauri)`)
3. **Saluran Pesan, Saran Fitur & Laporan Bug Langsung di Aplikasi**
   Memudahkan pengguna mengirim pesan, saran fitur, atau laporan bug langsung melalui modal **Kirim Pesan & Laporan Bug** (`src/components/Modals/FeedbackModal.tsx`), yang dapat diakses dari:
   - **Setelan → Tentang → Kirim Pesan** (`src/components/Modals/SettingsModal.tsx`)
   - **Menu Bantuan (`Help`)** pada `TopMenuBar`
   - **Ikon Pesan** di header `Sidebar` / `MobileTopBar`
   - **Command Palette (`Ctrl+K`)**
4. **Perekaman Error Mandiri (*Self-Recording*) & Modal Persetujuan Pengguna**
   Saat terjadi error runtime tak terduga atau *crash* render React, sistem perekam lokal (`src/services/errorRecorder.ts` + `src/components/ErrorBoundary.tsx`) menampilkan modal inspeksi (`src/components/Modals/ErrorReportModal.tsx`) berisi detail error dan kronologi aktivitas non-sensitif sebelumnya agar pengguna dapat mengecek dan memilih apakah bersedia mengirim laporan untuk perbaikan aplikasi.

### Prinsip Privasi (*Privacy-by-Design*)
- **Tanpa Isi Catatan, Kata Sandi, & Data Pribadi:** Telemetri dan perekam error **tidak pernah** mengambil judul catatan, isi catatan, tag, lampiran, kata sandi brankas E2EE, token sync, kode pairing, maupun koordinat/lokasi pengguna.
- **ID Perangkat Acak:** Identitas perangkat menggunakan UUID acak (`qalam_device_id` via `crypto.randomUUID()`) yang dibuat lokal di peramban, bukan IMEI, nomor seri perangkat, atau akun pengguna.
- **Sanitasi Otomatis pada Laporan Error:** `sanitizeDiagnosticText()` di `src/services/errorRecorder.ts` otomatis menyaring URL dengan parameter sensitif (`?k=`, `#w=`, `token=`, `password=`), `Bearer`/`Basic` auth header, kode pairing `QLMSYNC*`, alamat email, dan `data:*;base64` URL.
- **100% Opsional & Resilien:** Jika perangkat sedang offline, diblokir ekstensi peramban, atau endpoint belum dikonfigurasi, seluruh fitur catatan Qalam Note tetap berjalan normal tanpa gangguan.

---

## 2. Alur Kerja Telemetri, Feedback, & Perekam Error

### A. Ping Aktif Setiap Aplikasi Dibuka (`action: "ping"`)
- Dikelola di `src/App.tsx` menggunakan `sendAppOpenPing()` dari `src/services/telemetryService.ts`.
- Dipicu pada 4 momen saat sesi aplikasi dibuka:
  1. Saat aplikasi pertama dimuat (jeda 2,5 detik agar tidak membebani rendering awal),
  2. Saat koneksi internet perangkat kembali aktif (`online`) apabila ping sesi ini belum berhasil terkirim,
  3. Saat pengguna kembali ke tab browser / PWA (`visibilitychange` -> `visible`) apabila ping sesi ini belum terkirim atau sesi melewati pergantian tanggal lokal,
  4. Saat aplikasi native Android/iOS kembali aktif dari latar belakang (`Capacitor.Plugins.App.addListener('appStateChange')`), serta otomatis setelah pengguna berhasil mengirim feedback.
- Status pengiriman disimpan **di memori sesi aplikasi** (`hasPingedThisSession`), bukan dikunci di `localStorage`. Setiap kali aplikasi ditutup lalu dibuka kembali, aplikasi mengirim 1 ping baru jika mendapat JSON valid `{ status: "success" }`. Perpindahan tab cepat di hari yang sama tidak mengirim ping ganda.

### B. Laporan Pesan & Bug Manual (`action: "feedback"`)
- Dikirim lewat `submitFeedback()` dari `src/components/Modals/FeedbackModal.tsx`.
- Pilihan kategori: `Bug`, `Saran Fitur`, dan `Pesan`.
- Menampilkan metadata versi aplikasi (`YYYYMMDD` dari `APP_BUILD_DATE`) serta `device_type`.
- Validasi respons JSON `{ status: "success" }`:
  - **Jika berhasil:** Menampilkan pesan sukses, toast konfirmasi, dan membersihkan form (**tidak** membuka aplikasi email).
  - **Jika gagal** (misal `offline`, `telemetry_endpoint_not_configured`, `http_403`, atau `invalid_non_json_response`): Menampilkan banner error beserta kode error dan tombol alternatif **Buka Aplikasi Email** (`mailto:`).

### C. Perekaman Error Mandiri (*Self-Recording*) & Modal Persetujuan
- Diaktifkan di `src/main.tsx` sebelum React di-mount lewat `installGlobalErrorRecorder()`, serta dilengkapi `ErrorBoundary` (`src/components/ErrorBoundary.tsx`) yang membungkus `<App />`.
- **Apa yang direkam (*in-memory ring buffer*, maks. 25 kejadian):**
  - Interaksi tombol/menu UI non-sensitif (secara ketat melewati teks di dalam area editor, daftar catatan, dan pohon folder/tag),
  - Siklus jaringan & visibilitas (`online`, `offline`, `visibilitychange`),
  - Ringkasan `fetch` non-telemetri hanya berupa `METHOD /pathname -> status (durasi)` tanpa query string ataupun body,
  - Ringkasan `console.error` yang sudah disanitasi,
  - Error global (`window.error`, `unhandledrejection`) dan *crash* komponen UI (`react_boundary`), dengan mengabaikan peringatan non-fatal seperti `ResizeObserver loop`.
- **Saat error terjadi:**
  1. Muncul `ErrorReportModal` menampilkan jenis & pesan error, stack trace (opsional dibuka), dan daftar kronologi kejadian sebelumnya (*breadcrumbs*).
  2. Pengguna dapat memilih centang apakah ingin menyertakan stack trace dan kronologi kejadian sebelumnya, menambahkan keterangan opsional, dan melihat jaminan privasi.
  3. Pengiriman **bersifat *opt-in* eksplisit**: pengguna wajib mencentang persetujuan *"Saya telah memeriksa data di atas dan bersedia mengirim laporan error ini..."* sebelum tombol **Kirim Data Error** dapat dijalankan (via `submitFeedback()` kategori `Bug`), atau dapat memilih **Jangan Kirim & Tutup** / **Salin Detail** / **Muat Ulang Aplikasi**.

---

## 3. Penentuan Endpoint & Pengecualian PWA

Fungsi `getTelemetryEndpoint()` di `src/services/telemetryService.ts` menentukan tujuan request secara berurutan:
1. `localStorage.getItem('qalam_cf_endpoint')` *(jika diisi manual untuk debugging/override lokal)*.
2. `import.meta.env.VITE_TELEMETRY_ENDPOINT` atau `import.meta.env.VITE_TELEMETRY_WORKER_URL` *(disuntikkan saat `npm run build`)*.
3. Fallback otomatis:
   - **Web / PWA yang di-host di Cloudflare Pages:** memakai jalur relatif `'/api/register'` (same-origin).
   - **Native (Capacitor APK, Electron, Tauri):** mengembalikan `null` jika `VITE_TELEMETRY_ENDPOINT` kosong.

> **Catatan khusus PWA (`vite.config.ts`):**
> Konfigurasi Workbox di `vite.config.ts` telah diberi `navigateFallbackDenylist: [/^\/api\//]`. Saat PWA terpasang dengan cache offline, membuka `https://domain-anda.com/api/register?deep=1` di browser tidak akan dicegat menjadi `index.html`, melainkan diteruskan langsung ke Cloudflare Pages Function.

---

## 4. Arsitektur Keamanan Berlapis

### Mode A — Arsitektur 2 Lapis (Disarankan untuk Web, PWA, & Native APK/Desktop)

```text
[Web / PWA di Domain Anda] ── POST /api/register ──────────────────────┐
                                                                       ▼
[Native APK / Electron / Tauri] ── POST https://domain-anda.com/api/register
                                       (CORS preflight OPTIONS mengizinkan origin native)
                                       │
                                       ▼
[Cloudflare Pages Function: functions/api/register.js]
       │  - Validasi Origin (same-origin, origin native, localhost dev, TELEMETRY_ALLOWED_ORIGIN)
       │  - Validasi JSON, action ('ping' | 'feedback'), & batas payload (maks. 16 KB)
       │  - Membaca TELEMETRY_WORKER_URL (encrypted server env)
       │  - Menyuntikkan header rahasia X-Worker-Secret (TELEMETRY_WORKER_SECRET)
       ▼
[Cloudflare Worker: workers/telemetry-worker.js]
       │  - Mencocokkan X-Worker-Secret dengan WORKER_SHARED_SECRET (constant-time)
       │  - Menyembunyikan GAS_WEBHOOK_URL & menyisipkan GAS_SHARED_SECRET
       │  - Memastikan respons GAS berupa JSON valid (menolak HTML login -> 502)
       ▼
[Google Apps Script Web App: workers/gas-telemetry.gs]
       │  - Mencocokkan secret dengan GAS_SHARED_SECRET (Script Properties)
       │  - LockService + sanitasi formula spreadsheet (=, +, -, @)
       ▼
[Google Sheets]
   ├── Tab "Users"     -> Akumulasi masa aktif perangkat (ping harian)
   └── Tab "Feedback"  -> Laporan Bug, Error Otomatis, Saran Fitur, & Pesan + Kontak
```

### Mode B — Hosting Statis / Direct Worker (Opsional tanpa Cloudflare Pages Function)

```text
[Static Web / Native APK / Desktop (VITE_TELEMETRY_WORKER_URL)]
       │  POST https://worker-anda.workers.dev
       ▼
[Cloudflare Worker: workers/telemetry-worker.js]
       │  (REQUIRE_WORKER_SECRET = "false", validasi ALLOWED_ORIGINS + origin native)
       ▼
[GAS Web App (GAS_SHARED_SECRET)] ──▶ [Google Sheets]
```

---

## 5. Peta Variabel & Pasangannya Antar Layanan

| Tempat Pengaturan | Nama Variabel | Tipe | Isi / Nilai | Pasangannya / Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| **GAS** (*Script Properties*) | `GAS_SHARED_SECRET` | Text | String acak rahasia #1 *(buat sendiri)* | Harus sama persis dengan `GAS_SHARED_SECRET` di **Worker** |
| **Cloudflare Worker** | `GAS_WEBHOOK_URL` | **Secret** | URL `/exec` dari Web App GAS | Alamat Web App GAS Anda |
| **Cloudflare Worker** | `GAS_SHARED_SECRET` | **Secret** | String acak rahasia #1 | Sama persis dengan di **GAS** |
| **Cloudflare Worker** | `WORKER_SHARED_SECRET` | **Secret** | String acak rahasia #2 *(berbeda dari #1)* | Sama persis dengan `TELEMETRY_WORKER_SECRET` di **Pages** |
| **Cloudflare Worker** | `REQUIRE_WORKER_SECRET` | **Text** | `true` *(Mode A)* atau `false` *(Mode B)* | Wajib `true` jika lewat Pages Function |
| **Cloudflare Worker** | `ALLOWED_ORIGINS` | **Text** | Domain aplikasi, mis. `https://qalam-note.aiprojek01.my.id` | Dipakai pada Mode B untuk validasi origin web |
| **Cloudflare Pages** *(Production)* | `TELEMETRY_WORKER_URL` | **Encrypt** | URL Worker (`https://...workers.dev`) | URL Cloudflare Worker Anda |
| **Cloudflare Pages** *(Production)* | `TELEMETRY_WORKER_SECRET` | **Encrypt** | String acak rahasia #2 | Sama persis dengan `WORKER_SHARED_SECRET` di **Worker** |
| **Cloudflare Pages** *(Opsional)* | `TELEMETRY_ALLOWED_ORIGIN` | **Text** | Domain tambahan (pisahkan koma) | Origin native (`https://localhost`, dll.) sudah diizinkan otomatis |
| **Build Native / `.env`** | `VITE_TELEMETRY_ENDPOINT` | Text / Env | `https://domain-anda.com/api/register` | Wajib untuk build Native APK/Desktop pada Mode A |
| **Build Statis / `.env`** *(Opsional)* | `VITE_TELEMETRY_WORKER_URL` | Text / Env | `https://...workers.dev` | Hanya untuk Mode B tanpa Pages Function |

> **Cara membuat string acak rahasia:**
> - Linux / macOS / Git Bash: `openssl rand -hex 24`
> - Windows PowerShell: `-join ((1..24) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })`
> - Console Browser: `Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('')`

---

## 6. Skema Kolom Google Sheets

### Tab `Users` (`action: "ping"`)
| Kolom | Header | Keterangan |
| :---: | :--- | :--- |
| **A** | `first_seen` | Timestamp ISO pertama kali perangkat tercatat |
| **B** | `last_ping` | Timestamp ISO ping terakhir |
| **C** | `last_ping_date` | Tanggal lokal terakhir (`YYYY-MM-DD`, diformat teks `@`) |
| **D** | `device_id` | UUID acak perangkat (`qalam_device_id`) |
| **E** | `device_type` | Model/OS & runtime (mis. `Windows · Browser`, `Pixel 8 (Android 14) · PWA`) |
| **F** | `active_days` | Akumulasi jumlah hari unik aplikasi dibuka |
| **G** | `total_pings` | Total pembukaan aplikasi yang berhasil terhubung |
| **H** | `app_version` | Versi rilis aplikasi format `YYYYMMDD` |

### Tab `Feedback` (`action: "feedback"`) — *Otomatis dibuat oleh script*
| Kolom | Header | Keterangan |
| :---: | :--- | :--- |
| **A** | `timestamp` | Timestamp ISO saat laporan dikirim |
| **B** | `device_id` | UUID acak perangkat pengirim |
| **C** | `device_type` | Model/OS & runtime perangkat pengirim |
| **D** | `kategori` | `Bug`, `Saran Fitur`, atau `Pesan` (termasuk laporan dari `ErrorReportModal` di kategori `Bug`) |
| **E** | `pesan` | `[Subjek] Isi pesan / detail error ter-sanitasi` (maks. 1500 karakter di UI, 2000 di Worker) |
| **F** | `kontak` | Kontak balik opsional (Email / WhatsApp / Telegram) |
| **G** | `app_version` | Versi rilis aplikasi format `YYYYMMDD` |
| **H** | `status` | Diisi otomatis `'Baru'` |

---

## 7. Panduan Setting Langkah demi Langkah

### Tahap 1 — Siapkan Google Sheets & Google Apps Script (`workers/gas-telemetry.gs`)
1. Buka Google Sheets, buat **Spreadsheet baru** (misal `Qalam Note Telemetry & Feedback`), lalu ubah nama tab pertama menjadi **`Users`**.
2. Klik **Extensions → Apps Script**, hapus kode bawaan, lalu tempel seluruh isi file `workers/gas-telemetry.gs` dari repositori ini.
3. Simpan proyek Apps Script, buka **Project Settings → Script Properties**, tambahkan **`GAS_SHARED_SECRET`** berisi string acak rahasia #1.
4. Klik **Deploy → New deployment** *(atau **Manage deployments → Edit → Version: New version → Deploy**)*:
   - **Type:** `Web app`
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Selesaikan otorisasi dan salin **Web app URL** berakhiran **`/exec`**.

### Tahap 2 — Deploy Cloudflare Worker Proxy (`workers/telemetry-worker.js`)
- **Via Dashboard Cloudflare:**
  1. Buka **Cloudflare Dashboard → Workers & Pages → Create Worker** (misal `qalam-note-telemetry-proxy`).
  2. Tempel seluruh isi `workers/telemetry-worker.js` ke editor Worker, lalu **Deploy**.
  3. Di **Settings → Variables and Secrets**, tambahkan:
     - `GAS_WEBHOOK_URL` (**Secret**)
     - `GAS_SHARED_SECRET` (**Secret**, sama persis dengan GAS)
     - `WORKER_SHARED_SECRET` (**Secret**, string acak #2)
     - `REQUIRE_WORKER_SECRET` (**Text** = `true`)
     - `ALLOWED_ORIGINS` (**Text** = `https://qalam-note.aiprojek01.my.id`)
- **Via Wrangler CLI:**
  ```bash
  cd workers
  cp wrangler.toml.example wrangler.toml
  npx wrangler deploy
  npx wrangler secret put GAS_WEBHOOK_URL
  npx wrangler secret put GAS_SHARED_SECRET
  npx wrangler secret put WORKER_SHARED_SECRET
  ```

### Tahap 3 — Hubungkan ke Cloudflare Pages (`functions/api/register.js`)
1. Pastikan file `functions/api/register.js` dan `vite.config.ts` sudah ter-deploy ke Cloudflare Pages.
2. Buka **Cloudflare Pages → Project Anda → Settings → Environment variables** (**Production**):
   - **`TELEMETRY_WORKER_URL`** (Encrypt): URL Worker Anda (`https://...workers.dev`).
   - **`TELEMETRY_WORKER_SECRET`** (Encrypt): sama persis dengan `WORKER_SHARED_SECRET` di Worker.
   - *(Opsional)* **`TELEMETRY_ALLOWED_ORIGIN`** (Text): domain tambahan jika di-host di luar domain Pages utama.
3. Jalankan **Retry deployment** pada deployment terbaru agar Pages Function membaca variabel baru.

---

## 8. Verifikasi & Pemecahan Masalah

### Uji Diagnostik Server (`?deep=1`)
Buka URL berikut di peramban:
```text
https://qalam-note.aiprojek01.my.id/api/register?deep=1
```
Respons sehat untuk **Mode A**:
```json
{
  "ok": true,
  "configured": true,
  "via": "worker",
  "hasPagesWorkerSecret": true,
  "workerStatus": 200,
  "workerConfigured": true,
  "workerRequireSecret": true,
  "workerHasSecret": true,
  "workerHasGasSecret": true
}
```

### Debugging Endpoint Lokal di Console Browser
Untuk mengarahkan sementara endpoint ke domain produksi saat pengujian lokal:
```javascript
localStorage.setItem('qalam_cf_endpoint', 'https://qalam-note.aiprojek01.my.id/api/register');
// Hapus setelah selesai:
localStorage.removeItem('qalam_cf_endpoint');
```

### Daftar Error Umum & Solusi
| Gejala / Kode Error | Penyebab | Solusi |
| :--- | :--- | :--- |
| `?deep=1` menampilkan halaman HTML aplikasi | Cache Service Worker PWA lama masih mencegat `/api/*` | Pastikan build terbaru dengan `navigateFallbackDenylist: [/^\/api\//]` aktif atau uji di Incognito. |
| `?deep=1` menampilkan `"configured": false` | `TELEMETRY_WORKER_URL` belum diisi di Cloudflare Pages Production | Isi `TELEMETRY_WORKER_URL` di Pages Production lalu **Retry deployment**. |
| `telemetry_endpoint_not_configured` pada APK/Desktop | Build native dibuat tanpa `VITE_TELEMETRY_ENDPOINT` | Set `VITE_TELEMETRY_ENDPOINT=https://domain-anda.com/api/register` sebelum build native. |
| `invalid_non_json_response` | Request mengarah ke halaman HTML (`index.html`), bukan endpoint `/api/register` | Pastikan `functions/api/register.js` ter-deploy dan URL endpoint berakhir `/api/register`. |
| `403 unauthorized_worker_caller` | `WORKER_SHARED_SECRET` (Worker) tidak cocok dengan `TELEMETRY_WORKER_SECRET` (Pages) | Samakan kedua secret tersebut lalu **Retry deployment** di Pages. |
| `502 unauthorized` | `GAS_SHARED_SECRET` di Worker tidak cocok dengan Script Properties GAS | Samakan nilai `GAS_SHARED_SECRET` di Worker dan GAS tanpa spasi berlebih. |
| `502 gas_auth_required_or_html_response` | URL GAS masih `/dev`, akses belum *Anyone*, atau versi baru belum di-deploy | Pakai URL `/exec`, set *Execute as: Me* & *Who has access: Anyone*, lalu deploy versi baru. |
| `403 origin_not_allowed` | Origin web tambahan belum terdaftar | Tambahkan origin lengkap di `TELEMETRY_ALLOWED_ORIGIN` / `ALLOWED_ORIGINS`. |
