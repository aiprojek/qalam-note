export interface ChangelogItem {
  version: string;
  date: string;
  title: {
    id: string;
    en: string;
  };
  highlights: {
    id: string[];
    en: string[];
  };
}

export const APP_VERSION = '1.9.0';
export const APP_BUILD_DATE = '2026-12-13';
export const APP_LICENSE_NAME = 'GNU General Public License v3.0';
export const APP_LICENSE_SHORT = 'GNU GPL v3';
export const APP_LICENSE_URL = 'https://www.gnu.org/licenses/gpl-3.0.html';
export const FSF_URL = 'https://www.fsf.org';

export const DONATION_URL = 'https://lynk.id/aiprojek/s/bvBJvdA';
export const TELEGRAM_URL = 'https://t.me/aiprojek_community/32#';
export const GITHUB_REPO_URL = 'https://github.com/aiprojek/qalam-note';
export const SUPPORT_EMAIL =
  (typeof import.meta !== 'undefined' && String((import.meta as any).env?.VITE_SUPPORT_EMAIL || '').trim()) || '';

export const APP_CHANGELOG: ChangelogItem[] = [
  {
    version: '1.9.0',
    date: '2026-12-13',
    title: {
      id: 'Pembaruan v1.9.0: Form Pesan & Masukan, Perekaman Bug Otomatis (Flight Recorder), Opsi Lanjutan Ekspor Dokumen, Notifikasi Pembaruan Aplikasi & Perbaikan Bug Minor',
      en: 'v1.9.0 Milestone Release: Feedback & Message Form, Automatic Bug Flight Recorder, Advanced Export Options, App Update Reload Notification & Minor Bug Fixes',
    },
    highlights: {
      id: [
        'Form Pesan & Masukan Terintegrasi (FeedbackModal): Pengguna kini dapat mengirim pesan, saran fitur, maupun laporan bug langsung dari menu Pengaturan, Bilah Atas, Sidebar, maupun Command Palette dengan metadata versi aplikasi dan tipe perangkat ringkas tanpa menyertakan isi catatan atau data pribadi.',
        'Perekaman Bug & Kronologi Sesi Otomatis (Error Flight Recorder): Sistem perekaman di memori menangkap error runtime, penolakan promise, dan error render React beserta hingga 25 aktivitas terakhir sebelum error terjadi, lengkap dengan penyaringan token/kata sandi otomatis serta modal konfirmasi persetujuan pengguna sebelum laporan dikirim.',
        'Opsi Lanjutan Ekspor Dokumen (Advanced Export Options): Menambahkan pengaturan granular per-ekspor pada Modal Ekspor (PDF, HTML, DOCX, Markdown) untuk mengontrol penyertaan metadata catatan, gaya halaman, hasil HTML bersih tanpa blok info folder/waktu/tag, serta tautan aplikasi lengkap pada footer PDF.',
        'Notifikasi Pembaruan Versi Aplikasi Otomatis: Mengubah registrasi PWA Service Worker ke mode prompt dengan pengecekan berkala serta saat tab aktif kembali, menghadirkan banner notifikasi dengan tombol Muat Ulang agar versi terbaru segera termuat ke pengguna.',
        'Perbaikan Bug Minor & Stabilitas Build: Memperbaiki galat TypeError: setting getter-only property "fetch" pada peramban ketat (seperti Firefox), merapikan tampilan metadata di modal pesan & laporan bug, menyusun dokumentasi telemetri (docs/TELEMETRY.md), serta menyelaraskan dependensi ESLint untuk kelancaran build CI/Cloudflare.',
      ],
      en: [
        'Integrated Feedback & Message Form (FeedbackModal): Users can now send messages, feature suggestions, or bug reports directly from Settings, Top Menu, Sidebar, and Command Palette with compact app version and device type metadata—never including note contents or personal data.',
        'Automatic Bug & Session Breadcrumb Recorder (Flight Recorder): In-memory error recorder captures runtime exceptions, unhandled promise rejections, and React render crashes alongside up to 25 preceding sanitized events, presenting a review-and-consent modal before sending any report.',
        'Advanced Document Export Options: Added granular per-export controls in the Export Modal across PDF, HTML, DOCX, and Markdown—supporting clean HTML output free of unwanted metadata headers and a complete application link in PDF footers.',
        'Automatic App Update Reload Notification: Switched PWA Service Worker registration to prompt mode with periodic and visibility-resume checks, displaying an accessible update banner with a one-click Reload button so users receive new releases promptly.',
        'Minor Bug Fixes & Build Stability: Fixed TypeError: setting getter-only property "fetch" in strict browser environments, streamlined metadata presentation in feedback and bug report modals, documented privacy-safe telemetry in docs/TELEMETRY.md, and aligned ESLint dependencies for clean CI/Cloudflare builds.',
      ],
    },
  },
  {
    version: '1.8.1',
    date: '2026-12-05',
    title: {
      id: 'Pembaruan v1.8.1: Perbaikan Parser Markdown (marked), Autentikasi Token Publikasi/Sync, Perbaikan Round-Trip WYSIWYG, & Penguatan Sanitasi HTML + CSP',
      en: 'v1.8.1 Patch Release: Markdown AST Parser (marked), Publish/Sync Token Authentication, WYSIWYG Round-Trip Fixes & Unified HTML Sanitization + CSP',
    },
    highlights: {
      id: [
        'Mesin Parser Markdown Berbasis AST (marked): Menggantikan pipeline regex dengan parser terstruktur marked beserta ekstensi kustom untuk WikiLink ([[...]]), sorotan (==...==), sub/sup (~...~, ^...^), catatan kaki ([^1]), callout multi-baris (> [!NOTE]), formula KaTeX ($...$ / $$...$$), checklist, tabel, dan deteksi arah RTL per blok secara akurat. Isi blok kode dan kode inline tetap utuh tanpa diproses sintaksis luar, tautan berkurung ganda ditangani benar, dan blockquote multi-baris digabung rapi.',
        'Perbaikan Menyeluruh Konversi WYSIWYG <-> Markdown: Memastikan checkbox hanya diproses pada item tugas langsung (tidak menyisipkan "- [ ] " ke seluruh dokumen), menghilangkan pembungkus <div dir> berulang yang sesuai arah catatan, mempertahankan bahasa blok kode dan blok matematika $$, mengonversi referensi catatan kaki ke [^id], serta menjaga sel kosong, perataan kolom (:--, :-:, --:), dan karakter pipa ter-escape (\\|) pada tabel.',
        'Autentikasi Backend Publikasi & Sinkronisasi Fail-Closed: Templat Google Apps Script kini mewajibkan Script Property PUBLISH_TOKEN pada aksi tulis/hapus, sementara Worker Cloudflare memvalidasi SYNC_TOKEN melalui header Authorization Bearer atau x-sync-token secara constant-time untuk seluruh aksi tulis dan publikasi. Pembacaan tautan publik (GET) tetap terbuka tanpa token.',
        'Sanitasi HTML Terpadu & Kebijakan Keamanan Konten (CSP): Menyatukan konfigurasi sanitasi DOMPurify untuk editor WYSIWYG, tempel (paste), undo/redo, pratinjau publikasi, dan pembaca Web/Wiki publik—menyaring tag/atribut berisiko, membatasi input khusus checkbox, menegakkan rel="noopener noreferrer" pada tautan eksternal, menerapkan <meta http-equiv="Content-Security-Policy"> di index.html, serta merapikan dependensi yang tidak terpakai.',
      ],
      en: [
        'AST-Based Markdown Parser (marked): Replaced the regex pipeline with a structured marked AST parser and custom extensions for WikiLinks ([[...]]), highlights (==...==), sub/sup (~...~, ^...^), footnotes ([^1]), properly closed multi-line callouts (> [!NOTE]), KaTeX math ($...$ / $$...$$), checklists, tables, and per-block RTL detection. Code blocks and inline code remain strictly literal, parenthesized URLs parse cleanly, and multi-line blockquotes stay unified.',
        'WYSIWYG <-> Markdown Round-Trip Fixes: Restricted checklist parsing to direct child checkboxes so documents are never prefixed globally, omitted redundant <div dir> wrappers matching note direction, preserved fenced code languages and display $$ math blocks, converted footnote references cleanly to [^id], and preserved empty table cells, column alignments, and escaped pipes (\\|).',
        'Fail-Closed Publish & Sync Backend Authentication: Google Apps Script templates require Script Property PUBLISH_TOKEN for write/delete operations, and Cloudflare Worker templates validate SYNC_TOKEN via constant-time comparison on Authorization Bearer or x-sync-token headers across all write and publish actions while keeping public GET reads open.',
        'Unified HTML Sanitization & Content Security Policy (CSP): Standardized strict DOMPurify sanitization across the WYSIWYG editor, paste handlers, undo/redo snapshots, publish previews, and Web/Wiki readers—filtering unsafe tags, attributes, and URI schemes while enforcing rel="noopener noreferrer", adding a Content Security Policy meta tag in index.html, and removing unused dependencies.',
      ],
    },
  },
  {
    version: '1.8.0',
    date: '2026-11-20',
    title: {
      id: 'Pembaruan v1.8.0: Enkripsi Ujung-ke-Ujung Sisi Klien yang Diperkuat (PBKDF2 600k + AAD v2), Penyimpanan Ciphertext-Only di IndexedDB, Pairing Terenkripsi PIN 6-Digit, & Perbaikan Lockfile CI/CD',
      en: 'v1.8.0 Milestone Release: Hardened Client-Side E2EE (PBKDF2 600k + AAD v2), Ciphertext-Only IndexedDB Storage, PIN-Encrypted Device Pairing, & CI/CD Lockfile Fix',
    },
    highlights: {
      id: [
        'Enkripsi Sisi Klien AES-GCM 256-bit dengan Pengikatan AAD v2: Catatan terenkripsi diproteksi menggunakan AES-GCM 256-bit dan PBKDF2-SHA256 (600.000 iterasi untuk brankas baru, dengan migrasi tombol "Tingkatkan keamanan kunci" bagi brankas lama). Setiap payload v2 mengikat ciphertext ke konteks catatan (id|updated_time) melalui Additional Authenticated Data (AAD) sambil tetap mendukung pembacaan payload v1 lama.',
        'Penyimpanan Ciphertext-Only di IndexedDB & Dekripsi Khusus Memori: Untuk catatan terenkripsi, penyimpanan lokal IndexedDB hanya menyimpan ID, metadata, dan amplop ciphertext—judul, isi, tag, lampiran, dan data kanban dibersihkan dari disk. Saat brankas dibuka, dekripsi dilakukan hanya di memori aplikasi tanpa menulis plaintext kembali ke IndexedDB.',
        'Verifikasi Brankas Tanpa Hash Cepat & Dukungan Normalisasi NFKC: Menghapus verifier_hash SHA-256 cepat dan menggantinya dengan verifikasi dekripsi payload check terenkripsi (PBKDF2 penuh), dengan migrasi otomatis satu kali bagi brankas lama serta normalisasi sandi NFKC dan perhitungan byte UTF-8 agar kata sandi aksara Arab/Unicode panjang berfungsi mulus.',
        'Kode Pairing Terenkripsi PIN 6 Digit Sekali Pakai (QLMSYNC2_): Kredensial sinkronisasi, token publikasi, dan parameter E2EE dienkripsi menggunakan PIN acak 6 digit sekali pakai (PBKDF2 600.000 + AES-GCM) dengan masa berlaku maksimal 10 menit.',
        'Format Berkas Envelope Markdown (.md) Terenkripsi & Audit Keamanan Sync: Judul jarak jauh disamarkan menjadi [Catatan Terenkripsi E2EE], tag plaintext dihapus dari metadata sinkronisasi, serta kegagalan dekripsi saat sinkronisasi kini menampilkan notifikasi toast ringkas sekali per proses sync.',
        'Perbaikan Integritas Lockfile & CI/CD Clean-Install: Memperbarui package-lock.json untuk mengatasi galat build EUSAGE pada npm ci di Cloudflare Pages dan pipeline CI otomatis (termasuk @types/katex, katex, dan commander).',
      ],
      en: [
        'Hardened Client-Side AES-GCM 256-bit E2EE with AAD v2 Binding: Encrypted notes use AES-GCM 256-bit and PBKDF2-SHA256 (600,000 iterations for new vaults, with an atomic "Upgrade key security" tool for legacy vaults). Version 2 payloads bind ciphertext to `${note.id}|${updated_time}` via AAD while retaining backwards compatibility with legacy v1 payloads.',
        'Ciphertext-Only IndexedDB Storage & In-Memory Unlocking: Encrypted notes in IndexedDB store only IDs, metadata, and encrypted envelopes—title, body, tags, attachments, and Kanban data are stripped from disk. Unlocking decrypts exclusively into React memory without persisting plaintext back to IndexedDB.',
        'Slow Key-Derived Vault Verification & NFKC Normalization: Removed fast SHA-256 verifier_hash in favor of decrypting an encrypted check payload, with seamless one-time migration for legacy vaults plus NFKC passphrase normalization and UTF-8 byte-length hashing for multi-byte Arabic and Unicode passphrases.',
        'One-Time 6-Digit PIN Encrypted Pairing Codes (QLMSYNC2_): Sync credentials, tokens, and E2EE parameters are encrypted with an ephemeral 6-digit PIN (PBKDF2 600,000 + AES-GCM) and automatically expire after 10 minutes.',
        'Encrypted Markdown Envelope & Sync Hardening: Masks encrypted remote titles as [Catatan Terenkripsi E2EE], strips plaintext tags from remote metadata, displays a single summary toast when remote decryption fails during sync, and hardens publish URL obfuscation.',
        'CI/CD Lockfile & Clean Install Fix: Synchronized package-lock.json to resolve npm ci EUSAGE build failures on Cloudflare Pages and automated CI workflows for newly integrated dependencies (@types/katex, katex, commander).',
      ],
    },
  },
  {
    version: '1.7.0',
    date: '2026-11-17',
    title: {
      id: 'Pembaruan v1.7.0: Mesin Pencarian Teks Penuh Berindeks (FTS), Tag Hirarkis Bersarang, Ekspor-Impor Obsidian & Joplin Vault Lossless, Kuota Penyimpanan & Kompresi WebP Batch',
      en: 'v1.7.0 Milestone Release: Inverted Full-Text Search Engine (FTS), Hierarchical Nested Tags, Lossless Obsidian & Joplin Vault Sync, Storage Quota Gauge & Batch WebP Compression',
    },
    highlights: {
      id: [
        'Mesin Pencarian Teks Penuh Cepat (Inverted-Index FTS Engine): Mengembangkan mesin pencarian berbasis memori terbalik (inverted index) dengan pembobotan skor relevansi BM25 (Judul 12x, Tag 8x, Isi 1.5x), normalisasi cerdas aksara Arab dan harakat/tashkeel, pencarian awalan instan saat mengetik (prefix matching), pencarian frasa eksak ("frasa"), serta ekstraksi cuplikan kontekstual kalimat kecocokan pada daftar catatan.',
        'Tag Hirarkis & Pohon Kategori Bersarang: Mendukung format tag bersarang menggunakan pemisah garis miring (#proyek/riset/islam). Bilah sisi kini menampilkan pohon tag dinamis yang dapat diperluas/diciutkan (expandable/collapsible) dengan perhitungan jumlah catatan unik akurat, filter kaskade otomatis (memilih tag induk memfilter seluruh subtag turunannya), serta penghapusan tag kaskade yang bersih.',
        'Ekspor & Impor Obsidian & Joplin Vault Penuh (Lossless Bi-directional): Menyediakan fitur ekspor seluruh catatan ke arsip .zip dengan struktur folder hierarkis dan berkas Markdown ber-YAML Frontmatter standar industri. Dialog impor kini universal menerima cadangan .json maupun arsip .zip Obsidian/Joplin, lengkap dengan pengemasan dan pemulihan otomatis lampiran foto/media tanpa gambar rusak.',
        'Visualisasi Kuota Penyimpanan Browser & Optimasi WebP Batch: Menghadirkan indikator kapasitas penyimpanan lokal IndexedDB real-time (navigator.storage.estimate()) di tab Cadangan dengan visual progress bar persentase kuota, metrik ringkasan jumlah catatan, buku catatan, tag, lampiran, dan revisi, serta alat optimasi batch yang mengompresi media ke format WebP berkualitas tinggi untuk menghemat ruang memori secara drastis.',
        'Audit Kinerja & Pembersihan Memori: Mengoptimalkan pembersihan token indeks menjadi O(1) berbasis noteTokensMap dan menegakkan logika AND ketat pada kueri pencarian multi-kata agar hasil pencarian semakin presisi dan responsif.',
      ],
      en: [
        'High-Performance Inverted Full-Text Search (FTS Engine): Built an in-memory inverted index search engine with weighted BM25 relevance scoring (Title 12x, Tags 8x, Body 1.5x), intelligent Arabic diacritics/tashkeel normalization, instant prefix autocomplete typing, exact phrase querying ("phrase"), and dynamic contextual search snippet previews in the note list.',
        'Hierarchical Nested Tags & Expandable Tree: Added native support for nested tags using slash separators (#project/research/islam). The sidebar now features an expandable/collapsible hierarchical tag tree with distinct note count tracking, automatic subtag cascade filtering, and clean cascading tag deletion.',
        'Full Bidirectional Lossless Obsidian & Joplin Vault Sync: Added complete vault export to .zip archives preserving folder directory hierarchy and standard YAML frontmatter (.md). The universal import dialog seamlessly restores both Qalam .json backups and Obsidian/Joplin Markdown .zip vaults, preserving all embedded images and media attachments.',
        'Live Browser Storage Quota Indicator & Batch WebP Compression: Added an IndexedDB storage capacity meter (navigator.storage.estimate()) with a visual quota percentage bar and live database metrics in Settings. Features a batch optimization tool that compresses existing images into modern high-efficiency WebP to save local storage.',
        'Performance Audit & Memory Optimization: Enhanced search index cleanup to O(1) via noteTokensMap and enforced strict AND matching on multi-word queries for razor-sharp search precision and responsiveness.',
      ],
    },
  },
  {
    version: '1.6.0',
    date: '2026-11-15',

    title: {
      id: 'Pembaruan v1.6.0: Perbaikan Rendering & UI Panduan KaTeX, Formula Harian & Per-per-an, Tampilan Kompak Keranjang Sampah, Generalisasi Publikasi Web & Penyelarasan Bahasa Panduan',
      en: 'v1.6.0 Milestone Release: KaTeX Rendering & UI Polish, Everyday Arithmetic & Fractions, Compact Trash Bin UI, Generalized Web Publishing & Prenote Language Localization',
    },
    highlights: {
      id: [
        'Perbaikan Menyeluruh Rendering Formula KaTeX: Mengintegrasikan pustaka KaTeX resmi dengan rendering MathML dan SVG lengkap, menggantikan teks formula mentah menjadi tipografi matematika berstandar LaTeX sejati baik pada mode sebaris ($...$) maupun blok terpusat ($$...$$). Dilengkapi isolasi arah teks (dir="ltr") agar simbol dan tanda kurung tidak terbalik pada catatan aksara Arab/RTL, penguatan profil sanitasi DOMPurify MathML/SVG anti-hilang, serta round-tripping lossless dua arah antara WYSIWYG dan Markdown menggunakan atribut data-tex.',
        'Penyempurnaan UI Modal Panduan KaTeX & Ramah Mobile: Membersihkan antarmuka modal dengan menghilangkan badge pill "LaTeX Syntax" di sebelah judul, menghapus tombol tautan ganda di bagian atas, memusatkan tautan dokumentasi resmi KaTeX di footer, merapikan tombol bantuan KaTeX dan tombol Tutup agar kompak dan tidak terpotong di layar ponsel, serta memperbarui kotak pencarian rumus ke istilah harian.',
        'Koleksi Lengkap Formula Harian (Aritmatika, Per-per-an, Pangkat & Akar): Menggantikan contoh rumus rumit dengan formula praktis sehari-hari: penambahan (+), pengurangan (-), toleransi plus-minus (\\pm), perkalian (\\times, \\cdot, ()), pembagian (\\div, /, :), pecahan biasa & campuran, operasi tambah/kurang pecahan berpenyebut sama/beda, perkalian & pembagian pecahan terbalik, pecahan bertingkat (per di dalam per), pangkat positif/negatif, bentuk akar kuadrat/n, persentase (%), hingga langkah aljabar bersusun sejajar (\\begin{aligned}).',
        'Penyempurnaan UI Keranjang Sampah (Satu Baris Kompak): Menata ulang header keranjang sampah agar tulisan "Keranjang Sampah" dan tombol "Kosongkan Sampah" tersusun kompak dan tetap berada dalam satu baris rapi tanpa terpotong atau melipat di berbagai ukuran layar.',
        'Generalisasi Menu Publikasi Web: Menghilangkan pembatasan label "(GAS)" pada menu Alat (Tools) dan bilah alat editor menjadi "Publikasi Catatan ke Web" / "Publish to Web", mencerminkan dukungan 4 opsi backend hosting (Google Sheets, Cloudflare Workers, Server Node.js Mandiri, dan GitHub Gist).',
        'Penyelarasan Bahasa Prenote Penuh: Catatan panduan resmi bawaan kini otomatis disinkronkan ke bahasa aktif yang dipilih pengguna (Inggris atau Indonesia) tanpa membangkitkan catatan yang telah dihapus atau menyentuh catatan pribadi pengguna.',
      ],
      en: [
        'Comprehensive KaTeX Math Rendering Engine: Integrated official KaTeX with full MathML and SVG support, replacing raw monospaced text with genuine LaTeX mathematical typography for both inline ($...$) and centered display ($$...$$) formulas. Features native LTR isolation (dir="ltr") to prevent inverted math in Arabic/RTL notes, hardened DOMPurify MathML/SVG sanitation, and lossless bidirectional round-tripping between WYSIWYG and Markdown using data-tex attributes.',
        'KaTeX Guide Modal UI Polish & Mobile Responsiveness: Cleaned up modal interface by removing redundant "LaTeX Syntax" title pill, removing top duplicate link button, consolidating official documentation link into the footer, making KaTeX guide and Close buttons compact to prevent clipping on mobile screens, and updating math search keywords.',
        'Everyday Math & Fraction Operations: Replaced abstract calculus with practical everyday formulas: addition (+), subtraction (-), plus-minus (\\pm), multiplication (\\times, \\cdot, ()), division (\\div, /, :), proper & mixed fractions, fraction addition/subtraction, fraction multiplication/division, nested fractions, powers & negative exponents, square & n-th roots, percentages (%), and aligned step-by-step algebra equations (\\begin{aligned}).',
        'Compact Trash Bin UI (Single-Line Layout): Re-engineered the Trash header layout so "Trash" and "Empty Trash" buttons stay neatly aligned on a single row without wrapping or truncation across varied screen widths.',
        'Generalized Web Publishing Menus: Removed restrictive "(GAS)" labels from the Tools dropdown and toolbar buttons to "Publish Notes to Web", reflecting versatile support across Google Sheets, Cloudflare Workers, Self-Hosted Node.js Server, and GitHub Gist.',
        'Seamless Bilingual Prenote Synchronization: Official guide notes now seamlessly update to the active language (English or Indonesian) without resurrecting user-deleted notes or modifying personal notes.',
      ],
    },
  },
  {
    version: '1.5.0',
    date: '2026-11-12',
    title: {
      id: 'Pembaruan v1.5.0: Menu Publikasi Cepat Kontekstual, Audit Perlindungan Penghapusan Catatan, Penyempurnaan Siklus Prenote Versi & Pembersihan Format Markdown',
      en: 'v1.5.0 Milestone Release: Contextual Quick Publishing, Note Deletion Protection Audit, Version-Aware Prenote Lifecycle & Clean Markdown Copy',
    },
    highlights: {
      id: [
        'Menu Publikasi Cepat di Seluruh Tampilan Daftar: Opsi publikasi web dan wiki interaktif kini hadir langsung di menu klik kanan (kontekstual) dan menu titik tiga (kebab) pada daftar catatan di pohon folder sidebar maupun daftar catatan kolom tengah.',
        'Audit & Perlindungan Penghapusan Catatan: Memperbaiki celah pemulihan catatan otomatis; catatan panduan yang telah dihapus atau dibuang ke keranjang sampah oleh pengguna dipastikan tetap terhapus dan tidak akan pernah dibangkitkan kembali secara otomatis saat aplikasi dibuka ulang.',
        'Migrasi Prenote Versi Non-Destruktif (v1.5.0): Kenaikan versi kurikulum hanya menyuntikkan catatan panduan fitur baru yang belum pernah dimiliki pengguna tanpa menimpa atau membangkitkan catatan yang telah dihapus.',
        'Pembersihan Teks Menu Salin Markdown: Menghilangkan kata "(Sosmed)" dan "(Social)" dari menu salin format Markdown di editor dan daftar catatan, menghasilkan label yang bersih dan konsisten: "Salin Format Markdown" ("Copy Markdown").',
        'Pemutakhiran Tombol Pemulihan Manual: Tombol "Perbarui & Pulihkan Catatan Panduan (v1.5.0)" di tab Umum Pengaturan tetap tersedia sebagai opsi manual jika pengguna ingin memulihkan kembali seluruh 12 panduan resmi bawaan secara sengaja.',
        'Audit Repositori & Kesiapan Rilis GitHub: Paket npm diperbarui ke "qalam-note", konfigurasi .gitignore disempurnakan, dan seluruh pemeriksaan keamanan tanpa kredensial hardcoded telah diaudit tuntas.',
      ],
      en: [
        'Contextual Quick Publishing Across All List Views: Web and interactive wiki publishing options are now directly accessible from right-click context menus and kebab 3-dots menus across sidebar folder trees and the central note list.',
        'Audit & Note Deletion Protection: Resolved automatic guide resurrection; notes and prenotes deleted by users now strictly stay deleted and will never be resurrected automatically across app restarts or page reloads.',
        'Non-Destructive Version-Aware Prenote Migration (v1.5.0): Version upgrades deliver genuine new feature guides without reviving user-deleted notes or touching personal notes.',
        'Clean Markdown Copy Menu Item: Removed the "(Sosmed)" / "(Social)" suffix from the Copy Markdown menu item across editor and note context menus for a polished interface.',
        'Manual Guide Restoration Update: 1-click "Update & Restore Preset Guides (v1.5.0)" in General settings remains available when users intentionally wish to re-instate all 12 canonical guides.',
        'Repository Audit & GitHub Release Readiness: Package identity updated to "qalam-note", .gitignore enhanced, and full secret-free security verified.',
      ],
    },
  },
  {
    version: '1.4.0',
    date: '2026-11-08',
    title: {
      id: 'Pembaruan v1.4.0: Sinkronisasi Multi-Backend (Cloudflare Worker & Server Mandiri), 4 Pilihan Hosting Publikasi Web, Kode Pairing Multi-Target & Sistem Pembaruan Prenote Otomatis',
      en: 'v1.4.0 Milestone Release: Multi-Backend Vault Sync (Cloudflare Worker & Self-Hosted), 4 Web Publishing Providers, Multi-Target Pairing Codes & Automatic Prenote Migration',
    },
    highlights: {
      id: [
        'Sinkronisasi Vault Multi-Target (Cloudflare Worker KV & Server Mandiri): Selain WebDAV dan Dropbox, kini pengguna dapat menyinkronkan seluruh brankas catatan ke Cloudflare Worker KV (edge serverless <15ms) dan Server Mandiri (Node.js/Docker VPS pribadi) dengan enkripsi E2EE sisi klien.',
        '4 Pilihan Backend Publikasi Web & Wiki: Publikasikan catatan dan wiki interaktif ke berbagai backend hosting sesuai preferensi: Google Apps Script & Sheets (bebas server), Cloudflare Worker (edge global KV), Server Mandiri (REST API pribadi), atau GitHub Gist/Repository.',
        'Pembaruan Skrip Worker & Server Mandiri: Skrip "worker.js" dan "server.js" terpadu untuk melayani publikasi web dan wiki sekaligus sinkronisasi berkas brankas terenkripsi (sync_list, sync_get, sync_put, sync_del) dengan proteksi token rahasia.',
        'Kode Pairing Multi-Target (QLMSYNC1_...): Format pairing kilat antar-perangkat generasi baru yang mendukung WebDAV, Dropbox, Cloudflare Worker, dan Server Mandiri dalam satu format kode ringkas.',
        'Sistem Migrasi & Pembaruan Prenote Otomatis: Menyelesaikan celah pembaruan prenote pada pengguna lama; aplikasi mendeteksi pembaruan kurikulum resmi (v1.4.0) dan menyuntikkan catatan panduan baru ke folder Selamat Datang secara otomatis tanpa menimpa catatan pribadi pengguna.',
        'Tombol Pemulihan Panduan Manual di Pengaturan: Tombol "Perbarui & Pulihkan Catatan Panduan (v1.4.0)" di tab Umum memungkinkan memulihkan kembali seluruh 11 panduan resmi bawaan sewaktu-waktu.',
        'Peningkatan Kontras & Disiplin Zero-Pill: Menghapus label latency pill pada kartu pilihan backend publikasi serta menyempurnakan kontras hover tab pengaturan sesuai standar WCAG AA.',
      ],
      en: [
        'Multi-Backend Vault Synchronization (Cloudflare Worker KV & Self-Hosted): In addition to WebDAV and Dropbox, users can now sync their vaults to Cloudflare Worker KV (<15ms edge) and Self-Hosted Node.js/Docker servers with client-side E2EE security.',
        '4 Web & Wiki Publishing Backend Providers: Publish notes and interactive wikis to your preferred backend hosting: Google Apps Script & Sheets (serverless), Cloudflare Worker (global edge KV), Self-Hosted Server (private REST API), or GitHub Gist/Repository.',
        'Unified Worker & Server Backend Scripts: The "worker.js" and "server.js" templates now serve both public web/wiki hosting and bidirectional encrypted vault synchronization with optional secret token protection.',
        'Next-Gen Multi-Target Device Pairing Codes (QLMSYNC1_...): Universal pairing format seamlessly connects WebDAV, Dropbox, Cloudflare Worker, and Self-Hosted backends in one compact code.',
        'Automatic Prenote Curriculum Migration: Version-driven migration automatically delivers new feature guides to existing users in the Welcome notebook without altering personal notes.',
        'Manual Guide Restoration Button in Settings: 1-click "Update & Restore Preset Guides (v1.4.0)" button in the General tab restores all 11 canonical guides anytime.',
        'Contrast Refinement & Zero-Pill Discipline: Removed latency pills from publication provider options and perfected hover tab contrast in settings under WCAG AA standards.',
      ],
    },
  },
  {
    version: '1.3.0',
    date: '2026-11-04',
    title: {
      id: 'Pembaruan v1.3.0: Publikasi Folder sebagai Wiki Interaktif (Zim-Style Digital Garden), Smart Markdown Paste, WYSIWYG Source Inspector & Sinkronisasi Gulir Dua Arah',
      en: 'v1.3.0 Milestone Release: Interactive Folder Wiki (Zim-Style Digital Garden), Smart Markdown Paste, WYSIWYG Source Inspector & Bi-Directional Sync Scroll',
    },
    highlights: {
      id: [
        'Publikasi Folder sebagai Wiki Interaktif (Zim-Style Digital Garden): Publikasikan seluruh buku catatan (notebook) beserta seluruh hierarki subfolder dan catatannya ke web via Google Sheets (GAS) menjadi Digital Garden publik mandiri.',
        'Antarmuka Pembaca Web Wiki (Public Wiki Reader SPA): Dilengkapi bilah samping kiri dengan pohon hierarki folder/catatan, kotak pencarian instan antar-halaman wiki, remah roti (breadcrumbs), dan navigasi WikiLink ([[...]]) instan sisi klien (SPA) tanpa perlu memuat ulang peramban.',
        'Daftar Isi Otomatis (Table of Contents) pada Wiki: Otomatis memindai heading H1-H3 dengan kemampuan lompat langsung (smooth anchor scroll) dan animasi flash penyorot elemen aktif.',
        'Opsi Perlindungan Kata Sandi Klien (AES-GCM 256): Pengguna dapat mengunci akses publik wiki dengan kata sandi sebelum dibaca oleh audiens.',
        'Peningkatan Google Apps Script (GAS Multi-Tab & Hemat Baris): Setiap folder wiki yang dipublikasikan secara otomatis membuat tab lembar kerja baru ("Wiki - [NamaFolder]") di Google Sheets pemilik. Saat folder/catatan dihapus atau dicabut publikasinya (unpublish), tab sheet dan baris terkait otomatis ikut terhapus dari spreadsheet untuk menghemat kuota sel Google Sheets.',
        'Perbaikan Kontras Tinggi Tema Gelap Public Wiki Reader: Mengimplementasikan sistem isolasi CSS (Top-Specificity Shield) dan sinkronisasi kelas dokumen root (qalam-dark dark), menjamin teks judul, paragraf, daftar isi, remah roti, dan kode inline berlatar gelap tetap berteks terang tajam anti-gelap.',
        'Smart Markdown Paste di Editor WYSIWYG: Tempel teks sintaksis Markdown langsung ke editor Teks Kaya (WYSIWYG) dengan konversi otomatis menjadi format kaya tanpa merusak tata letak.',
        'Split View WYSIWYG: Penampil Kode Sumber (Read-Only Source Inspector): Panel samping kanan yang menampilkan kode HTML/Markdown bersih secara hanya-baca, dilengkapi penomoran baris (line numbers), tombol Salin Kode cepat, dan sinkronisasi penyorotan kursor aktif.',
        'Sinkronisasi Gulir Dua Arah (Bi-directional Sync Scroll): Sinkronisasi gulir halus antara editor Markdown dan panel pratinjau dengan mekanisme penguncian debounce (isScrollingSourceRef) untuk mencegah perulangan tak terhingga (infinite loop).',
      ],
      en: [
        'Interactive Folder Wiki Publication (Zim-Style Digital Garden): Publish entire notebooks and nested subfolders to the web via Google Sheets (GAS) as a standalone public Digital Garden.',
        'Public Wiki Reader SPA Interface: Features a left sidebar with hierarchical folder/note tree, instant in-wiki page search, breadcrumbs, and instant client-side SPA WikiLink navigation without page refreshes.',
        'Automatic Table of Contents (TOC): Scans H1-H3 headings with smooth scroll jumping and visual pulse highlight on the target block.',
        'Client-Side Password Protection (AES-GCM 256): Optional client-side encryption passphrase for password-gating published wiki gardens.',
        'GAS Multi-Tab Engine & Automatic Resource Cleanup: Creates dedicated spreadsheet tabs ("Wiki - [FolderName]") per published notebook. Automatically deletes sheet tabs and note rows when folders/notes are deleted or unpublished to conserve Google Sheets quotas.',
        'Dark Theme High-Contrast CSS Shield for Wiki Reader: Top-specificity CSS isolation and root document class synchronization ensuring headings, paragraphs, TOC, breadcrumbs, and code spans remain crisp and legible in dark mode.',
        'Smart Markdown Paste in WYSIWYG: Intelligently converts copied raw Markdown syntax into rich formatted blocks on paste without losing structure.',
        'Split View WYSIWYG: Read-Only Source Inspector: Right-hand sidebar inspector displaying clean HTML/Markdown with line numbers, 1-click code copying, and cursor position synchronization highlight.',
        'Bi-Directional Sync Scroll: Smooth dual-direction scroll synchronization between the Markdown editor and preview panel with anti-loop debounce locking.',
      ],
    },
  },
  {
    version: '1.2.1',
    date: '2026-10-30',
    title: {
      id: 'Pembaruan v1.2.1: Optimalisasi Kontras Tema Terang, Disiplin Zero-Pill, Perbaikan Total Grafik Pengetahuan & Peningkatan Navigasi WikiLink',
      en: 'v1.2.1 Update: Light Theme Contrast Polish, Zero-Pill Discipline, Knowledge Graph Parity & WikiLink Navigation Polish',
    },
    highlights: {
      id: [
        'Perbaikan Kontras Menyeluruh pada Tema Terang: Menjamin kontras tinggi (WCAG AA) pada seluruh tombol aksi utama (Terapkan, Simpan Pengaturan, Publikasi, Buat Kode, Sinkronisasi, dan Tab aktif) dengan teks putih tajam di atas latar solid, serta input dan placeholder yang sangat jelas terbaca.',
        'Penyempurnaan Header Catatan & Kanban Bebas Border Kaku: Menghilangkan border kotak kaku pada dropdown buku catatan dan pemilih tag di header editor maupun bilah filter Kanban, digantikan oleh chip teks minimalis yang menyatu anggun di tema terang.',
        'Perbaikan Kontras Tambah Tugas/Kartu di Papan Kanban: Menata ulang formulir penambahan kartu inline di kolom Kanban mode terang dengan latar bersih putih, kolom input jelas terbaca, tombol Batal kontras tinggi, dan tombol Tambah berteks putih tajam.',
        'Pustaka Format Simbol Poin & Penomoran/Abjad (List Styles): Mengadaptasi seluruh antarmuka menu pemilihan gaya butir (bullet) dan penomoran daftar ke tema terang dengan kartu galeri kontras tinggi, teks hitam pekat, badge gaya rapi, dan panel kustomisasi ramah mata.',
        'Disiplin Zero-Pill & Pembersihan Elemen Redundan: Menghapus kapsul/pill dekoratif berlebihan pada penghitung catatan dan pintasan keyboard, serta menghilangkan badge "Terpasang (PWA)" yang redundan di halaman Pengaturan dan Sidebar untuk tampilan antarmuka yang tenang dan bersih.',
        'Sinkronisasi 100% Keterhubungan Grafik Pengetahuan: Menghubungkan node grafik secara komprehensif dengan menyelaraskan deteksi backlink dua arah, pengenalan judul bersih (emoji-stripped), dan tautan berkas sehingga catatan yang saling tertaut di backlink terjamin terhubung di grafik.',
        'Penyederhanaan Header Modal Grafik Pengetahuan: Menyederhanakan bilah header grafik pengetahuan menjadi minimalis dan bersih tanpa lencana/badge kotak yang membuat teks terpotong di layar ponsel.',
        'Navigasi Keyboard & Auto-Scroll Saran WikiLink [[...]: Tombol panah bawah dan atas pada dropdown saran WikiLink [[ kini otomatis menggulir (auto-scroll) wadah daftar secara instan dan akurat di editor WYSIWYG maupun Markdown.',
        'Penyatuan Tombol Buat Baru Mode Ponsel ke FAB (Floating Action Button): Menghilangkan duplikasi tombol "Baru" pada bilah header seluler dan memusatkan seluruh aksi pembuatan catatan ke Floating Action Button (FAB) di sudut kanan bawah.',
        'Tombol Tunggal Switch Edit/Pratinjau Mobile & Proteksi Read-Only: Mengganti switch toggle mobile dengan satu tombol dinamis hemat ruang. Saat mode Pratinjau aktif, editor terkunci sepenuhnya untuk mencegah perubahan catatan yang tidak disengaja.',
        'Header Catatan Kompak di Tablet: Memadatkan judul catatan, tombol grafik, dan tombol papan kanban agar ringkas dan tidak memenuhi layar atau terpotong di batas kanan layar tablet.',
      ],
      en: [
        'Comprehensive Light Theme Contrast Polish: Guaranteed high contrast (WCAG AA) across all primary action buttons (Apply, Save Settings, Publish, Generate Code, Sync, and active tabs) with crisp white text over solid fills and clean readable inputs.',
        'Elegant Borderless Note & Kanban Header Chips: Eliminated rigid boxy borders on notebook dropdowns and tag selectors in both the note header and Kanban filter bar, replacing them with refined, borderless text chips.',
        'Kanban Quick Task Creator Contrast Fix: Overhauled the inline card addition box in Kanban columns for light mode with a clean white background, high-contrast readable input, visible Cancel button, and solid crisp Add button.',
        'Light Theme Support for Bullet & Numbering Library: Full light mode styling for the list style popover with high-contrast choice cards, crisp dark typography, clear format badges, and accessible customization options.',
        'Zero-Pill Discipline & UI De-cluttering: Eliminated gratuitous pill capsules on note counters and shortcuts, and removed redundant "PWA Installed" status pills from Settings and Sidebar for a quiet, distraction-free interface.',
        '100% Knowledge Graph Backlink Parity: Synchronized bidirectional backlink detection with the knowledge graph engine, ensuring every note connected via backlinks is accurately mirrored with an edge line in the graph.',
        'Streamlined Graph View Modal Header: Replaced bulky badge boxes in the graph header with clean, quiet typography that never clips or overflows on mobile screens.',
        'Instant Auto-Scroll for WikiLink [[ Keyboard Suggestions: Arrow-down and arrow-up keys in the [[ autocomplete dropdown now directly and accurately scroll the suggestions container in both WYSIWYG and Markdown editors.',
        'Consolidated Mobile Creation Controls into Single FAB: Eliminated duplicate "New" header button on mobile, channeling all creation options into the Floating Action Button.',
        'Single Dynamic Mobile Edit/Preview Button & Strict Read-Only Mode: Replaced bulky switches with a single responsive button and enforced strict read-only lock in Preview mode.',
        'Compact Tablet Note Header: Compacted titles and header action buttons to eliminate horizontal overflow on tablet viewports.',
      ],
    },
  },
  {
    version: '1.2.0',
    date: '2026-10-25',
    title: {
      id: 'Pembaruan v1.2.0: Papan Kanban Multi-Proyek, Publikasi Web Klien & Menu Kontekstual Lengkap',
      en: 'v1.2.0 Update: Multi-Project Kanban Boards, Live Client Web Publication & Context Menus',
    },
    highlights: {
      id: [
        'Papan Kanban Multi-Proyek Spesifik: Pengguna dapat membuat lebih dari 1 papan Kanban mandiri untuk masing-masing proyek atau klien di dalam buku catatan (notebook) manapun, layaknya membuat catatan biasa.',
        'Publikasi Web Langsung untuk Klien (Client Live Project Progress View): Papan Kanban proyek kini dapat dipublikasikan ke web melalui Google Apps Script (GAS). Klien dapat membuka tautan publik untuk memantau progres pengerjaan proyek secara langsung (Live Progress Dashboard, 4 kolom alur kerja, checklist deliverable, prioritas, dan tenggat waktu) atau beralih ke format laporan teks dokumen.',
        'Editor Papan Kanban Interaktif & Drag-and-Drop: 4 kolom alur kerja industri (Rencana & Ide, Akan Dikerjakan, Sedang Dikerjakan, dan Selesai) dengan geser-dan-lepas halus, modal rincian kartu tugas, pemilih prioritas (Mendesak, Tinggi, Sedang, Rendah), tenggat waktu, dan checklist sub-tugas dinamis.',
        'Konversi Catatan Dua Arah Otomatis: Ubah catatan biasa menjadi papan Kanban kapan saja dengan tombol "Papan Kanban", atau sebaliknya. Data kanban otomatis disinkronkan dua arah ke format teks Markdown rapi.',
        'Badge & Filter Kanban di Daftar Catatan: Setiap papan proyek ditandai dengan badge khusus "KANBAN" dan meteran persentase penyelesaian tugas mini. Tab filter "Kanban" memungkinkan menyaring seluruh papan proyek dalam sekejap.',
        'Menu Kontekstual Klik-Kanan Menyeluruh (Editor, Daftar Catatan, & Folder): Navigasi super responsif dan intuitif dengan klik-kanan di area editor teks (operasi clipboard, format teks, struktur judul, to-do list, tabel, tanggal/waktu, dan alat pro), pada item daftar catatan (buka, buka split-screen, bintang, pin, duplikasi, pindah folder, ekspor, dan hapus), serta pada hierarki buku catatan di bilah sisi (buka, buat catatan/to-do baru, buat papan kanban baru, buat sub-folder, ganti nama, ekspor ZIP, dan hapus). Dilengkapi deteksi tepi layar otomatis agar menu tidak pernah terpotong.',
      ],
      en: [
        'Multi-Project Dedicated Kanban Boards: Users can create multiple independent Kanban boards for specific projects and clients within any notebook, just like standard notes.',
        'Live Client Web Publication (Client Project Progress View): Project boards can be published directly to the web via Google Apps Script (GAS). Clients can open a shareable link to monitor project milestones in real-time with an interactive progress dashboard, 4 workflow columns, task checklists, priorities, and deadlines.',
        'Interactive Drag-and-Drop Kanban Editor: 4 industry-standard columns (Backlog, To Do, In Progress, Done) with smooth drag-and-drop, card detail modals, priority tags (Urgent, High, Medium, Low), due date pickers, and dynamic sub-task checklists.',
        'Bi-Directional Note & Board Conversion: Seamlessly toggle any note into an interactive Kanban board and back with automatic bi-directional Markdown synchronization.',
        'Kanban Badges & Filter in Notes List: Dedicated "KANBAN" badge and mini completion percentage meters on note list cards, with a fast "Kanban" filter pill for quick access.',
        'Universal Contextual Right-Click Menus (Editor, Notes List, & Notebooks): Super intuitive right-click menus for the note editor (clipboard, formatting, headings, checklists, tables, timestamps, pro tools), notes list items (open, split view, star, pin, duplicate, move to notebook, export, delete), and sidebar notebook tree (open, create note/to-do/kanban, new sub-notebook, rename, export ZIP, delete) with smart viewport edge detection.',
      ],
    },
  },
  {
    version: '1.1.0',
    date: '2026-10-23',
    title: {
      id: 'Pembaruan v1.1.0: Tombol Salin Markdown Sosmed, Sinkronisasi GAS, Split-Screen, OCR & Fitur Unggulan Rilis GitHub',
      en: 'v1.1.0 Milestone Release: Social Markdown Copy, GAS Sync, Dual Editor, Client OCR & Pre-Push Audit',
    },
    highlights: {
      id: [
        'Perbaikan Sinkronisasi yang Menyertakan Google Apps Script (GAS): Konfigurasi URL skrip webapp dan nama penulis GAS kini otomatis disertakan dalam kode pairing cepat. Metadata status publikasi catatan (published_info) juga terserialisasi dan terbawa utuh saat sinkronisasi cloud antar-perangkat, sehingga pengguna tidak perlu menginput ulang skrip di perangkat lain dan perubahan catatan terpublikasi langsung tersinkronkan otomatis.',
        'Dukungan Daftar Bertingkat (Multi-Level Ordered & Unordered List): Penambahan fitur indentasi bertingkat untuk daftar poin (bulleted) dan daftar bernomor (numbered) baik di editor WYSIWYG maupun Markdown dengan tombol toolbar serta pintasan keyboard Tab / Shift+Tab dan Ctrl+] / Ctrl+[, menciptakan tata letak outline dokumen yang rapi dan terstruktur.',
        'Tombol Kode Pairing Kompak (1 Baris Rapi Anti-Wrap): Menata tombol Buat Kode Pairing, Salin, Segarkan, dan Terapkan ke dalam layout horizontal 1 baris yang padat dan simetris, menjamin tidak ada pembungkusan baris (wrap) pada layar sempit maupun perangkat ponsel.',
        'Pintasan Keyboard Sinkronisasi Cepat (Ctrl+S / Cmd+S): Menjadikan Ctrl+S sebagai pintasan sinkronisasi dua arah instan, mencegah munculnya jendela dialog unduh halaman peramban dan memberikan konfirmasi visual langsung di bilah status.',
        'Jurnal Harian Otomatis (Daily Notes & Mini Calendar): Pembuatan catatan jurnal harian instan dengan pintasan Alt+D dan navigasi riwayat harian melalui modal kalender mini interaktif.',
        'Pencarian Lanjutan Beroperator (Advanced Search Syntax): Dukungan operator pencarian fleksibel seperti tag:, notebook:, is:todo, is:completed, is:starred, is:pinned, dan type: langsung dari kotak pencarian dan Command Palette (Ctrl+K).',
        'Layar Belah Multi-Catatan (Side-by-Side Dual Editor): Mode editor ganda berdampingan (DualNoteEditor) yang memungkinkan membuka dan menyunting dua catatan yang berbeda secara bersamaan untuk membandingkan referensi atau menerjemahkan catatan.',
        'Flashcard & Pengulangan Berjarak (Spaced Repetition / SRS): Sistem kartu belajar interaktif terintegrasi berbasis algoritma pengulangan bertahap (SuperMemo SM-2) langsung dari materi catatan untuk akselerasi belajar mandiri.',
        'Ekstraksi Teks Gambar Lokal (Client-Side OCR via Tesseract.js): Pindai dan ekstrak teks dari gambar atau dokumen foto langsung di peramban secara 100% lokal dan offline tanpa mengirim gambar ke server luar demi privasi mutlak.',
        'Tombol Salin Seluruh Catatan dalam Format Markdown untuk Media Sosial: Menambahkan tombol salin instan di bilah alat editor desktop, mobile ribbon, top bar seluler, dan menu opsi catatan. Catatan yang dibuat menggunakan editor Teks Kaya (WYSIWYG) otomatis dikonversi ke format Markdown bersih berawalkan judul (# Judul) sehingga langsung terformat rapi saat ditempel di WhatsApp, Telegram, Discord, X, LinkedIn, Facebook.',
        'Tombol Sinkronisasi Kompak (Anti-Wrap): Label teks tombol sinkronisasi saat aktif dibuat ringkas ("Sinkron...") dengan perlindungan anti-wrap (whitespace-nowrap) dan penyembunyian sementara label pintasan keyboard saat proses sinkronisasi berlangsung agar tombol tidak pernah terpecah menjadi dua baris.',
        'Indikator Umpan Balik Visual Cepat & Notifikasi Toast: Tombol salin menyajikan animasi umpan balik centang hijau "Tersalin!" serta notifikasi pop-up toast non-intrusif di layar.',
      ],
      en: [
        'Sync Engine Enhanced with Google Apps Script (GAS) Persistence: Pairing codes now carry GAS Web App URLs and author credentials, and note publication metadata (published_info) is fully serialized and synchronized across devices, eliminating the need to re-enter scripts on secondary devices and keeping web notes automatically up-to-date.',
        'Multi-Level Ordered & Unordered Lists: Full hierarchical indentation support for bulleted and numbered lists in both WYSIWYG and Markdown modes via toolbar buttons and Tab / Shift+Tab or Ctrl+] / Ctrl+[ shortcuts, enabling organized nested outlines.',
        'Compact 1-Row Pairing Code UI (Anti-Wrap): Unified generate, copy, refresh, and apply controls into a single streamlined horizontal row, eliminating line breaks across tight screens and mobile viewports.',
        'Fast Cloud Sync Keyboard Shortcut (Ctrl+S / Cmd+S): Pressing Ctrl+S instantly triggers two-way cloud sync, suppressing native browser save dialogs with immediate visual feedback in the status bar.',
        'Automated Daily Notes & Mini Calendar: Instant daily journaling with Alt+D shortcut, structured date-based notes, and an interactive mini calendar modal for historical navigation.',
        'Advanced Search Syntax & Query Operators: Powerful filtering with operators like tag:, notebook:, is:todo, is:completed, is:starred, is:pinned, and type: available in search bar and Command Palette (Ctrl+K).',
        'Side-by-Side Dual Note Editor (Split Screen): Multi-tasking split view allowing simultaneous editing and cross-referencing of two independent notes on a single screen.',
        'Interactive Flashcards & Spaced Repetition (SRS): Built-in study card system powered by the SM-2 spaced repetition algorithm directly within your knowledge base.',
        'Client-Side Optical Character Recognition (OCR): Offline, private image-to-text extraction powered by Tesseract.js directly inside your browser without uploading data to external servers.',
        'One-Click Copy Entire Note as Markdown for Social Media: Dedicated instant copy button across desktop editor toolbar, mobile ribbon, mobile top bar, and note dropdown menu. Automatically converts rich text (WYSIWYG) to clean Markdown prefixed with # Title, ensuring clean formatting when pasted into WhatsApp, Telegram, Discord, X, and LinkedIn.',
        'Compact Anti-Wrap Sync Button: Streamlined active sync text label ("Syncing...") with strict whitespace-nowrap guarantees and temporary shortcut suppression during sync, preventing button text from wrapping into two lines across sidebars and toolbars.',
        'Instant Visual Confirmation & Toast: Copy action triggers a snappy green checkmark "Copied!" feedback badge alongside a sleek floating toast notification.',
      ],
    },
  },
  {
    version: '1.0.3',
    date: '2026-10-18',
    title: {
      id: 'Pembaruan v1.0.3: UI Kode Pairing Ringkas 1 Baris, Pintasan Sinkronisasi Cepat (Ctrl+S) & Audit Sinkronisasi',
      en: 'v1.0.3 Update: Compact 1-Row Pairing UI, Fast Sync Shortcut (Ctrl+S) & Sync Engine Audit',
    },
    highlights: {
      id: [
        'UI Kode Pairing Ringkas 1 Baris (Anti-Wrap): Menata tombol Buat Kode Pairing, Salin, Segarkan, dan Terapkan ke dalam layout horizontal 1 baris yang padat dan simetris, menjamin tidak ada pembungkusan baris (wrap) pada layar sempit.',
        'Pintasan Keyboard Sinkronisasi Cepat (Ctrl+S / Cmd+S): Menjadikan Ctrl+S sebagai pintasan sinkronisasi dua arah instan, mencegah munculnya jendela dialog unduh halaman peramban dan memberikan konfirmasi visual langsung di bilah status.',
        'Referensi Pintasan Keyboard di Tab Tentang: Menampilkan daftar pintasan penting (Ctrl+S, Ctrl+K, Ctrl+N, Ctrl+T, Ctrl+G, Alt+D, Ctrl+Shift+H, Ctrl+P) secara jelas di menu Setelan.',
        'Audit Rekonsiliasi Sinkronisasi & Penanganan Penghapusan: Penyelarasan siklus hidup item catatan dan buku catatan agar penghapusan lokal tidak memunculkan kembali (resurrect) folder dari penyimpanan cloud.',
      ],
      en: [
        'Compact 1-Row Pairing Code UI (Anti-Wrap): Refactored generate, copy, refresh, and apply controls into a single streamlined horizontal row, eliminating awkward button wrapping across compact screens.',
        'Fast Sync Shortcut (Ctrl+S / Cmd+S): Configured Ctrl+S to trigger instant two-way cloud sync, suppressing browser save dialogs and displaying live progress in the status bar.',
        'Key Shortcuts Reference in About Tab: Added an elegant quick-reference table for essential keyboard shortcuts in Application Settings and Command Palette (Ctrl+K).',
        'Sync Engine Audit & Tombstone Persistence: Reinforced deletion tombstones to strictly ensure locally deleted notebooks and notes are never resurrected during remote reconciliation.',
      ],
    },
  },
  {
    version: '1.0.2',
    date: '2026-10-14',
    title: {
      id: 'Pembaruan v1.0.2: Tampilan Publikasi Web Sempurna, Tanggal Publikasi, Penamaan Folder Sinkron & Build Cloudflare',
      en: 'v1.0.2 Update: Flawless Web Reader, Publication Date, Folder Sync Naming & Cloudflare CI Fix',
    },
    highlights: {
      id: [
        'Render Teks Publikasi Sempurna: Teks HTML maupun Markdown baik dari editor WYSIWYG maupun editor Markdown kini dirender secara kaya dan akurat dengan format paragraf, tabel, kutipan, dan gaya teks utuh.',
        'Penanggalan Publikasi Eksplisit: Mengganti teks "Tersimpan" di sisi kanan hasil publikasi menjadi Tanggal Publikasi resmi yang informatif.',
        'Penamaan Folder Mengikuti Perangkat Utama: Memperbaiki sinkronisasi agar nama buku catatan/folder dari perangkat induk tidak berubah menjadi "Folder Sinkron", melainkan mempertahankan nama asli dari perangkat utama secara konsisten.',
        'Perbaikan Pengguliran (Scroll) Halaman: Membuka kunci batasan overflow halaman sehingga seluruh isi catatan dapat di-scroll ke bawah sampai tuntas tanpa terpotong di peramban ponsel maupun desktop.',
        'Penguatan Keamanan Publikasi (Security Hardening): Menghilangkan tautan langsung ke endpoint sumber Google Apps Script (GAS) dan skrip mentah untuk melindungi privasi URL Google Sheets pemilik.',
        'Pembersihan Antarmuka Pembaca: Menghilangkan badge/pill "Catatan Publik" dan "?k=cipher" untuk menyajikan ruang membaca yang bersih, minimalis, dan elegan.',
        'Penyelarasan Build Cloudflare Pages: Memperbarui package-lock.json agar perintah "npm ci" berjalan mulus tanpa kegagalan paket hilang pada pipeline Cloudflare.',
      ],
      en: [
        'Flawless Web Reader Rendering: Rich HTML and Markdown from both WYSIWYG and Markdown editor modes now render with full typographical accuracy, styled tables, blockquotes, and lists.',
        'Explicit Publication Date: Replaced "Tersimpan" on the right side of publication with the official formatted Publication Date.',
        'Notebook Naming Follows Primary Device: Fixed sync folder reconciliation so folders never get renamed to "Folder Sinkron", faithfully preserving the folder titles from the master device.',
        'Smooth Vertical Scrolling: Unlocked page overflow constraints, enabling readers to effortlessly scroll long notes all the way to the bottom on both mobile and desktop screens.',
        'Publishing Security Hardening: Completely removed raw Google Apps Script (GAS) source links to safeguard owner deployment URLs and Google Sheets storage.',
        'Clean & Minimalist Reader Interface: Removed redundant "Catatan Publik" and "?k=cipher" badge pills for an uncluttered, reading-focused presentation.',
        'Cloudflare Pages CI/CD Alignment: Synchronized package-lock.json with package.json so "npm ci" completes reliably without missing package errors on automated deployments.',
      ],
    },
  },
  {
    version: '1.0.1',
    date: '2026-10-14',
    title: {
      id: 'Pembaruan v1.0.1: Perbaikan Ekspor PDF, UI Pairing, Layer Menu & Sinkronisasi Lintas Perangkat',
      en: 'v1.0.1 Update: PDF Export Polish, Pairing UI, Action Menu Layer & Robust Cross-Device Sync',
    },
    highlights: {
      id: [
        'Ekspor PDF Lebih Bersih: Menghilangkan kredit duplikat/redundant di footer halaman PDF, menjaga atribusi rapi dan elegan.',
        'Penyempurnaan UI Kode Pairing: Menata ulang tombol aksi ("Salin Kode Pairing" & "Segarkan") tepat di bawah field kode agar tidak terdorong keluar kartu modal pada resolusi sempit.',
        'Peningkatan Layer Dropdown Catatan: Menaikkan z-index/layer dropdown aksi catatan (z-50) serta menambahkan penutup otomatis saat klik di luar area atau menekan tombol Escape agar menu tidak tertutup catatan di bawahnya.',
        'Sistem Sinkronisasi Lintas Perangkat (Multi-Device Sync): Rekonsiliasi sinkronisasi dua arah yang tangguh terhadap clock-skew, memastikan catatan baru dan editan dari perangkat utama langsung tersinkron dan tampil di perangkat kedua.',
        'Auto-Sync Otomatis: Sinkronisasi otomatis saat catatan dibuat, diedit (debounced), dihapus, serta saat aplikasi/tab kembali dibuka (visibility change).',
        'Integritas Data Catatan Pengguna: Mencegah penimpaan catatan oleh pembersih preset bawaan dan menyajikan laporan galat (error reporting) yang transparan jika koneksi cloud terkendala.',
      ],
      en: [
        'Cleaner PDF Export: Eliminated duplicate/redundant credits in PDF page footers, keeping document attribution neat and elegant.',
        'Pairing Code UI Polish: Repositioned action buttons ("Copy Pairing Code" & "Refresh") directly below the input field to prevent overflow outside modal cards on compact displays.',
        'Elevated Action Menu Layer: Raised note action dropdown layer (z-50) and added global click-outside and Escape key dismissal to avoid overlapping note items below.',
        'Robust Cross-Device Sync: Re-engineered two-way synchronization reconciliation to handle clock-skew differences, guaranteeing new notes and edits from the primary device promptly sync and display on the second device.',
        'Automatic Background Sync: Debounced auto-sync when creating, modifying, duplicating, or trashing notes, as well as upon tab focus / app reopen.',
        'Data Integrity & Error Transparency: Shielded user notes from preset sanitation overrides and enabled transparent error reporting for cloud connectivity issues.',
      ],
    },
  },
  {
    version: '1.0.0',
    date: '2026-10-07',
    title: {
      id: 'Rilis Perdana Qalam Note: Local-First, Bidi Editor & E2EE Vault',
      en: 'Initial Release: Local-First, Bidirectional Editor & E2EE Vault',
    },
    highlights: {
      id: [
        'Arsitektur Local-First (Dexie.js / IndexedDB): Penyimpanan data lokal super cepat, instan, dan mandiri tanpa ketergantungan server eksternal.',
        'Editor Teks Dua Arah (Bidi LTR & RTL): Format penulisan aksara Arab, Ibrani, dan Latin yang mulus dengan tombol arah per blok, rendering Markdown, matematika KaTeX ($E=mc^2$), dan diagram alur Mermaid.js.',
        'Privasi & Enkripsi End-to-End (E2EE): Proteksi data sisi klien dengan cipher Web Crypto AES-GCM 256-bit dan derivasi kunci PBKDF2 100.000 iterasi.',
        'Sinkronisasi Multi-Layanan & Pairing Code: Hubungkan WebDAV (Nextcloud, NAS), Dropbox (OAuth 2.0 PKCE & Token), serta sinkronisasi instan antar-perangkat via Kode Pairing.',
        'Publikasi Web Tanpa Server: Terbitkan catatan ke web secara instan menggunakan Google Apps Script (GAS) dan Google Sheets dengan URL ringkas terenkripsi.',
        'Fitur Kreatif & Pengorganisasian: Perekam memo suara, kanvas sketsa coretan tangan, riwayat versi otomatis (Time Machine Snapshot), tag bersarang, serta visualisasi Grafik Pengetahuan 2D (WikiLinks [[...]]).',
        'Ekspor Multi-Format Komprehensif: Unduh catatan dalam format Markdown (.md), HTML, Microsoft Word (.docx), PDF berformat rapi, dan arsip ZIP.',
        '100% Siap Luring (PWA Offline-First): Dukungan Service Worker caching penuh dan kemampuan pasang ke layar utama desktop dan ponsel.',
        'Lisensi Resmi GNU General Public License v3.0 (GNU GPL v3): Jaminan 100% kebebasan perangkat lunak dan kedaulatan data pengguna tanpa telemetri atau pelacak.',
      ],
      en: [
        'Local-First Architecture (Dexie.js / IndexedDB): Blazing-fast, client-side data persistence with zero external backend dependency.',
        'Bidirectional (Bidi LTR & RTL) Editor: Seamless writing for Arabic, Hebrew, and Latin scripts with block-level direction controls, Markdown rendering, KaTeX math ($E=mc^2$), and Mermaid.js diagrams.',
        'Privacy & End-to-End Encryption (E2EE): Robust client-side protection powered by Web Crypto AES-GCM 256-bit and PBKDF2 (100,000 iterations).',
        'Multi-Cloud Sync & Device Pairing Code: Connect WebDAV (Nextcloud, NAS), Dropbox (OAuth 2.0 PKCE & Token), plus instant cross-device pairing codes.',
        'Serverless Web Publishing: Publish notes directly to the web using Google Apps Script (GAS) and Google Sheets with compact encrypted links.',
        'Creative & Organisation Tools: Audio voice memos, freehand sketch canvas, automatic version history (Time Machine Snapshot), nested tags, and 2D Knowledge Graph (WikiLinks [[...]]).',
        'Comprehensive Multi-Format Export: Export notes to Markdown (.md), HTML, Microsoft Word (.docx), clean printable PDF, and folder ZIP archives.',
        '100% Offline-Ready (PWA Offline-First): Full Service Worker caching and installability to desktop and mobile home screens.',
        'Official GNU General Public License v3.0 (GNU GPL v3): Guaranteed user software freedom, absolute data sovereignty, and zero telemetry.',
      ],
    },
  },
];
