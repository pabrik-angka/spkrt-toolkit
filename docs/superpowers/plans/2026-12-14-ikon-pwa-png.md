# Ikon PWA PNG: Manifest, Link Kepala, Precache, dan Test (T-015) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lima berkas ikon di `assets/icons/` menggantikan `assets/icon.svg` sebagai ikon aplikasi: manifest memuat tiga ikon PNG, `index.html` memuat `favicon.ico` dan `apple-touch-icon`, dan semuanya masuk precache `sw.js` sehingga tersedia offline.

**Architecture:** Perubahan kecil di atas shell T-010: `manifest.json` (daftar `icons`), `index.html` (dua `<link>` kepala), `sw.js` (daftar `LOCAL_ASSETS` dan `SHELL_VERSION`), lalu `tests/test_pwa_assets.test.js` dan `tests/browser/pwa_scenario.mjs` diperbarui agar mematok kontrak baru. `assets/icon.svg` dihapus karena tidak lagi dirujuk. Tidak ada modul JS aplikasi yang berubah.

**Tech Stack:** HTML, JSON manifest, Service Worker klasik, `node --test` (pembacaan header PNG/ICO lewat `node:fs`), `node tools/webcheck.mjs run`.

**Spec:** `.memory/decisions.md` entri `D-027` (melengkapi `D-026`; mengganti `D-026` butir 6 hanya untuk daftar ikon manifest) dan `D-028` (cek offline C7 memakai teknik pemutusan request SW; G1 kembali ketat tanpa izin ikon). Baca juga `D-026` butir 2, 6, 7, 9, bagian "Uji offline service worker" di `.rules/web-testing.md`, dan plan `docs/superpowers/plans/2026-12-13-pwa-shell-offline.md` (T-010) sebagai dasar berkas yang diubah.

## Global Constraints

- Zero Build (`D-001`); path lokal relatif (`./...`) tanpa `/` di awal; `sw.js` tetap skrip klasik.
- Peran ikon (`D-027` butir 1), tanpa tawar-menawar: `icon-192.png` dan `icon-512.png` = `purpose: "any"`; `icon-maskable-512.png` = `purpose: "maskable"` (JANGAN digabung `"any maskable"` pada satu entri); `apple-touch-icon.png` = `<link rel="apple-touch-icon">`; `favicon.ico` = `<link rel="icon">`.
- Hanya lima berkas PNG/ICO di `assets/icons/` ini yang boleh berwarna di luar token tema (`D-027` butir 2). Berkas `camera.png` dan `search.png` di folder yang sama tetap ikon UI (`D-022`, `D-023`) dan tidak disentuh.
- `SHELL_VERSION` di `sw.js` naik dari `"v1"` ke `"v2"` (daftar precache berubah, `D-026` butir 2).
- Berkas ikon tidak diubah, diganti nama, atau diolah ulang; Coder hanya membacanya, tetapi kelimanya (masih untracked) ikut di-stage di Step 11 (`D-029` butir 5).
- G1 mengikuti `D-029`: opsi B lebih dulu (Step 3a), fallback opsi A sempit bila 30 run belum semuanya hijau; G1 tidak pernah dilonggarkan di luar yang `D-029` izinkan dan `tools/` tidak diubah.
- `js/`, `pages/`, `css/app.css`, `data/`, `tools/`, `doc/` tidak berubah. Berkas ada diubah hanya dengan `edit_file` atau `apply_patch`. Hanya Reviewer yang commit (stage saja).
- Bila teks akhir berkas T-010 menyimpang dari kutipan jangkar di plan ini (hasil ruling T-010), ikuti maksud plan, sesuaikan jangkar, dan catat sebagai ruling di handoff.

## Review Focus

- **Ukuran dalam manifest tidak sama dengan piksel asli:** Chrome mengabaikan atau memperingatkan ikon yang dilebih-lebihkan. Harapan: `sizes` tiap entri sama dengan dimensi header PNG-nya — dipatok test 1 dan 12.
- **Ikon tidak ikut precache:** peluncur atau reload offline kehilangan ikon. Harapan: kelima berkas ada di `install()` dan terlayani saat offline — dipatok test 3 dan cek B2, serta C7 yang berjalan selagi request SW diputus (`D-028`), sehingga tidak lulus hampa.
- **Toleransi ikon di G1 menutupi regresi:** izin `ERR_ABORTED` dan pesan galat ikon manifest dari T-010 hanya sah untuk `icon.svg`. Harapan: sesudah SVG dihapus, G1 mensyaratkan nol sinyal ikon dan pengecualian `/favicon.ico` hanya untuk jalur akar persis — dipatok G1 (ubah, Step 3).
- **Shell lama bertahan dengan manifest yang merujuk SVG:** perangkat yang sudah memasang T-010 menyimpan `spkrt-shell-v1`. Harapan: `SHELL_VERSION` bukan `v1`, `activate` membuang cache lama — dipatok test 11.
- **Rujukan `icon.svg` tertinggal:** `<link>`, manifest, atau precache yang masih menyebut berkas yang sudah dihapus membuat `install()` gagal total (semua-atau-tidak-sama-sekali). Harapan: tidak ada `icon.svg` di `index.html`, `manifest.json`, `sw.js` — dipatok test 2 dan 3.
- **Berkas ikon tidak sah:** `favicon.ico` yang sebenarnya PNG yang diganti nama, atau `apple-touch-icon` tidak persegi. Harapan: kepala ICO valid, PNG bertanda tangan benar dan persegi — dipatok test 12. Zona aman ikon maskable tidak bisa diuji otomatis; dicek manual user (lihat Step 10).

---

### Task 1: Terapkan ikon PNG pada manifest, kepala HTML, precache, dan test

**Files:**
- Modify: `manifest.json`
- Modify: `index.html`
- Modify: `sw.js`
- Modify: `tests/test_pwa_assets.test.js`
- Modify: `tests/browser/pwa_scenario.mjs`
- Delete: `assets/icon.svg`
- Stage saja, tanpa mengubah isi (`D-029` butir 5): `assets/icons/icon-192.png`, `assets/icons/icon-512.png`, `assets/icons/icon-maskable-512.png`, `assets/icons/apple-touch-icon.png`, `assets/icons/favicon.ico`
**Interfaces:**
- Consumes (dari T-010): `manifest.json` berisi satu ikon SVG; `index.html` berisi `<link rel="icon" href="./assets/icon.svg" type="image/svg+xml">`; `sw.js` punya konstanta `SHELL_VERSION = "v1"` dan `LOCAL_ASSETS` 16 path (termasuk `./assets/icon.svg`); `tests/test_pwa_assets.test.js` 11 test dengan helper `loadServiceWorker`; `pwa_scenario.mjs` 20 cek dengan pembantu `record`/`group`.
- Produces: `manifest.json` `icons` tepat tiga entri (di bawah); `LOCAL_ASSETS` 20 path (16 - 1 + 5); `SHELL_VERSION = "v2"`; test Node menjadi 12 (`node --test` 137 menjadi 138); skenario menjadi 23 cek.

- [ ] **Step 0: Gerbang prasyarat**

  Jalankan `git_status` dan `git_log`. Syarat: commit berawalan `T-010:` ada di `git_log`; `manifest.json`, `index.html`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`, `assets/icon.svg` ada dan tidak staged/modified; kelima berkas ikon ada di `assets/icons/`. Bila tidak, berhenti dan lapor. Catat `git_status` awal di Bukti.

- [ ] **Step 1: Periksa dimensi berkas ikon (tanpa mengubahnya)**

  Run: `node -e "const fs=require('fs');for(const f of ['icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png']){const b=fs.readFileSync('assets/icons/'+f);console.log(f,b.subarray(0,8).toString('hex'),b.readUInt32BE(16)+'x'+b.readUInt32BE(20),b.length)}const i=fs.readFileSync('assets/icons/favicon.ico');console.log('favicon.ico',i.subarray(0,4).toString('hex'),i.readUInt16LE(4),i.length)"`
  Expected: tanda tangan PNG `89504e470d0a1a0a`; `icon-192.png` = `192x192`; `icon-512.png` dan `icon-maskable-512.png` = `512x512`; `apple-touch-icon.png` persegi dengan sisi >= 180; `favicon.ico` berkepala `00000100` dengan jumlah gambar >= 1. Tempel keluaran di Bukti. Bila ada yang tidak sesuai, berhenti dan lapor ke Planner (`D-027` butir 4); jangan mengubah manifest atau test agar cocok.

- [ ] **Step 2: Perbarui `tests/test_pwa_assets.test.js` (merah dulu)**

  Tambahkan helper `pngSize(buffer)` (periksa tanda tangan PNG `89 50 4E 47 0D 0A 1A 0A`, lalu lebar `readUInt32BE(16)` dan tinggi `readUInt32BE(20)`; melempar bila tanda tangan salah). Ubah tiga test dan tambah satu:
  - **Test 1** (`manifest.json memenuhi kontrak PWA`): ganti dua pernyataan ikon SVG dengan: `icons` tepat 3 entri; urutan `src` = `./assets/icons/icon-192.png`, `./assets/icons/icon-512.png`, `./assets/icons/icon-maskable-512.png`; `type` semuanya `image/png`; `purpose` berturut-turut `any`, `any`, `maskable` (persis, tanpa kata ganda); `sizes` berturut-turut `192x192`, `512x512`, `512x512` dan sama dengan `pngSize` berkas aslinya; tiap `src` relatif dan ada di disk. Pernyataan lain test 1 (nama, scope, warna, dan seterusnya) tidak berubah.
  - **Test 2** (`index.html dan js/app.js ...`): tambahkan: `index.html` memuat `<link rel="icon" href="./assets/icons/favicon.ico"`, memuat `<link rel="apple-touch-icon" href="./assets/icons/apple-touch-icon.png">`, dan tidak memuat `icon.svg`; `manifest.json` dan `sw.js` juga tidak memuat `icon.svg`.
  - **Test 3** (`precache mencakup closure impor shell ...`): ganti `assets/icon.svg` pada himpunan tetap dengan kelima path `assets/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png` dan `assets/icons/favicon.ico`; tambahkan bahwa semua `icons[].src` manifest dan semua `href` `<link rel="icon">`/`<link rel="apple-touch-icon">` di `index.html` ada di himpunan itu; pastikan himpunan itu tidak memuat `assets/icon.svg`.
  - **Test 11** (`activate menghapus cache spkrt-shell lama ...`): tambahkan `spkrt-shell-v1` ke cache lama yang disiapkan, dan tegaskan nama cache aktif hasil `install()` TIDAK sama dengan `spkrt-shell-v1` serta `spkrt-shell-v1` terhapus sesudah `activate()`.
  - **Test 12 baru** `12 ikon PNG dan ICO sah: dimensi, tanda tangan, dan kepala`: `pngSize` ketiga ikon manifest sesuai nama berkas (192, 512, 512 persegi); `apple-touch-icon.png` persegi dengan sisi >= 180; `favicon.ico` diawali byte `00 00 01 00` dengan `readUInt16LE(4) >= 1`.

  Run: `node --test tests/test_pwa_assets.test.js`
  Expected: `# tests 12`, `# fail 4` (test 1, 2, 3, 11 gagal), `# pass 8` (7 test lama yang tidak diubah + test 12 yang hijau karena hanya membaca berkas ikon). Catat ekor keluaran mentah di Bukti. Bila jumlah gagal berbeda, perketat test yang lulus hampa sebelum lanjut.

- [ ] **Step 3: Perbarui `tests/browser/pwa_scenario.mjs` (merah dulu)**

  Tiga cek baru, dua perubahan; semua tetap menyertakan prasyarat `app-title` terlihat.
  - **A8 (Fase A, sesudah A7):** `link[rel="icon"]` menunjuk URL berakhiran `/assets/icons/favicon.ico` dan `link[rel="apple-touch-icon"]` berakhiran `/assets/icons/apple-touch-icon.png`; `fetch` kedua URL mengembalikan `ok` dengan `byteLength > 0`.
  - **B2 (ubah):** daftar path lokal literal: hapus `assets/icon.svg`, tambahkan lima path `assets/icons/icon-192.png`, `assets/icons/icon-512.png`, `assets/icons/icon-maskable-512.png`, `assets/icons/apple-touch-icon.png`, `assets/icons/favicon.ico`; sehingga 20 path lokal + 4 URL CDN.
  - **B5 (Fase B, sesudah B4):** buka sesi CDP (`context.newCDPSession(page)`), kirim `Page.getAppManifest`; `errors` kosong, `url` berakhiran `/manifest.json`, dan `JSON.parse(data).icons` tepat 3 entri dengan `purpose` `any`, `any`, `maskable`. Kirim juga `Page.getInstallabilityErrors` dan CETAK daftar `errorId` ke log sebagai informasi saja, tanpa menegaskannya (Playwright berjalan di konteks mirip incognito sehingga galat lingkungan seperti `in-incognito` mungkin muncul). Bila sesi CDP tidak tersedia di runner, ganti dengan `fetch("./manifest.json")` dan tegaskan isi `icons` yang sama, lalu tulis ruling.
  - **C7 (Fase C, sesudah C6, masih offline, selagi route pemutus request SW aktif, `D-028` butir 3):** `fetch` `./assets/icons/icon-192.png`, `./assets/icons/icon-maskable-512.png`, `./assets/icons/apple-touch-icon.png`, dan `./assets/icons/favicon.ico` semuanya `ok` dengan `byteLength > 0`. Karena request milik SW digagalkan oleh route Fase C (teknik yang sudah dipasang T-010 Putaran 2), cek ini lulus HANYA bila SW melayani keempat berkas dari cache. C7 tidak boleh dipindah ke sesudah `context.unroute` di awal Fase D.
  - **G1 (ubah, `D-028` butir 4):** hapus seluruh izin ikon: `ignored.icon`, konstanta `iconError`, variabel dan pengisian `iconDecodes` (blok `page.evaluate` yang men-decode `icon.svg` di Fase A), cabang `requestfailed` untuk `icon.svg`, dan cabang console untuk `iconError`; kondisi G1 menjadi `shellSeen && unexpected.length === 0`, dan detail log tidak lagi menyebut ikon. Pengecualian `/favicon.ico` dipersempit: di handler `console` ganti regex `/favicon\.ico/.test(url)` dengan perbandingan `new URL(url).pathname === "/favicon.ico"` (aman terhadap `url` kosong), dan handler `response` tetap `pathname === "/favicon.ico"`; dengan begitu `assets/icons/favicon.ico` yang gagal TIDAK tertutup. Jumlah cek tetap (G1 sudah ada). Bila G1 ketat merah sesudah semua perubahan aplikasi, JANGAN mengubah `tools/` dan jangan melonggarkan G1 di luar `D-029`: ikuti Step 3a. (Usulan lama entri MIME di `tools/webcheck-server.mjs` dicabut oleh `D-029` butir 1: terbukti tidak memperbaiki G1.)

  - **Step 3a (G1 acak, `D-029`):** lakukan di sini bila Step 10 menunjukkan G1 merah acak. (1) Opsi B: ubah HANYA `pwa_scenario.mjs` agar unduhan ikon manifest selesai sebelum `page.goto` `?sw=1` (baris 254) dan `page.reload` (baris 344 dan 349), tanpa izin ikon di G1. Ukur 30 run berturut-turut dari salinan di luar `P:\` (SHA-256 skenario dicocokkan); lulus bila ketiganya `checks=23 pass=23 fail=0` exit 0 pada setiap run. (2) Bila ada satu saja run merah karena ikon, terapkan opsi A: hitung `net::ERR_ABORTED` hanya pada URL berkas ikon yang tercantum di `manifest.json` dan galat console ikon manifest dengan URL yang sama; jumlah izin dibatasi dan ditulis di detail log G1; G1 mensyaratkan ketiga ikon manifest terbukti bisa di-`fetch` lalu di-decode (`createImageBitmap`); URL lain (termasuk `assets/icons/favicon.ico` dan `apple-touch-icon.png`) tidak mendapat izin; pengecualian `/favicon.ico` tetap `pathname` persis. Ukur 30 run berturut-turut lagi. (3) Bila A pun tidak hijau 30 run, berhenti dan lapor ke Planner. Catat di Bukti: opsi yang dipakai (B atau A), jumlah run hijau dari total, dan SHA-256 skenario.
  - Penghitung `checks` kini 23.

  Run: `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar bukan `0`; cek A8, B2, B5, C7 gagal (shell T-010 belum merujuk ikon baru), dan G1 diharapkan ikut merah karena `icon.svg` masih disajikan `application/octet-stream` pada shell lama (galat ikon manifest kini tidak diizinkan); sisanya lulus. Catat ringkasan `RESULT pwa_scenario checks=23 pass=.. fail=..` di Bukti; `fail` harus 5 (A8, B2, B5, C7, G1) atau 4 bila G1 tidak merah, dan angka yang berbeda atau cek lain yang gagal harus dijelaskan; bila A8, B5, atau C7 lulus, perketat cek itu.

- [ ] **Step 4: Ubah `manifest.json`**

  Ganti larik `icons` dengan tepat:
  ```json
  [
    { "src": "./assets/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "./assets/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "./assets/icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
  ```
  Bidang manifest lain tidak berubah.

- [ ] **Step 5: Ubah `index.html`**

  Ganti `<link rel="icon" href="./assets/icon.svg" type="image/svg+xml">` dengan dua baris: `<link rel="icon" href="./assets/icons/favicon.ico" sizes="any">` dan `<link rel="apple-touch-icon" href="./assets/icons/apple-touch-icon.png">`. Bagian lain tidak berubah.

- [ ] **Step 6: Ubah `sw.js`**

  Pada `LOCAL_ASSETS`: hapus `"./assets/icon.svg"`, tambahkan lima path `"./assets/icons/icon-192.png"`, `"./assets/icons/icon-512.png"`, `"./assets/icons/icon-maskable-512.png"`, `"./assets/icons/apple-touch-icon.png"`, `"./assets/icons/favicon.ico"` (hasil 20 path, tanpa `"./"`). Ubah `SHELL_VERSION` ke `"v2"`. Logika `install`, `activate`, dan `fetch` tidak berubah.

- [ ] **Step 7: Hapus `assets/icon.svg`**

  Hapus berkas dengan `apply_patch` (`*** Delete File: assets/icon.svg`) atau `delete_file`. Verifikasi dengan `glob_files "assets/icon.svg"` kosong dan `search_file "icon.svg"` tanpa hasil di `index.html`, `manifest.json`, `sw.js`, `js/`, `tests/`. Bila penghapusan tidak dapat dilakukan, biarkan berkas dan lapor sebagai ruling.

- [ ] **Step 8: Test Node HIJAU**

  Run: `node --test tests/test_pwa_assets.test.js`
  Expected: `# tests 12`, `# pass 12`, `# fail 0`.

- [ ] **Step 9: Mutasi sementara pada berkas aplikasi (satu per satu, kembalikan sebelum berikutnya)**

  Setelah tiap mutasi jalankan `node --test tests/test_pwa_assets.test.js` dan catat test yang merah, lalu kembalikan teks aslinya dengan `edit_file`: (a) `sizes` ikon pertama di `manifest.json` jadi `"180x180"` -> merah test 1; (b) buang `"./assets/icons/apple-touch-icon.png"` dari `LOCAL_ASSETS` -> merah test 3; (c) kembalikan `SHELL_VERSION` ke `"v1"` -> merah test 11. Cek browser A8, B5, dan C7 dibuktikan oleh fase merah di Step 3; tetapi C7 harus terbukti tidak lulus hampa saat offline (`D-028` butir 3), jadi tambahkan (d): buang `"./assets/icons/apple-touch-icon.png"` dari `LOCAL_ASSETS` di `sw.js`, jalankan `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (`timeout_ms` 400000), dan catat cek yang merah. Expected: C7 merah (request SW ke berkas itu digagalkan route Fase C, jadi `fetch` gagal) dan B2 merah; cek lain yang ikut merah dicatat dan dijelaskan. Kembalikan teks aslinya sebelum lanjut. Jika sebuah test atau cek tidak merah pada mutasinya, perbaiki test atau cek itu, jangan ubah kode aplikasi.

- [ ] **Step 10: Skenario HIJAU dan suite penuh**

  Run: `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (`timeout_ms` 400000). Expected: kode keluar `0` dan `PASS pwa_scenario checks=23 pass=23 fail=0` (catat angka seperti Step 8 plan T-010: bungkus sementara di `tmp/`, hapus sesudahnya). Karena G1 pernah merah acak, satu run hijau belum cukup: ikuti ambang 30 run berturut-turut di Step 3a (`D-029`).
  Run: `node --test` (tanpa argumen). Expected: `# tests 138`, `# pass 138`, `# fail 0` (137 dari T-010 + 1; catat selisih bila T-010 berakhir pada angka lain).
  Run: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`. Expected: `Ran 30 tests` / `OK`.
  `search_scenario.mjs` dan `sync_scenario.mjs` tidak wajib dijalankan karena `js/`, `pages/`, `css/` tidak berubah.

- [ ] **Step 11: Stage dan handoff**

  `git add` HANYA sebelas path: enam path pada daftar Files (penghapusan `assets/icon.svg` ikut ter-stage) ditambah lima berkas ikon yang masih untracked (`assets/icons/icon-192.png`, `assets/icons/icon-512.png`, `assets/icons/icon-maskable-512.png`, `assets/icons/apple-touch-icon.png`, `assets/icons/favicon.ico`; `D-029` butir 5); jangan memakai `git add -A`. `git_status` memastikan tepat sebelas path berubah dan `camera.png`, `search.png`, `js/`, `pages/`, `css/app.css`, `data/`, `tools/`, `doc/`, `tmp/` tidak berubah (isi kelima berkas ikon tidak diubah, hanya ditambahkan ke indeks). Kirim handoff ke `.agents/inbox/reviewer.md` dengan Bukti: `git_status` awal, keluaran Step 1 (dimensi), ekor keluaran fase merah dan hijau, hasil empat mutasi Step 9 (termasuk cek yang merah pada mutasi (d)), keterangan bila skenario dijalankan dari salinan di luar `P:\` karena `EPERM` (`D-028` butir 5; sertakan SHA-256 skenario), dan ruling (bila ada). Cantumkan permintaan uji manual untuk user: (1) muat `assets/icons/icon-maskable-512.png` di pemeriksa maskable (mis. maskable.app) untuk memastikan logo berada di zona aman 80% tengah; (2) pasang PWA di Android sesudah deploy dan periksa ikon peluncur (`D-026` butir 9, tetap manual).
