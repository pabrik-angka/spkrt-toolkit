# Architecture

<!-- Diisi dan dijaga oleh Planner. Dibaca agent hanya jika task menyentuh struktur sistem. Jaga tetap ringkas. -->

## Gambaran Umum

SPKRT R&D adalah aplikasi web PWA static (Zero Build) yang di-deploy di GitHub Pages. Aplikasi terdiri dari dua fitur utama: (1) **pencarian & drill-down kode komoditas** dari master data yang diimpor dari Excel ke SQLite, dengan input berupa kata kunci teks atau hasil scan kamera; (2) **validasi konsistensi kuesioner** berdasarkan rule .json yang dapat diperbarui. Data master disajikan dalam dua format: `hierarchy.json` (hierarki KELOMPOK/SUBKELOMPOK/KELAS, dimuat instan) dan `master-komoditas.sqlite` (data penuh + FTS5, dimuat lazy). Semua data diambil dari GitHub Pages saat pertama kali diakses, lalu disimpan di storage lokal perangkat (IndexedDB / Cache API / OPFS) agar bisa dipakai offline.

## Komponen

| Komponen                   | Lokasi                                                     | Tanggung jawab                                                                                                                              |
| -------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell UI                   | `index.html`, `css/app.css`, `js/app.js`                   | Layout utama, navigasi tab, bootstrap aplikasi, wrapper PWA                                                                                 |
| Halaman Pencarian          | `pages/search/` (`search.js`, `format.js`, `drilldown.js`) | Layar Search-first (Opsi A): input kata kunci + drill-down kategori, hasil tergabung komoditas/kualitas, modal variasi kualitas, salin kode |
| Scanner Kamera             | `js/scanner.js`                                            | Akses kamera via `getUserMedia`, decode teks/barcode (fase berikut; placeholder non-aktif di Jalur A)                                       |
| Halaman Validasi           | `pages/validate/`                                          | Muat rule .json, terima input data kuesioner, tampilkan rekomendasi pengecekan (Jalur B)                                                    |
| DB Engine                  | `js/db.js`, `js/db-worker.js`, `js/db-queries.js`          | Query builder + Web Worker `@sqlite.org/sqlite-wasm` (`opfs-sahpool` tanpa COOP/COEP + fallback `sqlite3_deserialize`)                      |
| Rule Engine                | `js/rules.js`                                              | Load, parse, dan evaluasi rule .json konsistensi antar-isian kuesioner (Jalur B)                                                            |
| Sync Manager               | `js/sync.js`                                               | Unduh `hierarchy.json` & DB master dari GitHub Pages, cek `excel_sha256`, fallback offline via Cache API                                    |
| Service Worker             | `sw.js`                                                    | Cache app shell, aset CDN ter-pin (`sqlite3.mjs`/`sqlite3.wasm`/DaisyUI), offline fallback                                                  |
| Data Master                | `data/master-komoditas.sqlite`                             | Database komoditas SQLite (hasil ekstraksi PDF + konversi Excel, di-host di GitHub Pages)                                                   |
| Hierarki Cache             | `data/hierarchy.json`                                      | Snapshot level KELOMPOK/SUBKELOMPOK/KELAS saja (~76,6 KB); dimuat instan saat app buka untuk drill-down awal sebelum SQLite siap            |
| Pipeline Ekstraksi & Build | `tools/`                                                   | Script offline (Python) untuk parse PDF kuesioner, generate SQLite, dan audit data master                                                   |
| Rule JSON                  | `data/rules/`                                              | File .json per jenis kuesioner berisi aturan konsistensi; dapat diperbarui mandiri tanpa rebuild (Jalur B)                                  |
| Manifest PWA & Aset        | `manifest.json`, `assets/icon.svg`                         | Metadata installable app (`start_url: "./"`, `display: "standalone"`)                                                                       |

## Struktur Folder

```text
spkrt-toolkit/
├── index.html              # Shell UI PWA (DaisyUI 5 + Tailwind 4 CDN)
├── manifest.json           # Manifest PWA (path relatif ./)
├── sw.js                   # Service Worker (cache shell + CDN ter-pin + data)
├── assets/
│   └── icon.svg            # Ikon PWA
├── css/
│   └── app.css             # Styling tambahan di atas DaisyUI
├── js/
│   ├── app.js              # Bootstrap aplikasi, tab, registrasi SW
│   ├── db-queries.js       # Pure SQL builder & FTS5 escaping
│   ├── db-worker.js        # Web Worker @sqlite.org/sqlite-wasm (opfs-sahpool / fallback memory)
│   ├── db.js               # Promise RPC client ke db-worker
│   ├── sync.js             # Sync Manager (cek excel_sha256, progress, Cache API)
│   ├── scanner.js          # [fase lanjut] Scanner kamera OCR/barcode
│   └── rules.js            # [Jalur B] Rule engine validasi
├── pages/
│   ├── search/
│   │   ├── format.js       # Formatter badge halaman (exact/fallback_kelas/derived/none)
│   │   ├── drilldown.js    # Navigator tree hierarchy.json
│   │   └── search.js       # Controller & UI Search-first + modal kualitas
│   └── validate/           # [Jalur B] UI validasi konsistensi
├── data/
│   ├── hierarchy.json
│   ├── mapping_halaman.json
│   ├── master-komoditas.sqlite
│   └── rules/              # [Jalur B]
├── tools/                  # Script Python pipeline & audit master
├── tests/                  # Unit test Python (test_*.py) & JS native node --test (test_*.test.js)
├── docs/superpowers/plans/ # Rencana implementasi
└── doc/                    # Sumber PDF/Excel & laporan audit (read-only bagi app)
```

## Skema Database (SQLite)

```sql
-- Tabel utama: 1 baris per kode unik (12 KELOMPOK + 46 SUBKELOMPOK + 131 KELAS + 3.213 KOMODITAS)
CREATE TABLE komoditas (
  id          INTEGER PRIMARY KEY,
  kode_k      TEXT NOT NULL,   -- Kode Kelompok (2 digit)
  kode_sk     TEXT NOT NULL,   -- Kode Subkelompok kumulatif (3 digit)
  kode_kl     TEXT NOT NULL,   -- Kode Kelas kumulatif (4 digit)
  kode_kom    TEXT NOT NULL UNIQUE, -- Kode 7 digit (KK+S+C+KKK); hierarki dipadatkan nol: KELOMPOK KK00000, SUBKELOMPOK KKS0000, KELAS KKSC000
  nama        TEXT NOT NULL,   -- Nama Komoditas
  level       TEXT NOT NULL,   -- KELOMPOK/SUBKELOMPOK/KELAS/KOMODITAS
  hal_lk_min  INTEGER,         -- Halaman VPKRT27-LK (awal)
  hal_lk_max  INTEGER,         -- Halaman VPKRT27-LK (akhir; sama dengan min jika 1 halaman)
  method_lk   TEXT,            -- exact / fallback_kelas / none / derived (baris hierarki)
  hal_s_min   INTEGER,         -- Halaman VPKRT27-S (awal)
  hal_s_max   INTEGER,         -- Halaman VPKRT27-S (akhir)
  method_s    TEXT             -- exact / fallback_kelas / none / derived (baris hierarki)
);
-- Halaman kosong ([] di mapping_halaman.json) disimpan NULL dengan method = none (bukan 0). Pada fallback_kelas, min/max adalah batas rentang kelas, bukan dua halaman pasti.
-- Baris KELOMPOK/SUBKELOMPOK/KELAS: method = derived. KELAS: rentang dari anak ber-method exact saja; jika tidak ada, dari semua anak yang punya halaman. SUBKELOMPOK/KELOMPOK: dari rentang anak hierarkinya. Rentang kasar, UI menampilkannya sebagai rentang.
-- PRAGMA user_version = 1.

-- Tabel variasi kualitas: 1 baris per baris Excel level KOMODITAS (40.998 baris)
CREATE TABLE kualitas (
  id           INTEGER PRIMARY KEY,
  komoditas_id INTEGER NOT NULL REFERENCES komoditas(id),
  kode_kual    TEXT,
  nama_kual    TEXT
);

CREATE INDEX idx_kual_komoditas ON kualitas(komoditas_id);

-- Query < 3 karakter (mis. kualitas "77") memakai LIKE 'q%', bukan FTS (trigram butuh >= 3 karakter)
CREATE INDEX idx_kual_nama ON kualitas(nama_kual COLLATE NOCASE);

-- Versi data & skema (juga PRAGMA user_version = versi skema)
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
-- Isi: schema_version, excel_filename, excel_sha256, mapping_sha256, build_utc, jumlah baris per tabel.
-- Sync Manager membandingkan excel_sha256 untuk menentukan versi data.

-- Index untuk drill-down query bertingkat
CREATE INDEX idx_level_k  ON komoditas(level, kode_k);
CREATE INDEX idx_level_sk ON komoditas(level, kode_k, kode_sk);
CREATE INDEX idx_level_kl ON komoditas(level, kode_k, kode_sk, kode_kl);

-- Virtual table FTS5 (content table). Tokenizer trigram ditetapkan eksplisit (D-008), tanpa fallback;
-- build gagal jika trigram tidak didukung (tersedia sejak SQLite 3.34).
CREATE VIRTUAL TABLE komoditas_fts USING fts5(
  nama,
  kode_kom,
  content = komoditas,
  content_rowid = id,
  tokenize = 'trigram'
);

-- FTS5 untuk merek/varian kualitas (mis. "118 SUPER")
CREATE VIRTUAL TABLE kualitas_fts USING fts5(
  nama_kual,
  content = kualitas,
  content_rowid = id,
  tokenize = 'trigram'
);
```

## Alur Data

```mermaid
flowchart TD
    A["User"] -->|"Buka app"| N["Drill-down View"]
    N -->|"Load instan"| HJ["hierarchy.json (KELOMPOK/SK/KELAS)"]
    HJ -->|"Render hierarki"| N
    N -->|"Drill ke KOMODITAS"| D["DB Engine (sqlite-wasm)"]

    A -->|"Ketik kata kunci"| B["Halaman Pencarian"]
    A -->|"Scan kamera"| C["Scanner Kamera"]
    C -->|"Teks hasil scan"| B
    B -->|"Query FTS5 / filter hierarki"| D
    D -->|"Hasil: kode + halaman kuesioner"| B

    A -->|"Buka validasi"| E["Halaman Validasi"]
    E -->|"Load rule"| F["Rule Engine (.json)"]
    F -->|"Rekomendasi pengecekan"| E

    G["GitHub Pages"] -->|"Unduh DB master + hierarchy.json"| H["Sync Manager"]
    G -->|"Unduh rule .json"| H
    H -->|"Simpan"| I["IndexedDB / Cache API"]
    I -->|"Serve lokal"| D
    I -->|"Serve lokal"| HJ
    I -->|"Serve lokal"| F

    J["Service Worker"] -->|"Offline cache"| A
```

## Dependensi Eksternal

| Dependensi                 | Sumber                                                     | Keterangan                                                                                         |
| -------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| DaisyUI 5 + Tailwind CSS 4 | CDN (`daisyui@5` + `@tailwindcss/browser@4`)               | Komponen UI sesuai `.agents/skills/daisyui/`; Zero Build                                           |
| `@sqlite.org/sqlite-wasm`  | CDN ESM (`@3.46.1-build4`, `sqlite3.mjs` + `sqlite3.wasm`) | Query SQLite di browser; memakai `opfs-sahpool` (tanpa COOP/COEP) + fallback `sqlite3_deserialize` |
| Tesseract.js atau ZXing-js | CDN / ES module                                            | OCR atau barcode scan dari kamera                                                                  |
| GitHub Pages               | `github.io`                                                | Hosting static; sumber DB master dan rule .json                                                    |

## Batasan Teknis

1. **Zero Build** — tidak boleh ada bundler (Webpack, Vite, Rollup, dll.) atau compile step dalam workflow normal. Semua JS adalah ES module native.
2. **Static only** — tidak ada backend server, tidak ada API endpoint buatan sendiri. Semua logika berjalan di browser.
3. **Offline-first** — fitur pencarian dan validasi harus tetap berjalan setelah DB dan rule berhasil diunduh sekali.
4. **Tidak ada secret di repo** — tidak ada API key, token, atau kredensial yang di-commit.
5. **Data master hanya diperbarui oleh Planner** melalui proses konversi Excel → DB yang terdokumentasi di `decisions.md`; tidak diubah langsung di browser.
6. **Rule .json harus backward-compatible** — perubahan rule tidak boleh membreak rule lama tanpa versi eksplisit.
