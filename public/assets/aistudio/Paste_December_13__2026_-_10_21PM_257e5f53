# Dokumentasi Sistem Telemetri & Feedback — Bashirah

Dokumen ini menjelaskan **alasan & tujuan**, **alur kerja di Web, PWA, dan Native (APK/Desktop)**, **arsitektur keamanan 2 lapis**, **peta kecocokan variabel**, serta **panduan pengaturan langkah demi langkah** untuk sistem telemetri anonim dan penampung masukan pengguna (*Bug*, *Saran Fitur*, dan *Pesan*) pada aplikasi **Bashirah**.

> **Catatan:** Panduan ini ditujukan bagi **pemilik/pengelola hosting & rilis aplikasi**. Pengguna akhir tidak perlu mengatur apa pun. Seluruh nilai rahasia (*secret* & URL webhook) disimpan di panel Cloudflare / Google Apps Script, **tidak pernah** dimasukkan ke dalam kode aplikasi (`App.tsx`, `pages/`, `services/`) maupun repositori GitHub.

---

## 1. Alasan & Tujuan Adanya Telemetri

Karena **Bashirah** berjalan secara *100% offline-first* (seluruh bookmark, catatan tadabbur, jadwal salat lokal, dan progres bacaan disimpan di perangkat pengguna tanpa akun/login server), pengembang tidak memiliki visibilitas dasar mengenai pemakaian aktif maupun kendala di lapangan. Sistem ini dibuat dengan 3 tujuan utama:

1. **Mengukur Pemakaian Aktif Secara Valid (`Masa Aktif` & `Frekuensi Buka`)**
   Mengetahui jumlah perangkat aktif dan intensitas pemakaian melalui **metode ping 1× setiap kali aplikasi dibuka** (`action: "ping"`). Di Google Sheets, setiap pembukaan aplikasi menambah `total_pings` (`+1`), sementara `active_days` tetap menghitung hari unik (`+1` hanya saat tanggal berbeda), tanpa melacak aktivitas klik atau bacaan surah di dalam sesi.
2. **Mengetahui Ragam Perangkat & Platform Pengguna (`device_type`)**
   Fungsi deteksi di `services/telemetryService.ts` otomatis mengidentifikasi model perangkat/OS dan runtime aplikasi sehingga Anda dapat membedakan pengguna:
   - **Web Browser** (`... · Browser`)
   - **PWA Terpasang** (`... · PWA`)
   - **Android APK** (`... · Android App (APK)` via `@capacitor/core`)
   - **iOS App** (`... · iOS App` via `@capacitor/core`)
   - **Desktop Electron** (`... · Desktop (Electron)`)
   - **Desktop Tauri** (`... · Desktop (Tauri)`)
3. **Saluran Laporan Bug & Saran Fitur Langsung di Aplikasi**
   Memudahkan pengguna mengirim laporan bug, saran fitur, atau pesan langsung dari tab **Tentang → Kirim Pesan** (`pages/AboutPage.tsx`)—lengkap dengan kategori dropdown, kontak person opsional, versi aplikasi (`YYYYMMDD`), serta tipe perangkat—tanpa harus membuat akun GitHub atau otomatis membuka aplikasi email.

### Prinsip Privasi (*Privacy-by-Design*)
- **Tanpa Data Pribadi & Lokasi:** Telemetri **tidak** mengumpulkan nama, alamat, koordinat GPS jadwal salat, surah yang dibaca, bookmark, catatan tadabbur, maupun data pribadi lainnya.
- **ID Perangkat Acak:** Identitas perangkat menggunakan UUID acak (`bashirah_device_id` via `crypto.randomUUID()`) yang dibuat lokal di perangkat, bukan IMEI, nomor seri perangkat keras, atau akun Google.
- **100% Opsional & Resilien:** Jika perangkat sedang offline, diblokir ekstensi, atau endpoint belum dikonfigurasi, seluruh fitur Al-Qur'an dan ibadah Bashirah tetap berjalan normal tanpa gangguan.

---

## 2. Alur Kerja Telemetri & Feedback (Web, PWA, & Native)

### A. Kapan Aplikasi Mengirim Data?
1. **Ping Aktif Setiap Aplikasi Dibuka (`action: "ping"`):**
   - Dikelola di `App.tsx` menggunakan `sendAppOpenPing()` dari `services/telemetryService.ts`.
   - Dipicu pada 4 momen saat sesi aplikasi dibuka:
     1. Saat aplikasi pertama dibuka (jeda 2,5 detik agar tidak membebani rendering awal),
     2. Saat koneksi internet perangkat kembali aktif (`online`) apabila ping sesi ini belum berhasil terkirim,
     3. Saat pengguna kembali ke tab browser / PWA (`visibilitychange`) apabila ping sesi ini belum terkirim atau aplikasi tetap terbuka melewati pergantian hari,
     4. Saat aplikasi Android/iOS native kembali aktif dari latar belakang (`Capacitor App.addListener('appStateChange')`) apabila ping sesi ini belum terkirim atau melewati pergantian hari, serta otomatis setelah berhasil mengirim feedback.
   - Status pengiriman disimpan **di memori sesi aplikasi** (`hasPingedThisSession`), bukan dikunci oleh `localStorage`. Artinya, setiap kali aplikasi ditutup lalu dibuka kembali, aplikasi mengirim 1 ping baru ke server sebagai bukti valid user aktif, namun perpindahan tab cepat di dalam sesi yang sama tidak mengirim ping ganda.
   - Status sesi baru ditandai terkirim **hanya jika server mengembalikan JSON valid `{ status: "success" }`**. Jika saat dibuka perangkat sedang offline, ping otomatis dikirim begitu koneksi kembali online.
2. **Laporan Bug / Saran Fitur / Pesan (`action: "feedback"`):**
   - Dikirim lewat `submitFeedback()` saat pengguna menekan tombol **Kirim Saran & Laporan Bug** di halaman **Tentang**.
   - Aplikasi memvalidasi respons JSON `{ status: "success" }` dari server:
     - **Jika berhasil:** Menampilkan notifikasi sukses dan membersihkan form (**tidak** membuka email client secara otomatis).
     - **Jika gagal** (misal offline atau endpoint belum terpasang di build native): Menampilkan kotak error merah di bawah form beserta kode alasan error (`offline`, `telemetry_endpoint_not_configured`, `http_403`, dll.) dan tombol alternatif opsional **Buka Aplikasi Email** (`mailto:`).

### B. Bagaimana Penentuan Endpoint di Setiap Platform?
Fungsi `getTelemetryEndpoint()` di `services/telemetryService.ts` menentukan tujuan request secara berurutan:
1. `localStorage.getItem('bashirah_cf_endpoint')` *(jika diisi manual untuk debugging/override lokal)*.
2. `import.meta.env.VITE_TELEMETRY_ENDPOINT` atau `import.meta.env.VITE_TELEMETRY_WORKER_URL` *(disuntikkan saat `npm run build`)*.
3. Fallback otomatis:
   - **Web / PWA yang di-host di Cloudflare Pages:** memakai jalur relatif `'/api/register'` (same-origin).
   - **Native (Capacitor APK, Electron, Tauri):** mengembalikan `null` jika `VITE_TELEMETRY_ENDPOINT` kosong, karena `'/api/register'` pada `https://localhost` atau `file://` tidak mengarah ke server Cloudflare Anda.

> **Catatan khusus PWA (`sw.ts`):**
> `NavigationRoute` di `sw.ts` telah diberi pengecualian `denylist: [/^\/api\//]`. Artinya, saat PWA sudah terpasang dan aktif melakukan caching offline, mengakses `https://domain-anda.com/api/register?deep=1` di browser tidak akan dicegat menjadi `index.html`, melainkan tetap diteruskan ke Cloudflare Pages Function.

### C. Arsitektur Keamanan Berlapis

#### Mode A — Arsitektur 2 Lapis (Disarankan untuk Web, PWA, & Native APK/Desktop)

```text
[Web / PWA di Domain Anda] ── POST /api/register ──────────────────────┐
                                                                       ▼
[Native APK / Electron / Tauri] ── POST https://domain-anda.com/api/register
                                       (CORS preflight OPTIONS mengizinkan origin native)
                                       │
                                       ▼
[Cloudflare Pages Function: functions/api/register.js]
       │  - Validasi Origin (same-origin, origin native, atau TELEMETRY_ALLOWED_ORIGIN)
       │  - Validasi JSON, action ('ping' | 'feedback'), & batas payload (maks. 16 KB)
       │  - Membaca TELEMETRY_WORKER_URL (encrypted server env)
       │  - Menyuntikkan header rahasia X-Worker-Secret (TELEMETRY_WORKER_SECRET)
       ▼
[Cloudflare Worker: workers/telemetry-worker.js]
       │  - Mencocokkan X-Worker-Secret dengan WORKER_SHARED_SECRET
       │  - Menyembunyikan GAS_WEBHOOK_URL & menyisipkan GAS_SHARED_SECRET
       │  - Memastikan respons GAS berupa JSON valid (menolak halaman login HTML -> 502)
       ▼
[Google Apps Script Web App: doPost(e)]
       │  - Mencocokkan secret dengan GAS_SHARED_SECRET (Script Properties)
       │  - LockService + sanitasi formula spreadsheet (=, +, -, @)
       ▼
[Google Sheets]
   ├── Tab "Users"     -> Akumulasi masa aktif perangkat (ping harian)
   └── Tab "Feedback"  -> Laporan Bug, Saran Fitur, serta Pesan + Kontak pengguna
```

**Mengapa Mode A aman sekaligus berfungsi di Native (APK/Desktop)?**
- Di **Web/PWA**, browser hanya memanggil `/api/register` pada domain Anda sendiri—URL Worker maupun URL GAS tidak terlihat sama sekali.
- Di **Native (APK/Desktop)**, binary APK/Electron hanya menyimpan alamat publik `https://domain-anda.com/api/register` (lewat `VITE_TELEMETRY_ENDPOINT`). Seluruh secret (`TELEMETRY_WORKER_SECRET`, `GAS_WEBHOOK_URL`, `GAS_SHARED_SECRET`) tetap tersimpan aman di server Cloudflare.
- Dengan `REQUIRE_WORKER_SECRET = "true"`, tidak ada pihak luar yang bisa memanggil Worker secara langsung tanpa melewati Cloudflare Pages Function.

#### Mode B — Hosting Statis / Direct Worker (Opsional tanpa Cloudflare Pages Function)

```text
[Static Web / Native APK / Desktop (VITE_TELEMETRY_WORKER_URL)]
       │  POST https://worker-anda.workers.dev
       ▼
[Cloudflare Worker: workers/telemetry-worker.js]
       │  (REQUIRE_WORKER_SECRET = "false", validasi ALLOWED_ORIGINS + origin native)
       ▼
[GAS Web App (GAS_SHARED_SECRET)] ──▶ [Google Sheets]
```

Cocok jika frontend hanya di-host di GitHub Pages / hosting statis tanpa dukungan Cloudflare Pages Functions. URL GAS asli & `GAS_SHARED_SECRET` tetap aman tersembunyi di dalam Worker.

---

## 3. Peta Variabel & Pasangannya Antar Layanan (Wajib Cocok!)

Kesalahan yang paling sering terjadi saat setup adalah **nama variabel tertukar** atau **nilai pasangan di dua layanan berbeda**. Gunakan tabel ini sebagai acuan utama:

| Tempat Pengaturan | Nama Variabel | Tipe | Isi / Nilai | Pasangannya / Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| **GAS** (*Script Properties*) | `GAS_SHARED_SECRET` | Text | String acak rahasia #1 *(buat sendiri)* | Harus sama persis dengan `GAS_SHARED_SECRET` di **Worker** |
| **Cloudflare Worker** | `GAS_WEBHOOK_URL` | **Secret** | URL `/exec` dari Web App GAS | Alamat Web App GAS Anda |
| **Cloudflare Worker** | `GAS_SHARED_SECRET` | **Secret** | String acak rahasia #1 | Sama persis dengan di **GAS** |
| **Cloudflare Worker** | `WORKER_SHARED_SECRET` | **Secret** | String acak rahasia #2 *(berbeda dari #1)* | Sama persis dengan `TELEMETRY_WORKER_SECRET` di **Pages** |
| **Cloudflare Worker** | `REQUIRE_WORKER_SECRET` | **Text** | `true` *(Mode A)* atau `false` *(Mode B)* | Wajib `true` jika lewat Pages Function |
| **Cloudflare Worker** | `ALLOWED_ORIGINS` | **Text** | Domain aplikasi, mis. `https://domain-anda.com` | Dipakai pada Mode B untuk validasi origin web |
| **Cloudflare Pages** *(Production)* | `TELEMETRY_WORKER_URL` | **Encrypt** | URL Worker (`https://...workers.dev`) | URL Cloudflare Worker Anda |
| **Cloudflare Pages** *(Production)* | `TELEMETRY_WORKER_SECRET` | **Encrypt** | String acak rahasia #2 | Sama persis dengan `WORKER_SHARED_SECRET` di **Worker** |
| **Cloudflare Pages** *(Opsional)* | `TELEMETRY_ALLOWED_ORIGIN` | **Text** | Domain tambahan (pisahkan koma), mis. `https://mirror.domain.com` | Origin native (`https://localhost`, dll.) sudah diizinkan otomatis |
| **Cloudflare Pages** *(Hapus jika ada)* | `GAS_WEBHOOK_URL` | — | **HAPUS jika memakai Worker!** | Agar Pages selalu masuk jalur `"via": "worker"` |
| **GitHub Actions** *(Vars / Secrets)* & **`.env`** | `VITE_TELEMETRY_ENDPOINT` | Text / Env | `https://domain-anda.com/api/register` | **Wajib diisi untuk build Native (APK & Desktop)** pada Mode A |
| **GitHub Actions** *(Opsional Mode B)* | `VITE_TELEMETRY_WORKER_URL` | Text / Env | `https://...workers.dev` | Hanya dipakai jika build statis/native tanpa Pages Function (Mode B) |

> **Cara membuat string acak untuk secret** *(jangan pernah ditaruh di kode aplikasi)*:
> - Terminal Linux/macOS/Git Bash: `openssl rand -hex 24`
> - Windows PowerShell: `-join ((1..24) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })`
> - Console Browser (`F12 → Console`): `Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('')`

---

## 4. Skema Kolom Google Sheets

### Tab `Users` (`action: "ping"`)
| Kolom | Header | Keterangan |
| :---: | :--- | :--- |
| **A** | `first_seen` | Timestamp ISO pertama kali perangkat tercatat |
| **B** | `last_ping` | Timestamp ISO ping terakhir |
| **C** | `last_ping_date` | Tanggal lokal terakhir (`YYYY-MM-DD`, diformat teks `@`) untuk menghitung hari aktif unik |
| **D** | `device_id` | UUID unik perangkat (`bashirah_device_id`) |
| **E** | `device_type` | Model/OS & runtime (mis. `SM-A546E (Android 14) · Android App (APK)`, `Windows · Desktop (Electron)`, `Unknown Device · PWA`) |
| **F** | `active_days` | Akumulasi jumlah hari unik aplikasi dibuka (`+1` hanya saat tanggal berbeda) |
| **G** | `total_pings` | Total berapa kali aplikasi dibuka & terhubung internet (`+1` tiap aplikasi dibuka) |
| **H** | `app_version` | Versi aplikasi format tanggal rilis `YYYYMMDD` (mis. `20261130`) |

### Tab `Feedback` (`action: "feedback"`) — *Otomatis dibuat oleh script*
| Kolom | Header | Keterangan |
| :---: | :--- | :--- |
| **A** | `timestamp` | Timestamp ISO saat laporan dikirim |
| **B** | `device_id` | UUID unik perangkat pengirim |
| **C** | `device_type` | Model/OS & runtime perangkat pengirim |
| **D** | `kategori` | `Bug`, `Saran Fitur`, atau `Pesan` |
| **E** | `pesan` | `[Subjek] Isi pesan` (maks. 1500 karakter di UI, 2000 di Worker) |
| **F** | `kontak` | Kontak balik opsional (Email / WhatsApp / Telegram) |
| **G** | `app_version` | Versi aplikasi format `YYYYMMDD` |
| **H** | `status` | Diisi otomatis `'Baru'` |

---

## 5. Panduan Setting Langkah demi Langkah

### Tahap 1 — Siapkan Google Sheets & Google Apps Script (GAS)
1. Buka [Google Sheets](https://sheets.google.com), buat **Spreadsheet baru** (misal `Bashirah Telemetry & Feedback`), lalu ubah nama tab pertama menjadi **`Users`**.
2. Klik **Extensions (Ekstensi) → Apps Script**, hapus kode bawaan, lalu tempel kode berikut:

```javascript
function ensureHeaders_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
    return;
  }
  var firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var hasHeader =
    String(firstRow[0]).trim() === headers[0] &&
    String(firstRow[1]).trim() === headers[1];
  if (!hasHeader) {
    sheet.insertRowBefore(1);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
}

function safeText_(val) {
  var s = String(val == null ? '' : val);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function formatDateCell_(val) {
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val || '').trim().slice(0, 10);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    var expectedSecret = String(PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET') || '').trim();
    if (expectedSecret && String(data.secret || '').trim() !== expectedSecret) {
      return jsonOut_({ status: 'error', message: 'unauthorized' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var nowIso = new Date().toISOString();
    var todayWib = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
    var action = String(data.action || 'ping').toLowerCase();
    var deviceId = String(data.device_id || '').trim();
    var deviceType = String(data.device_type || 'Perangkat Tidak Dikenal').trim();
    var appVersion = String(data.app_version || '').trim();

    if (action === 'feedback') {
      var fbSheet = ss.getSheetByName('Feedback') || ss.insertSheet('Feedback');
      var fbHeaders = [
        'timestamp',
        'device_id',
        'device_type',
        'kategori',
        'pesan',
        'kontak',
        'app_version',
        'status'
      ];
      ensureHeaders_(fbSheet, fbHeaders);

      var category = String(data.category || 'Pesan').trim();
      var message = String(data.message || '').trim();
      var contact = String(data.contact || '').trim();
      if (!message) {
        return jsonOut_({ status: 'error', message: 'empty_message' });
      }

      fbSheet.appendRow([
        nowIso,
        safeText_(deviceId),
        safeText_(deviceType),
        safeText_(category),
        safeText_(message),
        safeText_(contact),
        safeText_(appVersion),
        'Baru'
      ]);
      return jsonOut_({ status: 'success', action: 'feedback' });
    }

    var userSheet = ss.getSheetByName('Users') || ss.getSheetByName('users') || ss.insertSheet('Users');
    var userHeaders = [
      'first_seen',
      'last_ping',
      'last_ping_date',
      'device_id',
      'device_type',
      'active_days',
      'total_pings',
      'app_version'
    ];
    ensureHeaders_(userSheet, userHeaders);

    var pingDate = /^\d{4}-\d{2}-\d{2}$/.test(String(data.local_date || ''))
      ? String(data.local_date)
      : todayWib;

    var values = userSheet.getDataRange().getValues();
    var rowIndex = -1;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][3] || '').trim() === deviceId && deviceId !== '') {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex > 0) {
      var prevDate = formatDateCell_(values[rowIndex - 1][2]);
      var prevDays = Number(values[rowIndex - 1][5] || 0) || 0;
      var prevPings = Number(values[rowIndex - 1][6] || 0) || 0;
      var nextDays = prevDate !== pingDate ? prevDays + 1 : Math.max(1, prevDays);
      var nextPings = prevPings + 1;

      userSheet.getRange(rowIndex, 2).setValue(nowIso);
      userSheet.getRange(rowIndex, 3).setNumberFormat('@').setValue(pingDate);
      if (deviceType && deviceType !== 'Perangkat Tidak Dikenal') {
        userSheet.getRange(rowIndex, 5).setValue(safeText_(deviceType));
      }
      userSheet.getRange(rowIndex, 6).setValue(nextDays);
      userSheet.getRange(rowIndex, 7).setValue(nextPings);
      if (appVersion) {
        userSheet.getRange(rowIndex, 8).setValue(safeText_(appVersion));
      }

      return jsonOut_({ status: 'success', action: 'ping', active_days: nextDays, total_pings: nextPings });
    }

    userSheet.appendRow([
      nowIso,
      nowIso,
      pingDate,
      safeText_(deviceId),
      safeText_(deviceType),
      1,
      1,
      safeText_(appVersion)
    ]);
    userSheet.getRange(userSheet.getLastRow(), 3).setNumberFormat('@');

    return jsonOut_({ status: 'success', action: 'ping', active_days: 1, total_pings: 1 });
  } catch (err) {
    return jsonOut_({ status: 'error', message: err.toString() });
  } finally {
    lock.releaseLock();
  }
}
```

3. Klik **Save (Simpan)**.
4. Buka **Project Settings (ikon roda gigi)** → **Script Properties** → tambahkan **`GAS_SHARED_SECRET`** berisi string acak rahasia #1.
5. Klik **Deploy → New deployment** *(atau **Manage deployments → Edit → Version: New version → Deploy** saat memperbarui)*:
   - **Type:** `Web app`
   - **Execute as:** `Me (akun Google Anda)`
   - **Who has access:** `Anyone (Siapa saja)` *(wajib agar Worker dapat mengirim POST; keamanan tetap dikunci lewat `GAS_SHARED_SECRET`)*.
6. Klik **Deploy → Authorize access**, lalu salin **Web app URL** berakhiran **`/exec`** *(bukan `/dev`)*.

---

### Tahap 2 — Deploy Cloudflare Worker Proxy (`workers/telemetry-worker.js`)

#### Cara A: Lewat Dashboard Web Cloudflare *(Tanpa Terminal)*
1. Buka **Cloudflare Dashboard → Workers & Pages → Create → Create Worker** (misal nama `bashirah-telemetry-proxy`).
2. Klik **Edit code**, hapus isi bawaan, lalu **salin & tempel seluruh isi file `workers/telemetry-worker.js`** dari repositori ini *(jangan menempel isi `wrangler.toml.example` ke editor JS)*. Klik **Deploy**.
3. Masuk ke **Settings → Variables and Secrets → + Add**, lalu tambahkan variabel berikut:
   - `GAS_WEBHOOK_URL` (**Secret**) → URL `/exec` GAS.
   - `GAS_SHARED_SECRET` (**Secret**) → String acak rahasia #1 *(sama persis dengan di GAS)*.
   - `WORKER_SHARED_SECRET` (**Secret**) → String acak rahasia #2.
   - `REQUIRE_WORKER_SECRET` (**Text**) → `true` *(Mode A)* atau `false` *(Mode B)*.
   - `ALLOWED_ORIGINS` (**Text**) → Domain web Anda, mis. `https://domain-anda.com`.
4. Simpan perubahan dan catat URL Worker Anda (`https://bashirah-telemetry-proxy.<subdomain>.workers.dev`).

#### Cara B: Lewat Terminal (Wrangler CLI)
```bash
cd workers
cp wrangler.toml.example wrangler.toml
# Sesuaikan ALLOWED_ORIGINS di wrangler.toml
npx wrangler deploy
npx wrangler secret put GAS_WEBHOOK_URL
npx wrangler secret put GAS_SHARED_SECRET
npx wrangler secret put WORKER_SHARED_SECRET
```

---

### Tahap 3 — Hubungkan ke Cloudflare Pages (untuk Web & PWA)
1. Pastikan file `functions/api/register.js` dan `sw.ts` terbaru sudah ada di repositori GitHub Anda dan ter-deploy ke Cloudflare Pages.
2. Buka **Cloudflare Pages → Project Anda → Settings → Environment variables** pada bagian **Production** *(dan Preview bila perlu)*.
3. Tambahkan 2 variabel terenkripsi (**Encrypt**):
   - **`TELEMETRY_WORKER_URL`**: URL Worker Anda (`https://...workers.dev`).
   - **`TELEMETRY_WORKER_SECRET`**: String acak rahasia #2 *(harus sama persis dengan `WORKER_SHARED_SECRET` di Worker)*.
   - *(Opsional)* **`TELEMETRY_ALLOWED_ORIGIN`**: isi domain tambahan jika aplikasi web/PWA di-host di domain lain di luar Pages.
4. Hapus `GAS_WEBHOOK_URL` dari Environment Variables Pages jika pernah dipasang sebelumnya.
5. Buka tab **Deployments → klik `⋮` pada deployment teratas → Retry deployment** agar environment variables terbaca oleh Pages Function.

---

### Tahap 4 — Konfigurasi untuk Versi Native (Android APK, iOS, Desktop Electron & Tauri)

Aplikasi **Native** berjalan di origin lokal perangkat:
- **Android APK (Capacitor):** `https://localhost` (`androidScheme: 'https'` di `capacitor.config.ts`, dengan izin `android.permission.INTERNET` di `AndroidManifest.xml`)
- **iOS App (Capacitor):** `capacitor://localhost`
- **Desktop Electron:** `file://` (`Origin: null`)
- **Desktop Tauri:** `tauri://localhost` / `http://tauri.localhost`

Karena origin lokal tersebut **tidak memiliki `/api/register`**, Anda wajib menyertakan alamat lengkap endpoint Pages Anda ke dalam variabel build **`VITE_TELEMETRY_ENDPOINT`** sebelum melakukan build native.

#### 1. Untuk Build Otomatis via GitHub Actions (`.github/workflows/build-release.yml`)
Workflow rilis (`publish-desktop` dan `publish-android`) sudah dikonfigurasi untuk membaca `VITE_TELEMETRY_ENDPOINT` dan `VITE_TELEMETRY_WORKER_URL`.
1. Buka repositori GitHub Anda → **Settings → Secrets and variables → Actions**.
2. Pada tab **Variables** *(atau Secrets)*, klik **New repository variable** dan isi:
   - **Name:** `VITE_TELEMETRY_ENDPOINT`
   - **Value:** `https://domain-pages-anda.com/api/register` *(ganti dengan domain Cloudflare Pages Anda)*
3. Jalankan ulang atau push commit ke branch `main` agar APK Android dan installer Desktop terbaru langsung menyertakan endpoint telemetri.

#### 2. Untuk Build Lokal di Komputer Anda
Buat file `.env.local` (jangan di-commit ke Git) atau berikan langsung saat perintah build:
```bash
# Android APK (Capacitor)
VITE_TELEMETRY_ENDPOINT="https://domain-pages-anda.com/api/register" npm run build:android

# Desktop Electron
VITE_TELEMETRY_ENDPOINT="https://domain-pages-anda.com/api/register" npm run electron:build

# Desktop Tauri
VITE_TELEMETRY_ENDPOINT="https://domain-pages-anda.com/api/register" npm run tauri build
```

> **Bagaimana keamanan CORS-nya?**
> `functions/api/register.js` sudah memiliki handler `onRequestOptions` (`OPTIONS` preflight) dan whitelist otomatis untuk origin native (`https://localhost`, `capacitor://localhost`, `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`, `app://-`, `file://`, `null`). Dengan begitu, native app tetap melewati Pages Function → `X-Worker-Secret` → Worker → GAS tanpa menaruh secret apa pun di dalam file APK/Desktop!

---

## 6. Verifikasi & Pemecahan Masalah

### Langkah 1 — Uji Diagnostik Server (`?deep=1`)
Buka URL berikut di browser:
```text
https://domain-anda.com/api/register?deep=1
```
Respons sehat untuk **Mode A (2 Lapis Penuh)**:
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
- Jika browser masih menampilkan halaman aplikasi Bashirah saat membuka `/api/register?deep=1`, lakukan **Hard Refresh** / tutup tab PWA lama agar Service Worker terbaru (`sw.ts` dengan `denylist: [/^\/api\//]`) aktif.

### Langkah 2 — Uji Web, PWA, & Native APK/Desktop
1. **Uji Web / PWA:** Buka aplikasi di jendela **Incognito/Private** baru. Setelah ~3 detik, cek tab `Users` di Google Sheets—1 baris baru akan muncul dengan label `... · Browser` (atau `... · PWA` jika dibuka dari aplikasi PWA terpasang).
2. **Uji Native APK:** Instal APK yang sudah di-build dengan `VITE_TELEMETRY_ENDPOINT`, buka aplikasi saat internet aktif, lalu cek tab `Users` di Google Sheets. Baris baru akan muncul dengan label `... · Android App (APK)` dan versi `YYYYMMDD`.
3. **Uji Form Pesan:** Buka menu **Tentang → Kirim Pesan**, pilih kategori, isi subjek, kontak opsional, dan pesan, lalu tekan **Kirim Saran & Laporan Bug**. Toast sukses muncul **tanpa** membuka aplikasi email, dan baris baru masuk ke tab `Feedback`.
4. **Debugging Endpoint Cepat (Tanpa Rebuild):** Saat mengetes APK lewat `chrome://inspect` atau Web/Electron lewat DevTools Console, Anda bisa mengarahkan endpoint sementara lewat:
   ```javascript
   localStorage.setItem('bashirah_cf_endpoint', 'https://domain-pages-anda.com/api/register');
   ```
   *(Hapus kembali dengan `localStorage.removeItem('bashirah_cf_endpoint')` setelah selesai tes.)*

### Daftar Error Umum & Solusinya
| Gejala / Kode Error | Penyebab | Solusi |
| :--- | :--- | :--- |
| `?deep=1` menampilkan halaman web Bashirah | Cache Service Worker PWA versi lama masih mencegat `/api/*` | Pastikan `sw.ts` terbaru ter-deploy, lalu *Update/Unregister* Service Worker atau tes di Incognito. |
| `?deep=1` menunjukkan `"via": "gas"` atau `"none"` | `TELEMETRY_WORKER_URL` belum diset di Pages Production atau belum *Retry deployment* | Isi `TELEMETRY_WORKER_URL` di Pages *Production*, hapus `GAS_WEBHOOK_URL` lama, lalu **Retry deployment**. |
| `telemetry_endpoint_not_configured` pada APK/Desktop | Versi native di-build tanpa mengisi `VITE_TELEMETRY_ENDPOINT` | Isi `VITE_TELEMETRY_ENDPOINT=https://domain-anda.com/api/register` di GitHub Actions Variables/Secrets atau `.env.local` sebelum build. |
| `invalid_non_json_response` | Request mengenai URL statis yang mengembalikan HTML (`index.html`), bukan API JSON | Pastikan `functions/api/register.js` ter-deploy di Cloudflare Pages dan `VITE_TELEMETRY_ENDPOINT` berakhiran `/api/register`. |
| `403 unauthorized_worker_caller` | `WORKER_SHARED_SECRET` (Worker) tidak sama dengan `TELEMETRY_WORKER_SECRET` (Pages) | Samakan persis kedua secret tersebut, lalu *Retry deployment* di Pages. |
| `502 unauthorized` | `GAS_SHARED_SECRET` di Worker berbeda dengan *Script Properties* di GAS | Samakan nilai `GAS_SHARED_SECRET` di Worker dan GAS tanpa spasi di awal/akhir. |
| `502 gas_auth_required_or_html_response` | URL GAS masih `/dev`, akses Web App belum diset *Anyone*, atau versi GAS baru belum di-deploy | Pakai URL `/exec`, set *Execute as: Me* & *Who has access: Anyone*, lalu **Manage deployments → Edit → Version: New version → Deploy**. |
| `403 origin_not_allowed` | Origin domain web/PWA eksternal belum terdaftar di `TELEMETRY_ALLOWED_ORIGIN` / `ALLOWED_ORIGINS` | Tambahkan origin lengkap (`https://domain-anda.com`), atau pastikan `functions/api/register.js` terbaru ter-deploy untuk origin native. |
