# Pilih Manual Tanpa Ikon Kamera — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menghilangkan ikon kamera (`scan-button`), wadah pesan `scan-hint`, dan ruang padding kanan ekstra (`pe-11`) dari kotak cari ketika `mountSearchPage` dijalankan dalam mode pemilihan kode manual (`onPick` diberikan, seperti saat pengguna menekan tombol `"Pilih manual"` di Scan Dokumen), sambil mempertahankan ikon kamera pada layar Cari Kode utama dan mode standalone.

**Architecture:** Perubahan terpusat pada satu fungsi `mountSearchPage(container, { syncManager, dbClient, onScan, onPick })` di `pages/search/search.js` dengan flag `const showScan = !pickEnabled;`. Ketika `pickEnabled` bernilai `true`, tombol dan keterangan kamera tidak dirender ke DOM dan kelas `pe-11` pada `searchInput` tidak dipasang; kontrak ekspor modul dan daftar precache `sw.js` tidak berubah sehingga `SHELL_VERSION` tidak perlu dinaikkan.

**Tech Stack:** HTML, ES Modules (Zero Build), Tailwind CSS 4 + DaisyUI 5 (CDN), Node `--test`, Playwright (`node tools/webcheck.mjs run`).

**Spec:** `D-042` di `.memory/decisions.md`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`.

## Global Constraints

- Dikerjakan **sesudah `T-025` selesai dan di-commit Reviewer** agar perubahan pada `tests/browser/search_scenario.mjs` dan `tests/browser/scan_scenario.mjs` tidak bertabrakan.
- Zero build, tanpa npm/bundler; tanpa `innerHTML` dari data luar.
- `mountSearchPage` mempertahankan tanda tangan `(container, { syncManager, dbClient, onScan?, onPick? }) => { destroy(): void }`.
- Tanpa perubahan pada `js/app.js`, `pages/scan/scan.js`, `sw.js`, atau `SHELL_VERSION` (`D-026` butir 2).
- Pada layar Cari Kode utama (`!pickEnabled && onScan`) ikon kamera tetap aktif berlabel `"Scan Dokumen"`, dan pada mode standalone (`!pickEnabled && !onScan`) ikon kamera tetap ber-`aria-disabled="true"` dengan `"Scan Kamera segera hadir"`.
- Target sentuh `>= 44 x 44 px` dan tanpa scroll horizontal di viewport `390 px`.

## Review Focus

1. **Pemanggil meneruskan `onPick` sekaligus `onScan`**: `pickEnabled` tetap harus menyembunyikan `scan-button` dan `scan-hint` agar dialog pemilihan manual tidak pernah menampilkan ikon kamera; diuji di `tests/browser/search_scenario.mjs` sebelum `K3`.
2. **Layar Cari Kode utama (`onScan` tanpa `onPick`)**: ikon kamera harus tetap tampil, aktif (`aria-label="Scan Dokumen"`, tanpa `aria-disabled`), berukuran `>= 44 x 44 px`, dan `search-input` mempertahankan ruang kanan `pe-11` (`paddingRight >= 44 px`); diuji di `search_scenario.mjs` `K2`.
3. **Mode standalone tanpa pengait (`!onScan && !onPick`)**: perilaku `D-022` tetap utuh (`aria-disabled="true"`, keterangan `"Scan Kamera segera hadir"`); diuji di `search_scenario.mjs` `A7`, `H1-H8`, dan `K1`.
4. **Input pencarian & `destroy()` saat `pickEnabled`**: mengetik pada `search-input` (yang memanggil `hideScanHint()`) dan menutup dialog (`destroy()`) tidak boleh melempar error atau memicu `console.error` ketika `scanButton`/`scanHint` tidak ada di DOM; diuji di `search_scenario.mjs` `K3` (`G1`) dan `scan_scenario.mjs` `S5` (`S11`/`G1`).
5. **Padding kanan `search-input` pada dialog `"Pilih manual"` nyata**: menghapus `pe-11` harus menurunkan `paddingRight` terhitung ke `< 44 px` agar tombol hapus `"x"` bawaan peramban tidak tergeser oleh ruang kosong; diuji di `search_scenario.mjs` `K3` dan `scan_scenario.mjs` `S5`.

---

### Task 1 (`T-026`): Hilangkan Ikon Kamera pada Mode `onPick` di `mountSearchPage`

**Files:**
- Modify: `pages/search/search.js:156-240,318-325,735-746`
- Test: `tests/browser/search_scenario.mjs:871-988`
- Test: `tests/browser/scan_scenario.mjs:326-357`

**Interfaces:**
- Keeps signature: `mountSearchPage(container, { syncManager, dbClient, onScan?, onPick? }): { destroy(): void }`
- Keeps signature: `badgeView(pageBadge): { className: string, text: string, detail: string }`

- [ ] **Step 1: Write the failing assertions in `tests/browser/search_scenario.mjs` and `tests/browser/scan_scenario.mjs`**

1. Di `tests/browser/search_scenario.mjs` bagian `K2-K4`:
   - Ubah sesi `P3` (`K2`) agar memanggil `window.__search.start({ onScan: () => { window.__k.scans += 1; } })` saja (tanpa `onPick`), dan perkuat `K2` agar memastikan `paddingRight` pada `[data-role="search-input"]` bernilai `>= 44` px.
   - Tambahkan sesi `P4` sebelum `K3-K4`:
     - Uji cepat sinkron: `window.__search.start({ onScan: () => {}, onPick: () => {} })`, verifikasi `document.querySelectorAll('[data-role="scan-button"]').length === 0` dan `document.querySelectorAll('[data-role="scan-hint"]').length === 0`, lalu panggil `window.__search.stop()`.
     - Jalankan sesi `P4` untuk `K3-K4` dengan `window.__search.start({ onPick: (choice) => { window.__k.picks.push(choice); } })`, tunggu 12 `hierarchy-row` dan `dbClient.isReady() === true`.
   - Perbarui `K3` agar sebelum memilih variasi kualitas, memeriksa `scanButtons === 0`, `scanHints === 0`, `inputPaddingRight < 44`, dan `noHScroll` (`document.documentElement.scrollWidth <= window.innerWidth`), serta mempertahankan seluruh cek `K3` lama (`Salin kode` tidak tampil, tombol `Pilih`, baris rusak tanpa tombol, rekaman kode 10 digit).

   Contoh potongan yang dipastikan pada `K2` dan `K3`:

   ```js
   // K2 (sesi { onScan } tanpa onPick):
   const inputPr = parseFloat(getComputedStyle(document.querySelector('[data-role="search-input"]')).paddingRight) || 0;
   // syarat tambahan di K2: r.inputPr >= 44

   // Sesi P4 (sebelum K3):
   const bothCounts = await page.evaluate(() => {
     window.__search.start({ onScan: () => {}, onPick: () => {} });
     const counts = {
       scanButtons: document.querySelectorAll('[data-role="scan-button"]').length,
       scanHints: document.querySelectorAll('[data-role="scan-hint"]').length,
     };
     window.__search.stop();
     window.__k = { scans: 0, picks: [] };
     window.__search.start({
       onPick: (choice) => {
         window.__k.picks.push(choice);
       },
     });
     return counts;
   });

   // K3 (sesi { onPick }):
   const scanButtons = document.querySelectorAll('[data-role="scan-button"]').length;
   const scanHints = document.querySelectorAll('[data-role="scan-hint"]').length;
   const inputPr = parseFloat(getComputedStyle(document.querySelector('[data-role="search-input"]')).paddingRight) || 0;
   // syarat tambahan di K3: bothCounts.scanButtons === 0 && bothCounts.scanHints === 0 && scanButtons === 0 && scanHints === 0 && inputPr < 44
   ```

2. Di `tests/browser/scan_scenario.mjs` di dalam `check("S5", ...)`:
   - Tepat setelah `await openManual();` pertama (sebelum mengisi `search-input`), periksa di dalam `picker-dialog`:
     ```js
     const pickerScanCount = await inPicker("scan-button").count();
     const pickerHintCount = await inPicker("scan-hint").count();
     const pickerInputPr = await inPicker("search-input").evaluate((n) => parseFloat(getComputedStyle(n).paddingRight) || 0);
     ```
   - Sertakan `pickerScanCount === 0 && pickerHintCount === 0 && pickerInputPr < 44` ke kondisi lulus `S5` beserta detailnya di log.

- [ ] **Step 2: Run browser scenarios to verify they fail**

Run (dari salinan di luar `P:\` bila `EPERM` pada `tmp\webcheck` terjadi, sesuai `D-028` butir 5):
- `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`
- `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`

Expected: FAIL — `K3` (dan cek `{ onScan, onPick }`) serta `S5` gagal karena `scan-button` dan `scan-hint` masih dirender dan `paddingRight` input masih `>= 44` px saat `onPick` diberikan.

- [ ] **Step 3: Implement `showScan = !pickEnabled` in `pages/search/search.js`**

1. Perbarui komentar JSDoc `mountSearchPage` untuk mendokumentasikan bahwa saat `onPick` diberikan, ikon kamera (`scan-button`) dan `scan-hint` tidak ditampilkan.
2. Di dalam `mountSearchPage`:
   - Tambahkan `const showScan = !pickEnabled;`.
   - Ubah kelas `searchInput` menjadi `` `input font-mono w-full h-11${showScan ? " pe-11" : ""}` ``.
   - Deklarasikan `let scanHint = null;`, dan hanya buat `scanButton`, `scanHint`, serta pasang listener `scanButton` dan append ke `searchField`/`searchBar` jika `showScan` bernilai `true`:
     - Jika `showScan === false`: `searchField.append(searchInput);` dan `searchBar.append(searchField);`.
     - Di `hideScanHint()`: kembalikan lebih awal (`if (!scanHint) return;`) sehingga aman dipanggil pada event `input`.
     - Di `showScanHint()`: jaga `if (!scanHint) return;`.
     - Di `destroy()`: `clearTimeout(scanHintTimer)` tetap aman saat `scanHintTimer` bernilai `null`.

- [ ] **Step 4: Run full verification suites**

Run:
1. `node --test tests/*.test.js`
2. `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`
3. `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`
4. `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`
5. `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs`

Expected: PASS seluruh unit test dan ketiga skenario browser (exit 0), dengan `scan-button` = 0 pada `picker-dialog` dan sesi `onPick`.

- [ ] **Step 5: Stage & handoff to Reviewer**

Ikuti protokol `.agents/roles/coder.md` dan `.rules/protocol-inbox.md` (stage tepat 3 path `pages/search/search.js`, `tests/browser/search_scenario.mjs`, `tests/browser/scan_scenario.mjs`; periksa `git diff --cached --check`; lengkapi bukti termasuk fase merah; kirim handoff ke `.agents/inbox/reviewer.md`).
