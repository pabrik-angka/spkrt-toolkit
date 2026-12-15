# PWA Shell, Service Worker, dan Uji Offline (T-010) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** SPKRT Toolkit dapat dibuka dari root (`index.html`), dipasang sebagai PWA, dan sesudah kunjungan pertama berhasil tetap berjalan offline: shell, hierarki, dan pencarian SQLite.

**Architecture:** `index.html` berisi markup shell statis (header, tab, panel) dan memuat CDN ter-pin serta `css/app.css`; `js/app.js` hanya merangkai modul yang sudah ada (`createSyncManager`, `createDbClient`, `mountSearchPage`), tab, tombol Cek Pembaruan, indikator offline, dan registrasi `sw.js`. `sw.js` (skrip klasik) meng-precache shell dan 4 URL CDN ter-pin; shell lokal disajikan dari cache lalu direvalidasi di latar belakang, CDN cache-first, dan `./data/` TIDAK dicegat (`D-018` butir 8). Pembuktian: 11 test Node yang memuat `sw.js` di `node:vm` dengan Cache API palsu, dan skenario browser 20 cek termasuk reload offline.

**Tech Stack:** HTML + ES module native, DaisyUI 5 + Tailwind 4 (CDN pin), Service Worker klasik + Cache API, `node --test`, `node tools/webcheck.mjs run`.

**Spec:** `.memory/decisions.md` entri `D-026` (menggantikan Task 5 pada `docs/superpowers/plans/2026-12-04-jalur-a-pencarian-komoditas.md`). Baca juga `D-018` butir 8, `D-020` butir 1, 2, 6, `D-021` butir 1 dan 7, `D-022` butir 6, `D-023` butir 6, `.memory/DESIGN.md` (bagian Layout), dan `.agents/skills/daisyui/SKILL.md` (`tabs`, `btn`, `badge`).

## Global Constraints

- Zero Build (`D-001`): tanpa bundler, `npm install`, atau dependensi baru; `sw.js` adalah skrip klasik (tanpa `import`); tanpa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` di `js/app.js`.
- Semua path lokal relatif (`./...`), tanpa `/` di awal, agar jalan di subpath GitHub Pages.
- URL CDN persis sama di `index.html`, `js/db-worker.js`, dan precache `sw.js`: `https://cdn.jsdelivr.net/npm/daisyui@5` (`<link rel="stylesheet">`), `https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4` (`<script>`), `https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs`, dan `.../sqlite3.wasm` di direktori yang sama.
- `sw.js` tidak mencegat `./data/**` dan tidak men-cache `.sqlite` maupun `hierarchy.json` (`D-018` butir 8). Cache milik `sw.js` hanya `spkrt-shell-*`; cache `spkrt-data-v1` milik `js/sync.js` tidak boleh dibaca, ditulis, atau dihapus (pakai `caches.open(SHELL_CACHE)` + `cache.match`, bukan `caches.match` global).
- Satu tema terang: `<html lang="id" data-theme="corporate">` dan `<meta name="color-scheme" content="light">`; tanpa `prefers-color-scheme: dark`. Nama "SPKRT Toolkit" di `<title>`, header, dan `manifest.json` (`D-020` butir 1).
- Warna UI hanya token tema. Satu-satunya warna literal: `#ffffff` (`background_color` dan `theme_color` manifest, `<meta name="theme-color">`; sama dengan `base-100`) dan warna ikon `assets/icon.svg` (`D-026` butir 7).
- Hanya shell: `pages/search/*`, `js/db*.js`, `js/sync.js`, `css/app.css`, `tools/`, `data/` tidak diubah.
- Viewport uji 390 px; kedua tab dan tombol Cek Pembaruan setinggi >= 44 px; tanpa scroll horizontal.
- File yang sudah ada diubah hanya dengan `edit_file` atau `apply_patch`; file baru dengan `create_file`. Hanya Reviewer yang commit (stage saja).

## Review Focus

- **Shell basi di lapangan:** perubahan shell tidak boleh tertahan di perangkat. Harapan: shell lokal disajikan dari cache tetapi direvalidasi di latar belakang, dan `sw.js` didaftarkan dengan `updateViaCache: "none"` — dipatok test 8 dan test 2.
- **Tabrakan cache data:** `activate` tidak boleh menghapus `spkrt-data-v1`, dan tidak ada `.sqlite` atau `hierarchy.json` di cache shell — dipatok test 5, 7, 11 dan cek B3 skenario.
- **CDN dan `Cache.addAll`:** respons opaque (no-cors) membuat precache gagal, dan sqlite-wasm bisa meminta berkas anak yang tidak ada di daftar. Harapan: precache CDN memakai `mode: "cors"`, dan berkas di bawah prefix sqlite-wasm ter-pin di-cache saat runtime — dipatok test 4, 9 dan cek B2, C4.
- **Reload offline:** navigasi dengan query (`?sw=1`) atau ke `/` harus tetap menyajikan `index.html` dari cache, dan precache `./` tidak dipakai karena server `webcheck` mengembalikan 404 untuk `/` — dipatok test 10 dan cek C1.
- **Shell merusak layar Cari Kode:** bilah cari harus tetap menempel di atas dan beralih tab tidak boleh menghapus kueri atau hasil. Harapan: header tidak sticky, tidak ada leluhur `overflow-hidden` di atas `#app-search`, panel disembunyikan dengan atribut `hidden` (bukan dibongkar) — dipatok cek A4 dan A7. Di host lokal (Live Server) SW tidak didaftarkan kecuali `?sw=1` — dipatok cek A5 dan B1.

---

### Task 1: PWA Shell, Service Worker, dan uji offline

**Files:**
- Create: `index.html`
- Create: `js/app.js`
- Create: `manifest.json`
- Create: `sw.js`
- Create: `assets/icon.svg`
- Create: `tests/test_pwa_assets.test.js`
- Create: `tests/browser/pwa_scenario.mjs`

**Interfaces:**
- Consumes: `createSyncManager()` dari `js/sync.js` (`syncDatabase(dbClient)` mengembalikan `{ state, updated, error }`; `state` salah satu `ready`, `offline-fallback`, `error`, `version-mismatch`); `createDbClient()` dari `js/db.js`; `mountSearchPage(container, { syncManager, dbClient })` dari `pages/search/search.js` yang mengembalikan `{ destroy() }` (`destroy` tidak menutup `dbClient`).
- Produces: hook `data-role` shell: `app-title`, `net-badge`, `update-button`, `update-status`, `tab-cari`, `tab-validasi`, `panel-cari`, `panel-validasi`; wadah `#app-search` di dalam `panel-cari`. `js/app.js` tidak mengekspor apa pun (titik masuk). `sw.js` memakai hanya global `self` (`addEventListener`, `registration.scope`, `clients.claim`), `caches`, `fetch`, `Request`, `Response`, `URL`, `Promise`, `Set`, `Map`, `console`, dan hanya membaca `request.url`, `request.method`, `request.mode`.

- [ ] **Step 0: Gerbang tree bersih**

  Jalankan `git_status` dan `git_log`. Syarat: commit berawalan `T-012:`, `T-013:`, dan `T-014:` ada di `git_log`; `pages/search/search.js` dan `tests/browser/search_scenario.mjs` tidak staged/modified; `index.html`, `sw.js`, `manifest.json`, `js/app.js`, `assets/icon.svg` belum ada (`.memory/` dikecualikan). Bila tidak, berhenti dan lapor ke user. Catat `git_status` awal di Bukti.

- [ ] **Step 1: Tulis `tests/test_pwa_assets.test.js` (11 test, merah dulu)**

  Pakai `node:test`, `node:assert/strict`, `node:fs`, `node:path`, `node:vm`. Berkas dibaca DI DALAM tiap test atau helper, bukan saat impor, agar fase merah menghasilkan `# fail 11` dan bukan kegagalan muat.

  Helper `loadServiceWorker({ scope = "https://example.test/app/", fetchImpl })` menjalankan `sw.js` lewat `vm.runInNewContext` dengan sandbox: `self` (`addEventListener` menyimpan handler per tipe, `registration: { scope }`, `clients: { claim }`), `caches` palsu berbasis `Map` (`open`, `keys`, `delete`; cache palsu punya `match(req, { ignoreSearch, ignoreVary })`, `put`, `add`, `keys`, `delete`; `req` bisa string, `Request`, atau objek `{ url }`), `fetch: fetchImpl`, `Request`, `Response`, `URL`, `Promise`, `Set`, `Map`, `console`. Mengembalikan `{ cachesFake, install(), activate(), dispatchFetch(req) }`; `dispatchFetch` memanggil handler `fetch` dengan event `{ request, respondWith(p), waitUntil(p) }` dan mengembalikan `{ intercepted, response, waits }`. Request navigasi dibuat sebagai objek biasa `{ url, method: "GET", mode: "navigate" }` karena `new Request` Node menolak `mode: "navigate"`.

  Test (nama persis; judul bahasa Indonesia boleh asal diawali nomor):
  1. `1 manifest.json memenuhi kontrak PWA`: `name === "SPKRT Toolkit"`, `short_name` memuat `SPKRT`, `start_url === "./"`, `scope === "./"`, `display === "standalone"`, `lang === "id"`, `background_color` dan `theme_color` sama dengan `#ffffff`; `icons` tidak kosong, tiap `src` relatif (tidak diawali `/` atau `http`) dan ada di disk, ikon pertama `type === "image/svg+xml"` dan `sizes === "any"`.
  2. `2 index.html dan js/app.js memakai path relatif, tema corporate terang, dan modul app.js`: `index.html` memuat `lang="id"`, `data-theme="corporate"`, `<meta name="color-scheme" content="light">`, `<title>SPKRT Toolkit</title>`, `href="./manifest.json"`, `src="./js/app.js"` pada `<script type="module">`, dan tidak cocok regex `/(href|src)="\/[^\/]/`; `js/app.js` memuat `"./sw.js"` dan `updateViaCache`, dan tidak memuat `"/sw.js"`.
  3. `3 precache mencakup closure impor shell dan ikon yang dirujuk new URL`: hitung himpunan path repo-relatif dari penelusuran `js/app.js` mengikuti `import ... from "<relatif>"` dan `new URL("<relatif>", import.meta.url)` (path dihitung relatif terhadap berkas yang merujuknya), ditambah `index.html`, `manifest.json`, `css/app.css`, `assets/icon.svg`. Pastikan himpunan itu memuat `js/db-worker.js`, `pages/search/controller.js`, `pages/search/highlight.js`, `assets/icons/camera.png`, `assets/icons/search.png` (menjaga penelusur), semua ada di disk, dan semuanya ada di URL yang di-fetch saat `install()` (diubah ke path relatif terhadap `scope`).
  4. `4 precache memuat 4 URL CDN ter-pin yang dipakai index.html dan db-worker.js`: ambil URL `https://cdn.jsdelivr.net/...` dari atribut `href`/`src` di `index.html` dan dari `import ... from "https://..."` di `js/db-worker.js`; URL wasm = direktori URL `sqlite3.mjs` + `sqlite3.wasm`. Himpunannya tepat 4 URL yang disebut Global Constraints, semuanya di-fetch saat `install()` dengan `request.mode === "cors"`.
  5. `5 precache tidak memuat apa pun di ./data/`: tidak ada URL hasil `install()` yang pathname-nya diawali `/app/data/`.
  6. `6 install gagal bila satu aset precache gagal diambil`: `fetchImpl` menolak untuk `css/app.css`; promise `waitUntil` dari `install()` ditolak.
  7. `7 sw tidak mencegat data, bukan-GET, sw.js, dan lintas-origin asing`: `dispatchFetch` untuk GET `/app/data/hierarchy.json`, GET `/app/data/master-komoditas.sqlite`, POST `/app/js/app.js`, GET `/app/sw.js`, GET `https://example.com/x.js`, dan GET `https://cdn.jsdelivr.net/npm/lain@1/x.js` semuanya `intercepted === false`.
  8. `8 shell lokal: cache dulu, revalidasi di latar belakang memperbarui cache`: sesudah `install()` (body `v1`), ganti `fetchImpl` menjadi body `v2`; `dispatchFetch` GET `/app/css/app.css` → `intercepted`, body respons `v1`; sesudah `await Promise.all(waits)` isi cache `v2`. Berkas lokal yang belum ada di cache (mis. `/app/js/baru.js`) diambil dari jaringan dan disimpan bila `ok`.
  9. `9 CDN: cache dulu tanpa revalidasi; anak berkas sqlite-wasm ter-pin di-cache saat runtime`: GET `.../sqlite3.wasm` dari cache tanpa panggilan `fetchImpl` tambahan; GET `.../sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3-contoh.js` (tidak di precache) memanggil jaringan sekali, lalu kali kedua dilayani cache tanpa panggilan jaringan.
  10. `10 navigasi menyajikan index.html dari cache, termasuk dengan query`: `dispatchFetch({ url: "https://example.test/app/?sw=1", method: "GET", mode: "navigate" })` dan `{ url: ".../app/index.html?x=1", ... }` mengembalikan body `index.html` yang ter-cache.
  11. `11 activate menghapus cache spkrt-shell lama tetapi tidak menyentuh cache lain`: siapkan `spkrt-shell-lama`, cache aktif hasil `install()`, `spkrt-data-v1`, dan `lain`; sesudah `activate()` tersisa cache aktif, `spkrt-data-v1`, dan `lain`; `self.clients.claim` terpanggil.

- [ ] **Step 2: Jalankan, pastikan MERAH**

  Run: `node --test tests/test_pwa_assets.test.js`
  Expected: `# tests 11`, `# pass 0`, `# fail 11`, kode keluar bukan 0 (kegagalan karena `ENOENT`, bukan kesalahan sintaks). Catat ekor keluaran mentah di Bukti.

- [ ] **Step 3: Tulis `tests/browser/pwa_scenario.mjs` (20 cek)**

  Ekspor `name = "pwa_scenario"` dan `run({ page, context, baseUrl, timeout })` mengikuti pola `tests/browser/search_scenario.mjs` (`record`, `group`, viewport 390 x 844, `emulateMedia({ colorScheme: "dark" })`, pencatat sinyal browser, `RESULT pwa_scenario checks=.. pass=.. fail=..`, kembalikan `{ pass, fail, logText, allowBrowserErrors: true }`). Aksi pendek memakai batas 5000 ms; hanya menunggu DB siap (unduhan awal, `kualitas`/`beras`) memakai `timeout`. Setiap cek harus menyertakan prasyarat elemen shell (`[data-role="app-title"]` terlihat) agar tidak lulus hampa saat `index.html` belum ada. Pencatat sinyal: `requestfailed` ERR_ABORTED pada `/data/master-komoditas.sqlite` diizinkan dan dihitung; selama fase offline hanya sinyal `ERR_INTERNET_DISCONNECTED` yang menyangkut `/data/hierarchy.json` (requestfailed dan `console.error` "Failed to load resource") yang diizinkan dan dihitung; `favicon.ico` 404 diabaikan; sinyal lain = tak terduga (G1).

  Fase A: `goto ${baseUrl}/index.html` pada profil baru (tanpa `?sw=1`).
  - **A1** judul dan tema: `document.title === "SPKRT Toolkit"`, `<html data-theme="corporate">`, `getComputedStyle(documentElement).colorScheme` memuat `light` (pada emulasi gelap), `app-title` bertuliskan `SPKRT Toolkit`.
  - **A2** dua tab: `tab-cari` `aria-selected="true"` dan `tab-validasi` `aria-selected="false"`, keduanya dan `update-button` setinggi >= 44 px; `panel-cari` terlihat dan `panel-validasi` tersembunyi.
  - **A3** hierarki dan DB: 12 `hierarchy-row`; mengetik `beras` di `search-input` menghasilkan >= 1 `komoditas-row`.
  - **A4** beralih tab tidak membongkar state: klik `tab-validasi` → `panel-validasi` terlihat memuat teks `segera hadir` dan `panel-cari` tersembunyi tetapi masih ada di DOM; klik `tab-cari` → `search-input` masih bernilai `beras` dan jumlah `komoditas-row` tidak berubah.
  - **A5** tanpa `?sw=1` di host lokal: halaman termuat dan `navigator.serviceWorker.getRegistrations()` kosong.
  - **A6** tanpa scroll horizontal: `documentElement.scrollWidth <= clientWidth`.
  - **A7** bilah cari menempel: kosongkan kueri, gulir 400 px; `search-input` tetap terlihat di viewport (`getBoundingClientRect().top` antara 0 dan 100).

  Fase B: `goto ${baseUrl}/index.html?sw=1`.
  - **B1** SW terdaftar: `navigator.serviceWorker.ready` memberi `scope === ${baseUrl}/`, `active.scriptURL === ${baseUrl}/sw.js`, status `activating` atau `activated`; sesudah itu `navigator.serviceWorker.controller` tidak null (`clients.claim`).
  - **B2** cache shell: tepat satu cache berawalan `spkrt-shell-`; ke-16 path lokal dan ke-4 URL CDN pada daftar di bawah ada di dalamnya (`match` dengan `ignoreVary: true`), daftar ditulis literal di skenario: `index.html`, `manifest.json`, `css/app.css`, `js/app.js`, `js/db.js`, `js/db-worker.js`, `js/db-queries.js`, `js/sync.js`, `pages/search/search.js`, `pages/search/controller.js`, `pages/search/format.js`, `pages/search/drilldown.js`, `pages/search/highlight.js`, `assets/icon.svg`, `assets/icons/camera.png`, `assets/icons/search.png`.
  - **B3** cache data selamat: `caches.keys()` masih memuat `spkrt-data-v1` (dibuat `js/sync.js` pada Fase A, sebelum SW aktif) dan cache shell tidak memuat entri berpathname `/data/...`.
  - **B4** tidak ada `.sqlite` di cache shell mana pun.

  Fase C: muat ulang online sekali agar halaman dikendalikan SW, lalu `context.setOffline(true)` dan `page.reload()`.
  - **C1** reload offline berhasil: `app-title` terlihat dan `navigator.serviceWorker.controller` tidak null (server `webcheck` mengirim `no-store`, jadi hanya SW yang bisa melayani).
  - **C2** gaya dari cache: `search-input` ber-`borderTopWidth === "1px"` (DaisyUI `.input`) dan `height === "44px"` (Tailwind `h-11`).
  - **C3** 12 `hierarchy-row` tampil dan `net-badge` terlihat bertuliskan `Offline`.
  - **C4** pencarian offline: mengetik `beras` menghasilkan >= 1 `komoditas-row` (DB dari OPFS, sqlite-wasm dari cache SW).
  - **C5** `sync-banner` memuat `Offline: memakai database di perangkat.`
  - **C6** klik `update-button` → `update-status` bertuliskan `Offline: tidak bisa memeriksa pembaruan.` dan tombol aktif kembali.

  Fase D: `context.setOffline(false)`.
  - **D1** `net-badge` tersembunyi; beri `search-input` penanda `dataset.marker = "lama"`, klik `update-button` → `update-status` `Database sudah terbaru.` dan penanda masih ada (tidak dipasang ulang).
  - **D2** pasang `page.route("**/data/hierarchy.json")` yang meneruskan respons asli dengan `excel_sha256` diganti `"0".repeat(64)`; beri penanda baru, klik `update-button` → `update-status` `Versi database belum cocok; muat ulang nanti.` (tunggu dengan `timeout`: ada unduhan DB), penanda hilang (halaman cari dipasang ulang), 12 `hierarchy-row` kembali tampil, dan `beras` >= 1 hasil. Lepas route (`page.unroute`), `goto about:blank`, tunggu 500 ms agar OPFS terlepas.
  - **G1** tidak ada sinyal browser tak terduga; cetak jumlah sinyal yang diizinkan.

- [ ] **Step 4: Jalankan skenario, pastikan MERAH**

  Run: `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar bukan `0` dan `RESULT pwa_scenario checks=20 pass=0 fail=20` (`index.html` belum ada; bila ada cek lulus, perketat cek itu sampai tidak hampa). Catat ekor keluaran mentah di Bukti.

- [ ] **Step 5: `assets/icon.svg` dan `manifest.json`**

  `assets/icon.svg`: `viewBox="0 0 512 512"`, latar persegi penuh berwarna padanan sRGB dari `--color-primary` tema corporate (`oklch(58% .158 241.966)`; hitung konversinya dan tulis hex beserta sumbernya di komentar SVG), teks `SPKRT` putih tebal di tengah dengan tumpukan font sistem dan dalam 80% area tengah. `manifest.json`: `name` `SPKRT Toolkit`, `short_name` `SPKRT`, `lang` `id`, `id` `./`, `start_url` `./`, `scope` `./`, `display` `standalone`, `background_color` dan `theme_color` `#ffffff`, `description` satu kalimat Indonesia, `icons` satu entri `{ "src": "./assets/icon.svg", "sizes": "any", "type": "image/svg+xml", "purpose": "any" }`.
  Run: `node --test tests/test_pwa_assets.test.js`. Expected: `# pass 1`, `# fail 10` (test 1 hijau).

- [ ] **Step 6: Implementasikan `sw.js`**

  Skrip klasik dengan konstanta `SHELL_VERSION = "v1"`, `SHELL_PREFIX = "spkrt-shell-"`, `SHELL_CACHE = SHELL_PREFIX + SHELL_VERSION`, daftar `LOCAL_ASSETS` (16 path pada cek B2, ditulis `"./..."`, TANPA `"./"`), dan daftar `CDN_ASSETS` (4 URL Global Constraints). URL lokal dihitung dengan `new URL(path, self.registration.scope)`.
  - `install`: `event.waitUntil` membuka `SHELL_CACHE` dan men-cache semua aset (lokal dengan `new Request(url, { cache: "reload" })`, CDN dengan `new Request(url, { mode: "cors", credentials: "omit" })`); semua-atau-tidak-sama-sekali (satu gagal = install gagal). Tanpa `skipWaiting`.
  - `activate`: hapus cache berawalan `SHELL_PREFIX` selain `SHELL_CACHE`, lalu `self.clients.claim()`.
  - `fetch`: hanya `request.method === "GET"`; semua `cache.match` memakai `{ ignoreVary: true }`. Perlakuan:

    | Permintaan | Perlakuan |
    | --- | --- |
    | bukan GET; `./sw.js`; `./data/**`; lintas-origin selain CDN di bawah | tidak dicegat (tanpa `respondWith`) |
    | `mode === "navigate"` di dalam scope | sajikan cache `./index.html` (abaikan query), revalidasi diam-diam; tanpa cache → jaringan |
    | GET same-origin lain di dalam scope | sajikan cache dan revalidasi di latar belakang (`waitUntil`, galat ditelan); tanpa cache → jaringan, simpan bila `ok` dan `type === "basic"` |
    | GET salah satu `CDN_ASSETS` atau URL berprefix `https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/` | sajikan cache tanpa revalidasi; tanpa cache → jaringan, simpan bila `ok` |

  Run: `node --test tests/test_pwa_assets.test.js`. Expected: `# pass 8`, `# fail 3` (test 2, 3, 4 menunggu `index.html` dan `js/app.js`).

- [ ] **Step 7: `index.html` dan `js/app.js`**

  `index.html`: kepala memuat charset, viewport (`width=device-width, initial-scale=1`), `color-scheme`, `theme-color` `#ffffff`, `<title>`, `<link rel="manifest" href="./manifest.json">`, `<link rel="icon" href="./assets/icon.svg" type="image/svg+xml">`, DaisyUI, skrip Tailwind, lalu `./css/app.css` (urutan seperti `tests/browser/search_check.html`); badan memuat `<script type="module" src="./js/app.js">`. Markup shell statis dengan hook `data-role` pada Interfaces: `app-title` (`h1`), `net-badge` (`badge badge-warning`, `hidden` secara bawaan, teks `Offline`), `update-button` (`btn`, teks `Cek Pembaruan`, `type="button"`), `update-status` (wadah `aria-live="polite"` yang selalu ada), `tab-cari` dan `tab-validasi` (`role="tab"` dalam `role="tablist"`, `aria-selected`, `aria-controls`), `panel-cari` (memuat `#app-search`) dan `panel-validasi` (`role="tabpanel"`, `hidden`, teks `Validasi kuesioner segera hadir.`). Header dan tab tidak sticky dan tidak ada leluhur `overflow-hidden` di atas `#app-search`; lebar `max-w-xl` di tengah; target sentuh >= 44 px (`min-h-11`).

  `js/app.js`: membuat satu `syncManager` dan satu `dbClient` (bawaan), memasang `mountSearchPage(#app-search, ...)`, dan:
  - Tab: klik mengatur `aria-selected` dan atribut `hidden` kedua panel; panel cari tidak pernah dibongkar.
  - `net-badge`: tampil bila `navigator.onLine === false`; diperbarui oleh event `online` dan `offline` (nilai awal saat dimuat).
  - Cek Pembaruan: klik menonaktifkan tombol, `update-status` `Memeriksa pembaruan…`, memanggil `syncManager.syncDatabase(dbClient)`, lalu menulis teks hasil dan mengaktifkan tombol lagi: `ready` dan `updated: false` → `Database sudah terbaru.`; `ready` dan `updated: true` → `Database diperbarui.`; `offline-fallback` → `Offline: tidak bisa memeriksa pembaruan.`; `error` → `Pembaruan gagal: <error>`; `version-mismatch` → `Versi database belum cocok; muat ulang nanti.`; bila `syncDatabase` melempar → `Pembaruan gagal: <pesan>`. Bila `result.updated === true`: `destroy()` tampilan cari lalu `mountSearchPage` lagi pada wadah yang sama (supaya hierarki mengikuti DB baru; kueri dan modal yang terbuka direset, diterima). Progress unduhan tetap milik banner di halaman cari.
  - Service Worker: `navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })` dipanggil sesudah `load`, kegagalan dicatat dengan `console.warn`. Tidak didaftarkan di host `localhost`, `127.0.0.1`, atau `[::1]` kecuali URL memuat `?sw=1` (agar Live Server tidak menyajikan shell basi).

  Run: `node --test tests/test_pwa_assets.test.js`. Expected: `# tests 11`, `# pass 11`, `# fail 0`.

- [ ] **Step 8: Skenario HIJAU**

  Run: `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar `0` dan `PASS pwa_scenario checks=20 pass=20 fail=0`. Skenario `webcheck` tidak menulis log rinci saat lulus; untuk mencatat angka, bungkus sementara di `tmp/` (gitignored) dan hapus sesudahnya. Bila ada cek gagal karena perilaku Chromium (mis. nama berkas anak sqlite-wasm tambahan), perbaiki sebabnya di `sw.js` dan tulis ruling beserta biaya jika salah.

- [ ] **Step 9: Suite penuh**

  Run: `node --test` (tanpa argumen). Expected: `# tests 137`, `# pass 137`, `# fail 0` (126 + 11; selisih dicatat).
  Run: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`. Expected: `Ran 30 tests` / `OK`.
  `js/`, `pages/`, dan `css/` tidak berubah, jadi `search_scenario.mjs` (47) dan `sync_scenario.mjs` (32) tidak wajib dijalankan Coder; bila salah satu berkas itu berubah (ruling), jalankan keduanya.

- [ ] **Step 10: Stage dan handoff**

  `git add` HANYA tujuh path pada daftar Files; jangan memakai `git add -A`. `git_status` memastikan tepat tujuh path ter-stage dan `js/db*.js`, `js/sync.js`, `pages/`, `css/app.css`, `data/`, `tools/`, `doc/`, `tmp/` tidak berubah. Kirim handoff ke `.agents/inbox/reviewer.md`.
