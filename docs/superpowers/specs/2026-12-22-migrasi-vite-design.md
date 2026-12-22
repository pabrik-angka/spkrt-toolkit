# Spec: Migrasi SPKRT Toolkit ke Vite + React

Status: DRAF, menunggu persetujuan user.

## Maksud
Mengganti stack Zero Build (D-001) dengan Vite + React agar UI lebih rapi, siap untuk dashboard, dan kode
tertata (DDD-Lite, SRP, DRY, KISS). Petugas memakai aplikasi mulai Januari 2027, jadi `main` harus tetap
bisa dipakai selama migrasi.

## Tujuan
- Semua perilaku yang ada di `main` pada titik pindah tetap ada: Cari Kode (termasuk suara dan Pilih manual),
  Scan Dokumen, Dokumen S, tema terang/gelap, offline, update aplikasi.
- Data di HP petugas tidak hilang dan tidak perlu diisi ulang.

## Bukan tujuan
- Dashboard dan Kokonut UI (dikerjakan nanti; folder belum dibuat).
- Router, state manager, fitur baru, ganti skema database atau pipeline data.
- Mengubah ke TypeScript skrip alat di `tools/` (Python dan `.mjs`) dan skenario `tests/browser/*.mjs`.

## Sudah diputuskan user
- Full TypeScript untuk `src/` dan tes unit.
- Vite; ReUI dan shadcn/ui sebagai komponen; Kokonut UI hanya untuk animasi dashboard (nanti); DaisyUI dilepas.
- `src/components/` berisi `ui/`, `common/`, `kokonutui/` (nanti).
- Opsi A: build ke `dist/`, deploy lewat GitHub Actions. Hasil build tidak di-commit.

## Pendekatan yang dipertimbangkan
1. Pindah sekaligus di `main`. Cepat, tetapi aplikasi lapangan rusak selama proses. Ditolak.
2. Branch `migrasi-vite`: logika murni dipindah apa adanya, hanya UI ditulis ulang. **Dipilih.**
3. Jalan berdampingan per fitur di `main`. Dua set CSS (DaisyUI dan shadcn) bertabrakan dan dua service
   worker harus dirawat. Ditolak.

## Struktur
```
index.html  vite.config.ts  components.json  tsconfig.json  package.json
public/     assets/icons/  data/ (master-komoditas.sqlite, hierarchy.json)  rules/  manifest.json
src/
  main.tsx  app/  styles/index.css  pwa/sw.ts
  features/{search,scan,lembar}/{domain,data,ui}/  + index.ts per fitur
  components/ui/  components/common/
  services/{db,sync,gemini,app-update}/
  lib/
tests/   tools/   data/mapping_halaman.json   doc/ docs/ .memory/ .agents/ .rules/
```

## Aturan lapisan
- Arah impor: `app` -> `features` -> `components`/`services` -> `lib`. Tidak boleh naik.
- Fitur tidak mengimpor fitur lain; kebutuhan silang disambung di `app/` (contoh: Pilih manual).
- `app/` hanya mengimpor fitur lewat `features/<nama>/index.ts`.
- `.tsx` hanya untuk berkas berisi JSX (`main.tsx`, `app/`, `components/`, `features/*/ui/`). Logika dan tes
  tetap `.ts`: Node 22.20 tidak bisa menjalankan `.tsx`, jadi `node --test` akan gagal.
- Aturan lapisan ditegakkan `tests/test_architecture.test.ts` (tanpa ESLint) dan CI, bukan hanya dokumen (D-060).
- `domain/`, `lib/`, `services/` tanpa React dan memakai impor relatif berakhiran `.ts`, supaya tetap bisa
  diuji dengan `node --test` tanpa bundler.
- ReUI dan shadcn masuk `components/ui/`; `components/common/` untuk komponen buatan sendiri lintas fitur.

## TypeScript
- `strict`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `resolveJsonModule`.
- Tanpa `enum`, `namespace`, atau parameter property: Node 22.20 hanya membuang tipe, tidak mengompilasi.
- Vite tidak memeriksa tipe, jadi `tsc --noEmit` adalah gerbang wajib (tiap task dan CI).
- Tanpa `any` baru dan `@ts-ignore`. Tipe inti tiap fitur di `domain/types.ts`.
- Data dari luar (Gemini, localStorage, IndexedDB, impor JSON) bertipe `unknown` sampai divalidasi.

## Versi aplikasi
Versi terpasang ditanam saat build (`__APP_VERSION__` = tag Release), bukan hanya disimpan di HP. Tanpa ini,
worker baru yang sudah aktif sendiri (aplikasi ditutup lalu dibuka) membuat label "versi tersedia" menetap
dan tombol update selalu gagal. Build tanpa tag memakai perilaku lama.

## Urutan komponen
ReUI bila ada yang cocok, kalau tidak shadcn/ui. Kokonut UI hanya saat dashboard dikerjakan.

## Kompatibilitas yang wajib dijaga
- IndexedDB `spkrt-lembar`; Cache `spkrt-data-v1`; OPFS `/spkrt-sahpool`.
- localStorage: `spkrt-theme` (nilai `corporate`/`sunset`), `spkrt-gemini-key`, `spkrt-scan-draft`,
  `spkrt-lembar-rt:*`, `spkrt-app-version`, `spkrt-release-check`, `spkrt-voice-info`.
- URL service worker tetap `sw.js` di akar situs; pesan `skip-waiting` tetap didukung.
- Atribut `data-role` dipertahankan agar skenario browser bisa dipakai ulang.

## Keputusan teknis Planner (boleh dikoreksi user)
- `components.json` `"tsx": true`, primitif Base UI (`base-nova`, default shadcn sejak Juli 2026), Tailwind CSS 4.
  Base UI dan Radix tidak dicampur; contoh berbasis `asChild` diubah ke prop `render`.
- `base: './'`, sehingga jalan di subpath GitHub Pages dan di server uji tanpa konfigurasi berbeda.
- Service worker tulisan sendiri (`src/pwa/sw.js`), daftar precache disuntik `vite-plugin-pwa`
  (`injectManifest`). `./data/**` tetap tidak dicegat (D-018 butir 8). Tanpa `skipWaiting` otomatis.
- sqlite-wasm tetap dari CDN ter-pin (tidak diubah dalam migrasi ini).
- Tes unit tetap `node --test`; tanpa Vitest.
- Kerja di branch dilakukan pada salinan DI LUAR Google Drive (`node_modules` memicu kunci dan `EPERM`).

## Diputuskan user (2026-12-22)
- Deploy tiap push ke `main` (juga `release: published` dan `workflow_dispatch`). Versi ditanam dari tag terakhir.
- Migrasi dimulai sekarang, Cari Kode lebih dulu. T-039 s/d T-047 dan T-049 sesudah migrasi.

## Risiko
- UI ditulis ulang: skenario browser yang memeriksa kelas DaisyUI harus ditulis ulang.
- Komponen ReUI varian Base UI dan impor CDN di worker belum dibuktikan; diuji di Task 1.
- Rollback: kembalikan sumber Pages ke "Deploy from a branch" (`main` lama); HP menerima `sw.js` lama.

## Selesai bila
Semua tes unit, Python, dan skenario browser lulus terhadap `dist/`; HP yang sudah memasang versi lama
berhasil update dan datanya utuh (uji manual user); mode pesawat tetap bisa mencari kode.
