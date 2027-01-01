# Notice 2/2 (T-100) Implementation Plan

> **For agentic workers:** kerjakan task demi task menurut `.agents/roles/coder.md` (superpowers:executing-plans). Step memakai checkbox.

**Goal:** Semua pesan menetap di Pencarian, Dashboard, dan Lembar memakai pola `Notice`.

**Architecture:** Hanya mengganti tampilan pesan. Komponen `Notice` dari T-099 dipakai apa adanya; logika tidak berubah.

**Tech Stack:** TypeScript, React, Tailwind 4, shadcn/ui, lucide-react, webcheck.

**Spec:** `D-116` dan `.rules/ui.md` bagian "Pesan, error, dan peringatan".

## Global Constraints

- `level`: `error` (`role="alert"`), `warning` dan `info` (`role="status"`). Judul wajib. Aksi tinggi >= 44 px, tidak otomatis.
- Satu `Notice` per tingkat di satu tempat; `error` di atas `warning`; beberapa pesan menjadi `<ul>`.
- `data-role`, `data-state`, `aria-live`, `hidden`, dan teks isi pesan lama dipertahankan (kecuali awalan yang sudah menjadi judul boleh tetap).
- Tanpa dependensi baru. API `Notice` tidak diubah. Tombol yang butuh `disabled` atau lebih dari satu tombol diletakkan di `children`, tinggi >= 44 px.
- `className` di tempat pemakaian hanya untuk tata letak; hapus `bg-card`, `text-foreground`, dan `border-l-*` pada pesan yang dimigrasi.
- Coder tidak commit.

## Pengecualian yang diputuskan

- Kartu `s-finding` (KeteranganArt) dan `ringkasan-finding` (Ringkasan) tetap `Alert`: tanda per baris. Badge di `FindingText` mendapat ikon (`OctagonXIcon` / `TriangleAlertIcon`, `aria-hidden`); teks `Error` / `Peringatan` tetap.
- `RtConflict`: satu `Notice` per konflik, karena tiap konflik punya aksi sendiri.
- Galat isian `nav-ruta-msg` tetap `<p>` di dekat kolom, ditambah `OctagonXIcon`.
- `s-import-reason` saat "Sedang mengimpor..." tetap `<p>` (status sesaat).
- Tidak menambah tombol "Coba lagi" baru di tempat yang belum punya fungsi ulang.

## Review Focus

- `listError` dan `conflictError` bersamaan: satu Notice error berisi dua butir.
- Pengingat ekspor dan nomor bentrok bersamaan: satu Notice warning berisi dua butir.
- Notice tersembunyi (`s-list-error`, `s-rules-error`) tidak terlihat dan tidak memakan jarak.
- Banner unduh: bar progres tetap selebar teks, tidak terjepit kolom ikon.
- Mode gelap dan lebar 360 px: tombol di dalam Notice terbaca dan tanpa scroll horizontal.

---

### Task 1: Pencarian

**Files:** `src/features/search/ui/SearchPage.tsx`, `KualitasSheet.tsx`, `VoiceDialog.tsx`; test `tests/browser/search_scenario.mjs`

**Interfaces:** Consumes `Notice({ level, title, action?, children })` dari `@/components/common/Notice`.

| Tempat | Level | Judul | Aksi |
| --- | --- | --- | --- |
| sync opening | info | Menyiapkan database | (Progress di children) |
| sync downloading | info | Mengunduh database | (label MB + Progress) |
| sync offline-fallback | warning | Sedang offline | |
| sync error | warning | Pembaruan database gagal | |
| sync version-mismatch | warning | Database belum cocok | |
| `db-error` | error | Database belum bisa dibuka | `Coba lagi`, `retry-db` |
| `hierarchy-error` | warning | Daftar kategori tidak tampil | `Coba lagi`, `retry-hierarchy` |
| pencarian gagal | error | Pencarian gagal | |
| komoditas gagal | error | Daftar komoditas tidak tampil | |
| KualitasSheet galat | error | Variasi kualitas tidak tampil | |
| `voice-info-alert` | warning | Jaga data responden | |

- [ ] **Step 1:** Di `search_scenario.mjs`, perketat cek `voice-info-alert` (sekitar baris 1402) dan `db-error` (F1): judul sesuai tabel, `role` sesuai level, tombol `retry-db` >= 44 px.
- [ ] **Step 2:** `npm run build`, lalu `node tools/webcheck.mjs run tests/browser/search_scenario.mjs --root dist` → cek baru FAIL.
- [ ] **Step 3:** Migrasi tiga berkas menurut tabel.
- [ ] **Step 4:** Build ulang, jalankan lagi → exit 0.

### Task 2: Dashboard

**Files:** `src/features/dashboard/ui/DashboardPage.tsx`, `JadwalCard.tsx`

| Tempat | Level | Judul | Aksi |
| --- | --- | --- | --- |
| `listError` | error | Daftar RUTA tidak bisa dimuat | |
| `rulesError` | error | Temuan tidak tersedia | |
| jadwal gagal | error | Jadwal tidak bisa dimuat | `Coba lagi` |

- [ ] **Step 1:** Migrasi menurut tabel. Untuk jadwal, isi penjelasan: "Periksa koneksi lalu coba lagi."

### Task 3: Lembar

**Files:** `src/features/lembar/ui/Cadangan.tsx`, `ArtScan.tsx`, `KeteranganArt.tsx`, `RtConflict.tsx`, `Ringkasan.tsx`, `SaveStatus.tsx`, `TambahRutaDialog.tsx`; test `tests/browser/lembar_scenario.mjs`

| Tempat | Level | Judul |
| --- | --- | --- |
| `s-export-error` | error | Ekspor gagal |
| `s-import-reason` | warning | Impor belum bisa dipakai |
| `s-import-result` berhasil / gagal | info / error | Hasil impor / Impor gagal |
| `s-scan-privacy` | warning | Jaga data responden |
| `s-scan-error` | error | Proses scan gagal |
| "Baris lama akan diganti" | warning | Hasil lama akan hilang |
| `s-export-reminder` + `s-nomor-bentrok` (satu Notice, `data-role` pada `li`) | warning | Periksa data Anda |
| `s-list-error` + `s-conflict-error` (satu Notice, `data-role` pada `li`) | error | Data RUTA bermasalah |
| `s-rules-error` | error | Temuan tidak tersedia |
| `s-scan-draft` (tombol `s-scan-save` di children) | warning | Hasil scan belum disimpan |
| RtConflict | warning | `RT {nomor}: ada dua versi data` |
| `ringkasan-rules-error` | warning | Temuan tidak tersedia |
| `s-store-status` cadangan | warning | Tersimpan di cadangan peramban |
| `s-store-status` gagal (tiga tombol di children) | error | Data belum tersimpan |
| `s-store-status` memeriksa | info | Memeriksa penyimpanan |

Badge di dalam pesan yang dimigrasi dihapus (judul menggantikannya). Notice gabungan dirender hanya bila ada butirnya; `s-list-error` tetap ada di DOM (`hidden` saat kosong).

- [ ] **Step 1:** Di `lembar_scenario.mjs`: ubah `warningBox` (K5-K7) agar mengambil `closest('[data-slot="alert"]')`, mensyaratkan `role="status"`, judul sesuai tabel, dan kontras judul serta deskripsi >= 4,5:1 di dua tema. Ubah V12: `s-scan-draft` berjudul "Hasil scan belum disimpan" dengan border warning (bukan badge dan garis 4px).
- [ ] **Step 2:** `npm run build`, lalu `node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs --root dist` → K5, K6, K7, V12 FAIL.
- [ ] **Step 3:** Migrasi tujuh berkas menurut tabel dan pengecualian.
- [ ] **Step 4:** `npm run typecheck`, `npm test`, `npm run build`, lalu webcheck `search_scenario`, `lembar_scenario`, `pwa_scenario`, `shell_scenario`, `scan_scenario` dengan `--root dist` → semua exit 0.
