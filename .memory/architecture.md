# Architecture

<!-- Diisi dan dijaga oleh Planner. Dibaca agent hanya jika task menyentuh struktur sistem. Jaga tetap ringkas. -->

## Gambaran Umum

SPKRT R&D adalah aplikasi web PWA static yang dibangun dengan TypeScript, Vite, dan React, lalu di-deploy ke GitHub Pages lewat GitHub Actions (D-059; `main` masih Zero Build sampai T-058). Aplikasi terdiri dari dua fitur utama: (1) **pencarian & drill-down kode komoditas** dari master data yang diimpor dari Excel ke SQLite, dengan input berupa kata kunci teks atau hasil scan kamera; (2) **validasi konsistensi kuesioner** berdasarkan rule .json yang dapat diperbarui. Data master disajikan dalam dua format: `hierarchy.json` (hierarki KELOMPOK/SUBKELOMPOK/KELAS, dimuat instan) dan `master-komoditas.sqlite` (data penuh + FTS5, dimuat lazy). Semua data diambil dari GitHub Pages saat pertama kali diakses, lalu disimpan di storage lokal perangkat (IndexedDB / Cache API / OPFS) agar bisa dipakai offline.

## Komponen

Susunan setelah migrasi (D-059).

| Komponen | Lokasi | Tanggung jawab |
| --- | --- | --- |
| Shell UI | `index.html`, `src/main.tsx`, `src/app/` | Bootstrap React, header, drawer, pemilihan panel, tema, provider layanan, registrasi SW, sambungan antar-fitur |
| Cari Kode | `src/features/search/` | Kata kunci dan suara, drill-down hierarki, ranking hasil, variasi kualitas, salin kode, mode Pilih manual |
| Scan Dokumen | `src/features/scan/` | Foto dan crop, baca tabel lewat Gemini, cocokkan kode, periksa hasil, draf |
| Dokumen S (Lembar Bantu) | `src/features/lembar/` | Data RT dan ART, aturan Blok IV.1, rekap, penyimpanan bertingkat, ekspor |
| Komponen UI | `src/components/` | `ui/` (`shadcn/ui` Base UI sebagai komponen dasar; komponen registry pelengkap hanya untuk kasus tertentu atas keputusan user + review agent, `D-073`), `common/` (buatan sendiri, mis. Cropper) |
| DB Engine | `src/services/db/` | Query builder dan Web Worker `@sqlite.org/sqlite-wasm` (`opfs-sahpool`, fallback `sqlite3_deserialize`) |
| Sync Manager | `src/services/sync/` | Unduh `hierarchy.json` dan DB master, cek `excel_sha256`, fallback offline lewat Cache API |
| Klien Gemini | `src/services/gemini/` | Permintaan baca tabel dari gambar, dipakai scan dan lembar |
| Versi dan Update | `src/services/app-update/` | Cek rilis GitHub dan terapkan update lewat service worker |
| Fungsi Bersama | `src/lib/` | Format kode, badge halaman, tema |
| Service Worker | `src/pwa/sw.ts` | Precache shell hasil build (termasuk wasm sqlite; CDN dihapus lewat `T-070`, `D-083`), offline; `./data/**` tidak dicegat |
| Data Master | `public/data/` | `master-komoditas.sqlite` dan `hierarchy.json` (level KELOMPOK/SUBKELOMPOK/KELAS) |
| Aturan JSON | `public/rules/` | Aturan konsistensi per blok (`blok-iv1.json`) |
| Manifest PWA dan Aset | `public/manifest.json`, `public/assets/` | Metadata aplikasi terpasang dan ikon |
| Pipeline Data | `tools/` | Script Python untuk parse PDF, bangun SQLite, audit data master; `webcheck` untuk uji web |
| Deploy | `.github/workflows/deploy.yml` | Typecheck, tes, build, terbit ke GitHub Pages |

## Aturan struktur (D-060)

Ditegakkan `tests/test_architecture.test.ts` dan CI: arah `app` -> `features` -> `components`/`services` -> `lib`; fitur tidak saling impor; `app` hanya lewat `index.ts` fitur; `lib`, `services`, `domain`, `data` tanpa React dan berimpor relatif `.ts`; `.tsx` hanya untuk berkas ber-JSX; tanpa `any`, `@ts-ignore`, `innerHTML`.

## Struktur Folder

Struktur setelah migrasi (D-059). `main` masih memakai susunan lama (`js/`, `pages/`, `css/`) sampai T-058.

```text
spkrt-toolkit/
  index.html                 # shell, wajib di akar
  package.json  package-lock.json
  vite.config.ts  tsconfig.json  components.json
  public/                    # disalin apa adanya ke dist/
    assets/icons/
    data/                    # master-komoditas.sqlite, hierarchy.json
    rules/                   # blok-iv1.json
    manifest.json
  src/
    main.tsx
    vite-env.d.ts
    app/                     # App, header, drawer, tema, provider; menyambung antar-fitur
    styles/index.css         # Tailwind + token mode terang/gelap (D-069)
    pwa/sw.ts                # service worker (hasil: dist/sw.js)
    features/
      search/  domain/  ui/         index.ts
      scan/    domain/  data/  ui/  index.ts
      lembar/  domain/  data/  ui/  index.ts
    components/
      ui/                    # shadcn/ui (komponen dasar, Base UI, D-073)
      common/                # buatan sendiri, dipakai lintas fitur
    services/  db/  sync/  gemini/  app-update/
    lib/                     # fungsi murni lintas fitur: kode, format, badge, tema
  tests/                     # node --test (.ts), Python, tests/browser/*.mjs
  tools/                     # pipeline data dan webcheck
  data/mapping_halaman.json  # masukan pipeline, tidak ikut terbit
  .github/workflows/deploy.yml
  .memory/  .agents/  .rules/  docs/  doc/
  dist/  node_modules/       # tidak di-commit
```

Aturan:

- Arah impor: `app` -> `features` -> `components` / `services` -> `lib`. Tidak boleh naik.
- Fitur tidak mengimpor fitur lain; kebutuhan silang disambung di `app/`.
- `domain/`, `data/`, `services/`, `lib/` tanpa React, impor relatif berakhiran `.ts`.
- Tipe inti tiap fitur di `domain/types.ts`.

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

Susunan setelah migrasi (D-059). Versi paket npm dipin exact di `package.json`.

| Dependensi | Sumber | Keterangan |
| --- | --- | --- |
| Vite, TypeScript | npm (dev) | Build ke `dist/`; `tsc --noEmit` untuk cek tipe |
| React | npm | Lapisan UI |
| Tailwind CSS 4 | npm | Styling dan token tema |
| `shadcn/ui` (Base UI) | registry, kode disalin ke `src/components/ui/` | Komponen dasar UI (`D-073`); registry pelengkap (ReUI, KokonutUI, Magic UI, dll.) hanya untuk kasus tertentu atas keputusan user + review agent |
| vite-plugin-pwa | npm (dev) | Menyuntik daftar precache ke `src/pwa/sw.ts` |
| `@sqlite.org/sqlite-wasm` | Paket npm `3.46.1-build4` ikut build (`D-083`, diterapkan `T-070`; sebelumnya CDN) | Query SQLite; `opfs-sahpool` dengan fallback `sqlite3_deserialize` |
| Gemini API | Google | Baca tabel dari foto; hanya saat online, key disimpan di perangkat |
| GitHub API dan Pages | GitHub | Cek rilis terbaru dan hosting static |

## Batasan Teknis

1. **Build wajib lulus** - `tsc --noEmit`, tes, dan `vite build` harus lulus sebelum terbit. Hasil build (`dist/`) tidak di-commit. Sampai T-058, `main` tetap Zero Build.
2. **Static only** - tidak ada backend server, tidak ada API endpoint buatan sendiri. Semua logika berjalan di browser.
3. **Offline-first** - fitur pencarian dan Lembar Bantu harus tetap berjalan setelah shell, DB, dan aturan terunduh sekali.
4. **Tidak ada secret di repo** - tidak ada API key, token, atau kredensial yang di-commit.
5. **Data master hanya diperbarui oleh Planner** melalui proses konversi Excel ke DB yang terdokumentasi sebagai keputusan (`tools/memory.mjs`); tidak diubah langsung di browser.
6. **Rule .json harus backward-compatible** - perubahan rule tidak boleh merusak rule lama tanpa versi eksplisit.
7. **Data petugas tetap** - nama IndexedDB, Cache, OPFS, kunci `spkrt-*`, dan URL `sw.js` tidak berubah.
