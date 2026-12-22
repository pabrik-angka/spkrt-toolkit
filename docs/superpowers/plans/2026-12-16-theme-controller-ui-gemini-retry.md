# Theme Controller, Pembaruan UI Scan, dan Fallback Model Gemini — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengatasi gagal timeout berulang pada scan Gemini dengan mengaktifkan `thinkingLevel: "MEDIUM"` dan fallback timeout ke `gemini-3.5-flash-lite`, sekaligus menerapkan Theme Controller (`corporate`/`sunset`, default ikut perangkat), tombol reload bulat di header, alert peringatan privasi, dan skeleton loading di layar Scan.

**Architecture:** Pekerjaan dipecah menjadi dua task independen agar perubahan logika API murni bisa diuji dan direview terpisah dari perubahan UI/PWA. Task 1 (`T-024`) memperbarui modul tanpa-DOM `pages/scan/gemini.js` untuk mengirim `thinkingConfig` dan membagi anggaran `timeoutMs` lintas model cadangan. Task 2 (`T-025`) menambahkan modul kecil `js/theme.js`, memuat `daisyui@5/themes.css` beserta precache `sw.js`, memindahkan penggelapan kontras khusus `corporate` ke `css/app.css` agar mode gelap `sunset` tetap kontras `>= 4,5:1`, serta memperbarui markup header, alert privasi, dan skeleton loading.

**Tech Stack:** HTML, ES Modules (Zero Build), CSS, Tailwind CSS 4 + DaisyUI 5 (CDN), PWA Service Worker, Node `--test`, Playwright (`node tools/webcheck.mjs run`).

**Spec:** `D-041` di `.memory/decisions.md`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`.

## Global Constraints

- Zero build, tanpa npm/bundler; impor relatif `.js` dan URL CDN ter-pin di `sw.js`.
- Dua tema resmi DaisyUI 5 (`D-041`): terang `corporate`, gelap `sunset`; bawaan mengikuti `prefers-color-scheme` perangkat dan dapat dialihkan lewat `theme-controller` (`swap swap-rotate`) dengan pilihan tersimpan di `localStorage` (`spkrt-theme`).
- Kontras teks kecil, kode komoditas, `cand-kode`, dan label tombol minimal `4,5:1` pada KEDUA tema (`corporate` dan `sunset`); tanpa hex lepas atau hue baru di luar token tema.
- Target sentuh minimal `44 x 44 px` untuk tombol reload bulat, pengalih tema, dan kontrol interaktif lainnya; tanpa scroll horizontal di viewport `390 px`.
- `ScanError.kind` tetap lima nilai (`key`, `offline`, `busy`, `bad-response`, `http`); `MODELS` tetap `["gemini-3.8-flash", "gemini-3.5-flash-lite"]`.
- Tanpa `innerHTML` dari data luar; seluruh aset lokal baru dan CDN `daisyui@5/themes.css` harus masuk precache `sw.js` dengan `SHELL_VERSION` dinaikkan (`v4` -> `v5`).

## Review Focus

1. **Timeout pada model pertama (`gemini-3.8-flash`) melewati cadangan (`T-024`)**: `readTable` tidak boleh langsung melempar `ScanError("offline")` saat `MODELS[0]` habis waktu; harus melanjutkan ke `MODELS[1]` (`gemini-3.5-flash-lite`) selama masih ada sisa anggaran `timeoutMs`.
2. **Timeout saat `res.json()` membaca body pada model pertama (`T-024`)**: jika header 200 OK sudah diterima lalu body macet hingga timeout pada `MODELS[0]`, `readTable` tetap harus mencoba `MODELS[1]`, dan hanya melempar `ScanError("offline")` batas waktu jika semua model gagal.
3. **Nilai `localStorage` rusak atau terblokir pada inisialisasi tema (`T-025`)**: nilai selain `"corporate"`/`"sunset"` (mis. `"synthwave"` atau string kosong) atau `SecurityError` saat membaca `localStorage` harus jatuh aman ke `prefers-color-scheme` tanpa melempar saat aplikasi dibuka.
4. **Regresi kontras `sunset` akibat `color-mix(... black)` (`T-025`)**: penggelapan warna untuk latar putih `corporate` akan merusak keterbacaan pada latar gelap `sunset`; penggelapan wajib dibatasi pada `[data-theme=corporate]` dan diuji kontras `>= 4,5:1` di kedua tema.
5. **Mode offline pasca-penambahan `themes.css` dan `js/theme.js` (`T-025`)**: `themes.css` dan `js/theme.js` wajib ter-precache di `sw.js` (`SHELL_VERSION = "v5"`) agar pengalihan tema dan reload tetap berjalan saat request jaringan service worker diputus.

---

### Task 1 (`T-024`): Gemini `thinkingLevel: "MEDIUM"` & Fallback Timeout ke Model Cadangan

**Files:**
- Modify: `pages/scan/gemini.js:35-98`
- Test: `tests/test_scan_gemini.test.js`

**Interfaces:**
- Keeps signature: `buildRequest(imageBase64: string): object`
- Keeps signature: `readTable({ imageBase64, apiKey, fetchImpl?, models?, timeoutMs? }): Promise<Array<object>>`

- [ ] **Step 1: Write the failing tests in `tests/test_scan_gemini.test.js`**

Perbarui assertions `buildRequest` dan tambahkan tes fallback timeout (termasuk timeout saat `res.json()` dan prioritas galat gabungan):

```js
test("body memakai gambar inline, responseFormat JSON, dan thinkingLevel MEDIUM", () => {
  const body = buildRequest("QUJD");
  assert.deepEqual(body.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "QUJD" } });
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "MEDIUM" });
  const format = body.generationConfig.responseFormat.text;
  assert.equal(format.mimeType, "APPLICATION_JSON");
  assert.deepEqual(format.schema.properties.rows.items.required, [...FIELDS]);
});

test("timeout di model pertama pindah ke model kedua dan memakai hasilnya", async () => {
  const urls = [];
  const rows = await run(async (url) => {
    urls.push(url);
    if (urls.length === 1) throw new DOMException("lewat", "TimeoutError");
    return res(200, reply([{ ...ROW, jenis: "CADANGAN TIMEOUT" }]));
  });
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes(MODELS[0]));
  assert.ok(urls[1].includes(MODELS[1]));
  assert.equal(rows[0].jenis, "CADANGAN TIMEOUT");
});

test("timeout saat membaca body model pertama pindah ke model kedua", async () => {
  const urls = [];
  const rows = await run(async (url) => {
    urls.push(url);
    if (urls.length === 1) {
      return { ok: true, status: 200, json: async () => { throw new DOMException("lewat", "TimeoutError"); } };
    }
    return res(200, reply([{ ...ROW, jenis: "CADANGAN BODY" }]));
  });
  assert.equal(urls.length, 2);
  assert.equal(rows[0].jenis, "CADANGAN BODY");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/test_scan_gemini.test.js`
Expected: FAIL — `thinkingConfig` belum ada dan timeout pada model pertama langsung melempar tanpa memanggil `MODELS[1]`.

- [ ] **Step 3: Update `buildRequest` and `readTable` in `pages/scan/gemini.js`**

1. Di `buildRequest(imageBase64)`, tambahkan `thinkingConfig: { thinkingLevel: "MEDIUM" }` di dalam `generationConfig`.
2. Di `readTable`, hitung `deadline = Date.now() + timeoutMs`, `let timedOut = false;`, `let sawBusy = false;`.
3. Untuk tiap indeks `i` di `models`:
   - Hitung `remaining = Math.max(1, deadline - Date.now())`.
   - Hitung `attemptMs = i < models.length - 1 ? Math.max(1, Math.floor(remaining * 0.75)) : remaining` (memberi `gemini-3.8-flash` ~90 detik pada timeout 120 detik dan menyisakan ~30 detik untuk `gemini-3.5-flash-lite`; jika model pertama gagal cepat 404/429/503, model kedua mendapat hampir seluruh `timeoutMs`).
   - Pakai `signal: AbortSignal.timeout(attemptMs)`.
   - Jika `fetchImpl` atau `res.json()` melempar dengan `isTimeout(error)`: set `timedOut = true; continue;`.
   - Jika status `429` atau `503`: set `sawBusy = true; continue;`.
   - Jika status `404`: `notFound += 1; continue;`.
4. Setelah loop selesai:
   - Jika `notFound > 0 && notFound === models.length`: lempar `ScanError("http", "Gemini: model tidak ditemukan. Hubungi pengelola aplikasi.")`.
   - Jika `sawBusy`: lempar `ScanError("busy", "Gemini sedang sibuk atau kuota habis. Coba lagi beberapa saat.")`.
   - Jika `timedOut`: lempar `timeoutError(timeoutMs)` (tetap menampilkan total `Math.round(timeoutMs / 1000)` detik).
   - Selain itu: lempar `ScanError("busy", ...)`.

- [ ] **Step 4: Run tests to verify pass**

Run: `node --test tests/*.test.js`
Expected: PASS (seluruh unit test JS lulus, exit 0).

- [ ] **Step 5: Stage & handoff to Reviewer**

Ikuti protokol `.agents/roles/coder.md` dan `.rules/protocol-inbox.md` (stage file task, lengkapi bukti termasuk fase merah, kirim handoff ke `.agents/inbox/reviewer.md`).

---

### Task 2 (`T-025`): Theme Controller (`corporate`/`sunset`), Tombol Reload Bulat, Alert Privasi, & Skeleton Loading

**Files:**
- Create: `js/theme.js`
- Create: `tests/test_theme.test.js`
- Modify: `index.html:1-30`
- Modify: `css/app.css:1-45`
- Modify: `js/app.js:1-157`
- Modify: `pages/scan/scan.js:1-350`
- Modify: `sw.js:1-60`
- Modify: `tests/browser/search_check.html:1-20`
- Modify: `tests/test_pwa_assets.test.js:1-315`
- Modify: `tests/browser/pwa_scenario.mjs:1-360`
- Modify: `tests/browser/scan_scenario.mjs:1-325`
- Modify: `tests/browser/search_scenario.mjs:155-250`

**Interfaces:**
- Produces in `js/theme.js`:
  - `STORAGE_KEY = "spkrt-theme"`, `LIGHT_THEME = "corporate"`, `DARK_THEME = "sunset"`
  - `resolveTheme({ stored, prefersDark }): "corporate" | "sunset"`
  - `applyTheme(doc: Document, theme: "corporate" | "sunset"): void`
  - `initThemeController({ doc?, win?, storage?, checkbox }): { getTheme(): string, destroy(): void }`

- [ ] **Step 1: Write the failing unit tests for `js/theme.js` and PWA assets**

Buat `tests/test_theme.test.js`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { DARK_THEME, LIGHT_THEME, STORAGE_KEY, applyTheme, initThemeController, resolveTheme } from "../js/theme.js";

test("resolveTheme mengikuti tersimpan bila sah dan jatuh ke preferensi perangkat bila rusak/kosong", () => {
  assert.equal(resolveTheme({ stored: "corporate", prefersDark: true }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "sunset", prefersDark: false }), DARK_THEME);
  assert.equal(resolveTheme({ stored: "synthwave", prefersDark: true }), DARK_THEME);
  assert.equal(resolveTheme({ stored: null, prefersDark: false }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "", prefersDark: true }), DARK_THEME);
});

test("applyTheme memperbarui data-theme, meta color-scheme, dan meta theme-color", () => {
  const attrs = new Map();
  const makeMeta = (init) => ({
    attrs: new Map(Object.entries(init)),
    getAttribute(k) { return this.attrs.get(k); },
    setAttribute(k, v) { this.attrs.set(k, v); },
  });
  const scheme = makeMeta({ content: "light" });
  const themeColor = makeMeta({ content: "#ffffff" });
  const doc = {
    documentElement: { dataset: {}, setAttribute: (k, v) => attrs.set(k, v) },
    querySelector: (sel) => (sel.includes("color-scheme") ? scheme : sel.includes("theme-color") ? themeColor : null),
  };
  applyTheme(doc, DARK_THEME);
  assert.equal(doc.documentElement.dataset.theme, "sunset");
  assert.equal(scheme.getAttribute("content"), "dark");
  assert.notEqual(themeColor.getAttribute("content"), "#ffffff");
  applyTheme(doc, LIGHT_THEME);
  assert.equal(doc.documentElement.dataset.theme, "corporate");
  assert.equal(scheme.getAttribute("content"), "light");
  assert.equal(themeColor.getAttribute("content"), "#ffffff");
});

test("initThemeController menangani storage terblokir dan toggle checkbox", () => {
  const listeners = new Map();
  const checkbox = {
    checked: false,
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev) => listeners.delete(ev),
  };
  const scheme = { setAttribute() {} };
  const doc = { documentElement: { dataset: {} }, querySelector: () => scheme };
  const brokenStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  const ctrl = initThemeController({
    doc,
    win: { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) },
    storage: brokenStorage,
    checkbox,
  });
  assert.equal(ctrl.getTheme(), DARK_THEME);
  assert.equal(checkbox.checked, true);
  checkbox.checked = false;
  listeners.get("change")();
  assert.equal(ctrl.getTheme(), LIGHT_THEME);
  ctrl.destroy();
  assert.equal(STORAGE_KEY, "spkrt-theme");
});
```

Perbarui `tests/test_pwa_assets.test.js`:
- Tambahkan `"https://cdn.jsdelivr.net/npm/daisyui@5/themes.css"` ke `CDN_URLS`.
- Perbarui tes `2` untuk memastikan `index.html` tetap punya `data-theme="corporate"` (cadangan statis sebelum JS berjalan), memuat `daisyui@5/themes.css`, memakai `btn-circle` pada `data-role="update-button"`, dan memuat `input` `type="checkbox"` `class="theme-controller"` `value="sunset"`.

- [ ] **Step 2: Run unit tests to verify they fail**

Run: `node --test tests/test_theme.test.js tests/test_pwa_assets.test.js`
Expected: FAIL — `js/theme.js` belum ada, `themes.css` belum ada di `index.html` / `sw.js`.

- [ ] **Step 3: Implement `js/theme.js` and update `css/app.css`**

1. Buat `js/theme.js` dengan fungsi `resolveTheme`, `applyTheme` (`theme-color` `"#ffffff"` untuk `corporate`, warna latar `sunset` `"#121c22"` atau `getComputedStyle` jika tersedia), dan `initThemeController` (mengikat `checkbox` `change` dan `matchMedia("(prefers-color-scheme: dark)")` `change` bila belum ada pilihan tersimpan).
2. Perbarui `css/app.css`:
   - Hapus `:root { color-scheme: light; }` dan komentar lama tentang mode tunggal.
   - Pertahankan blok variabel `[data-theme=corporate]` dan tambahkan blok aturan kontras bertema:
     - `.kode-text, .cand-kode-text { color: var(--color-primary); }`
     - `[data-theme="corporate"] .kode-text { color: color-mix(in oklab, var(--color-primary) 90%, black); }`
     - `[data-theme="corporate"] .cand-kode-text { color: color-mix(in oklab, var(--color-primary) 85%, black); }`
     - `[data-theme="corporate"] .btn-scan-primary { --btn-color: color-mix(in oklab, var(--color-primary) 90%, black); }`
     - `[data-theme="corporate"] .btn-scan-success { --btn-color: color-mix(in oklab, var(--color-success) 85%, black); }`

- [ ] **Step 4: Update `index.html`, `js/app.js`, `sw.js`, and `tests/browser/search_check.html`**

1. Di `index.html` (dan `tests/browser/search_check.html`), tambahkan `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/daisyui@5/themes.css">` setelah `daisyui@5`.
2. Di header `index.html`:
   - Ubah `<button data-role="update-button" class="btn btn-circle size-11 min-h-11" type="button" aria-label="Cek Pembaruan" title="Cek Pembaruan">` berisi SVG ikon reload (`h-5 w-5`, `aria-hidden="true"`).
   - Tambahkan tepat di kanannya `<label class="swap swap-rotate size-11 min-h-11" data-role="theme-toggle">` berisi `<input type="checkbox" class="theme-controller" value="sunset" data-role="theme-input" aria-label="Ubah tema gelap atau terang" />` serta ikon matahari (`swap-off`, `h-7 w-7 fill-current`) dan ikon bulan (`swap-on`, `h-7 w-7 fill-current`) sesuai SVG dari permintaan user.
3. Di `js/app.js`: impor `initThemeController` dari `./theme.js` dan panggil `initThemeController({ storage, checkbox: byRole("theme-input") })` saat startup.
4. Di `sw.js`: naikkan `SHELL_VERSION = "v5"`, tambahkan `"./js/theme.js"` ke `LOCAL_ASSETS`, dan tambahkan `"https://cdn.jsdelivr.net/npm/daisyui@5/themes.css"` ke `CDN_ASSETS`.

- [ ] **Step 5: Update `pages/scan/scan.js` (alert privasi, skeleton loading, kelas tombol/kode bertema)**

1. Ubah `BTN_PRIMARY = "btn-primary btn-scan-primary"` dan `BTN_SUCCESS = "btn-success btn-scan-success"`.
2. Di `candOption`, ganti kelas `cand-kode` menjadi `"font-mono text-lg font-semibold cand-kode-text"`.
3. Ganti elemen `privacy` menjadi `<div role="alert" class="alert alert-warning" data-role="scan-privacy">` berisi ikon SVG peringatan (`xmlns="http://www.w3.org/2000/svg"`, `class="h-6 w-6 shrink-0 stroke-current"`, `aria-hidden="true"`) dan `<span>Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu.</span>`.
4. Tambahkan elemen `loadingBox` (`div` dengan `class="skeleton w-full p-4 flex flex-col gap-2"`, `hidden: true`, `data-role="scan-skeleton"`, `aria-live="polite"`, `aria-busy="true"`) berisi konten persegi panjang (`<span>Membaca tabel…</span>` + dua baris placeholder `h-3 w-3/4 rounded bg-base-300/60` dan `h-3 w-1/2 rounded bg-base-300/60`), disisipkan di `root` sebelum `status`.
5. Di `setBusy(value)`: set `loadingBox.hidden = !value` dan biarkan `status.textContent` kosong (hanya dipakai untuk pesan simpan draf gagal `UNSAVED`). Hapus konstanta `SENDING` lama jika tidak dipakai lagi.

- [ ] **Step 6: Update browser scenarios (`pwa_scenario.mjs`, `scan_scenario.mjs`, `search_scenario.mjs`)**

1. `tests/browser/pwa_scenario.mjs`:
   - Tambahkan `"js/theme.js"` ke `LOCAL_ASSETS` dan `"https://cdn.jsdelivr.net/npm/daisyui@5/themes.css"` ke `CDN_ASSETS`.
   - Perbarui `A1`: pada `colorScheme: "dark"` ter-emulasi, `data-theme` awal = `"sunset"` dan `colorScheme` terhitung = `"dark"`; klik `theme-toggle` mengubah ke `"corporate"` (`"light"`) dan bertahan sesudah reload; klik lagi kembali ke `"sunset"`.
   - Perbarui `A2`: cek lebar & tinggi `update-button` dan `theme-toggle` masing-masing `>= 44 px`.
   - Perbarui judul cek `B2` (`21 berkas lokal dan 5 URL CDN`).
2. `tests/browser/scan_scenario.mjs`:
   - `idle()`: tunggu `scan-skeleton` `hidden === true` (selain `scan-status` kosong).
   - `S1`: verifikasi `scan-privacy` ber-`role="alert"`, punya kelas `alert` dan `alert-warning`, punya `<svg>`, teks persis, dan berada tepat setelah wadah `pickers`.
   - `S7`: pada `mode = "hold"`, tunggu `scan-skeleton` tampil (`!hidden`), dan sesudah `release()` tunggu `scan-skeleton` tersembunyi kembali.
   - `warna` dan `S4`: verifikasi kelas `.btn-scan-success` / `.btn-scan-primary` dan `.cand-kode-text`, lalu ukur kontras `>= 4,5` baik di tema `corporate` maupun saat `document.documentElement.dataset.theme = "sunset"` (lalu kembalikan tema semula).
3. `tests/browser/search_scenario.mjs`:
   - Pertahankan `A1`-`A4` pada `search_check.html`, lalu tambahkan cek `A10`: saat `document.documentElement.dataset.theme = "sunset"`, luminans body `< 0.2` dan kontras `row-code` pertama `>= 4,5` (kembalikan ke `"corporate"` di akhir grup A).

- [ ] **Step 7: Run full verification suites**

Run:
1. `node --test tests/*.test.js`
2. `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`
3. `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` (dari salinan di luar `P:\` bila `EPERM` `tmp\webcheck` masih terjadi, sesuai `D-028` butir 5)
4. `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`
5. `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`

Expected: Seluruh unit test dan ketiga skenario browser PASS dengan exit 0.

- [ ] **Step 8: Stage & handoff to Reviewer**

Ikuti protokol `.agents/roles/coder.md` dan `.rules/protocol-inbox.md` (stage seluruh path task, verifikasi `git diff --cached --check`, lengkapi bukti, kirim handoff ke `.agents/inbox/reviewer.md`).
