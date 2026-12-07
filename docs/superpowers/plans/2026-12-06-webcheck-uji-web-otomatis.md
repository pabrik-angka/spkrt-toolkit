# Webcheck (Uji Web Otomatis) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memperluas runner `node tools/webcheck.mjs` menjadi alat uji web mandiri serbaguna via `run_command` (LocalBridge) — mendukung harness `spike_db.html` (`spike`), inspeksi ad-hoc halaman lokal maupun URL `http`/`https` (`check`), dan skenario E2E (`run`) — agar agent bisa mengecek dan memperbaiki bug web tanpa MCP `browser_*` maupun salin-tempel manual dari user.

**Architecture:** Mempertahankan arsitektur Zero-Build yang sudah ada (`webcheck-server.mjs` port 0, `webcheck-data.mjs` untuk DB spike, `webcheck-report.mjs` fungsi murni, Playwright `1.52.0` di luar repo lewat `WEBCHECK_PW_DIR`), lalu menambahkan parser argumen terpisah (`webcheck-args.mjs`), formatter laporan mode `check` di `webcheck-report.mjs`, serta dispatch 3 mode di `tools/webcheck.mjs` (`spike`, `check`, `run`). Aturan `.rules/web-testing.md` dan `.rules/core.md` diperbarui agar `webcheck` menjadi jalur utama seluruh uji web dan `browser_*` MCP hanya bersifat opsional bila tersedia.

**Tech Stack:** Node `v24` (modul bawaan: `node:http`, `node:fs`, `node:path`, `node:os`, `node:child_process`, `node:module`, `node:url`, `node:test`), Playwright `1.52.0` (di luar repo pada `WEBCHECK_PW_DIR`), Python (`tools/build_spike_dbs.py`), `node --test`.

**Spec:** [2026-12-06-webcheck-uji-web-otomatis-design.md](../specs/2026-12-06-webcheck-uji-web-otomatis-design.md) *(catatan: perlu disinkronkan setelah plan Pendekatan 1 ini disetujui user)*.

## Global Constraints

- **Zero Build (`D-001`):** tanpa `package.json`, tanpa `npm install` ke repo (`P:\My Drive` gagal `EBADF`/`EPERM`); seluruh kode runner hanya memakai modul bawaan Node, sedangkan Playwright dimuat dari `WEBCHECK_PW_DIR` (default `<home>\spike-runner`).
- **Setup LocalBridge:** agent chat hanya mengakses `run_command` (tanpa `browser_*` dari `.vscode/mcp.json`); uji web tidak boleh bergantung pada `browser_*`.
- **Playwright `1.52.0`** dipin, `channel: "chromium"`, `headless: true`, profil Chromium memakai folder sementara baru per run dan selalu dihapus di `finally`.
- **Nama file:** semua modul runner berawalan `webcheck-` (`tools/webcheck*.mjs`). DILARANG berakhiran `-test.mjs` atau berpola `*.test.*` kecuali berkas test (`tests/test_webcheck_*.test.js`). Skenario di `tests/browser/` juga tidak boleh berpola `*.test.*`.
- **Server lokal:** hanya `127.0.0.1` port `0`; tidak memulai server statis jika target `check` berupa URL `http://` atau `https://`.
- **Waktu:** 90000 ms per skenario/check (bisa ditimpa `WEBCHECK_TIMEOUT_MS` atau `--timeout`), 330000 ms total; timer pengawas `unref` 10000 ms setelah laporan dicetak keluar paksa dengan kode 2 bila ada handle bocor.
- **Kode keluar:** `0` lulus; `1` uji/check gagal atau ada `console.error`/`pageerror`/`requestfailed`/HTTP `>= 400`; `2` lingkungan bermasalah (`EnvError`: argumen tidak valid, Playwright/Chromium hilang, DB spike gagal dibangun).
- **Perintah uji:** `node --test` tanpa argumen untuk suite penuh; berkas tunggal `node --test tests/<berkas>`. Python: `C:\DevTools\WinPython\python\python.exe -B`.
- **Tidak disentuh:** `.vscode/mcp.json`, `data/master-komoditas.sqlite` (hash sebelum dan sesudah harus sama).
- **Commit hanya oleh Reviewer** (`.rules/core.md` butir 4). Hak tulis mengikuti `.agents/roles/*.md`; perubahan `.rules/*` dan `.agents/roles/*` diusulkan lewat `.agents/inbox/planner.md` atau diterapkan atas persetujuan user.

## Review Focus

- **Mode `check` / `run` tanpa data spike atau `master-komoditas.sqlite`:** `ensureSpikeData` hanya boleh berjalan pada mode `spike`, sehingga `check https://...` atau `check index.html` tetap jalan meski `.spike-data/` belum dibangun. Dipatok di Task 4 (`test_parse_mode_check_and_run_distinct_from_spike`) dan Task 6 (Step 3).
- **Nilai `--fill` memuat `=` (mis. query string atau token) dan format rusak:** `--fill "#q=a=b"` harus membelah hanya pada `=` pertama; format tanpa `=` atau selector kosong harus melempar `EnvError`. Dipatok di Task 4 (`test_parse_check_fill_splits_on_first_equals_and_rejects_malformed`).
- **Skema URL berbahaya (`file://`, `javascript:`) pada mode `check`:** target ber-skema selain `http://` dan `https://` wajib ditolak dengan `EnvError`, sementara path lokal tetap lewat server statis anti-traversal. Dipatok di Task 1 (`test_path_traversal_never_leaves_root`) dan Task 4 (`test_parse_check_rejects_non_http_schemes`).
- **Halaman `check` selesai dimuat tetapi memicu `console.error`, `pageerror`, `requestfailed`, atau HTTP `>= 400`:** tetap gagal (`ok: false`, exit code 1) dan menulis artefak `.log`, `.dom.txt`, `.png` (kecuali `404` untuk `/favicon.ico` agar halaman statis sederhana tidak false-positive). Dipatok di Task 5 (`test_summarize_check_fails_on_console_error_or_http_error`).
- **`master-komoditas.sqlite` dibangun ulang & Playwright/Chromium hilang:** manifest basi memicu rebuild otomatis di mode `spike`; Playwright/Chromium hilang berhenti dengan `ENV ERROR` dan kode keluar 2, bukan stack trace. Dipatok di Task 3 (`test_needs_rebuild_when_master_size_differs`) dan Task 6 (Step 5).

---

## File Structure

| File | Status | Tanggung jawab |
| --- | --- | --- |
| `tools/webcheck-server.mjs` | Sudah ada | Server statis `127.0.0.1` port 0, MIME benar, anti path traversal |
| `tools/webcheck-data.mjs` | Sudah ada | `EnvError`, `needsRebuild`, `ensureSpikeData` untuk DB spike |
| `tools/build_spike_dbs.py` | Sudah ada | Pembuat DB B dan B' ke `.spike-data/` |
| `tools/webcheck-args.mjs` | Baru (Task 4) | Parser murni argumen CLI: mode `spike`, `check`, dan `run` + validasi URL/flag |
| `tools/webcheck-report.mjs` | Ubah (Task 5) | Fungsi murni laporan mode `spike`/`run` + `summarizeCheck`, `formatCheckReport`, `exitCodeForCheck` |
| `tools/webcheck.mjs` | Ubah (Task 6) | CLI orkestrator untuk 3 mode (`spike`, `check`, `run`), artefak `tmp/webcheck/`, watchdog |
| `tests/browser/smoke_check_scenario.mjs` | Baru (Task 7) | Contoh modul skenario E2E untuk memverifikasi mode `run` |
| `tests/test_webcheck_server.test.js`, `tests/test_webcheck_data.test.js`, `tests/test_webcheck_args.test.js`, `tests/test_webcheck_report.test.js` | Ada + Tambah | Unit test `node --test` |
| `.rules/web-testing.md`, `.rules/core.md`, `.memory/decisions.md` | Ubah (Task 8) | Jadikan `webcheck` jalur utama seluruh uji web; `browser_*` opsional |

---

### Task 1–3: Modul fondasi yang sudah ada di working tree (pertahankan & verifikasi)

Komponen berikut sudah diimplementasikan pada sesi sebelumnya dan harus tetap hijau sebelum serta sesudah perubahan lanjutan:

- **Task 1 (`tools/webcheck-server.mjs`, `tests/test_webcheck_server.test.js`):** `startStaticServer(rootDir, { host = "127.0.0.1", port = 0 })` → `{ url, port, close() }`.
- **Task 2 (`tools/webcheck-report.mjs`, `tests/test_webcheck_report.test.js`):** `summarizeScenario`, `formatReport`, `exitCodeFor`.
- **Task 3 (`tools/webcheck-data.mjs`, `tools/build_spike_dbs.py`, `tests/test_webcheck_data.test.js`):** `EnvError`, `needsRebuild`, `ensureSpikeData`.

- [ ] **Step 1: Verifikasi fondasi tetap hijau sebelum mengubah apa pun**

Run: `node --test tests/test_webcheck_server.test.js tests/test_webcheck_report.test.js tests/test_webcheck_data.test.js`
Expected: semua test di ketiga berkas lulus (`fail 0`).

---

### Task 4: Parser argumen CLI & dispatch mode (`webcheck-args.mjs`)

**Files:**
- Create: `tools/webcheck-args.mjs`
- Test: `tests/test_webcheck_args.test.js`

**Interfaces:**
- Consumes: `EnvError` dari `tools/webcheck-data.mjs`.
- Produces: `parseWebcheckArgs(argv: string[]): { mode: "spike", scenarios: string[] } | { mode: "check", target: string, isUrl: boolean, steps: CheckStep[], reloadOffline: boolean, timeoutMs: number | null } | { mode: "run", scriptPath: string }`
  - `CheckStep = { type: "click", selector: string } | { type: "fill", selector: string, value: string } | { type: "waitFor", selector: string } | { type: "waitText", text: string }`

Aturan `parseWebcheckArgs`:
- `[]` atau `["spike"]` → `{ mode: "spike", scenarios: ["opfs", "resume", "memory"] }`.
- `["spike", "a,b"]` atau `["a,b"]` (kompatibel mundur) → `{ mode: "spike", scenarios: ["a", "b"] }`; setiap nama skenario harus cocok `/^[\w-]+$/`, selain itu lempar `EnvError`.
- `["check", target, ...flags]`:
  - `target` wajib ada. Jika `target` memuat `://` (atau diawali `http:`/`https:`/`file:`/`javascript:`/`data:`), validasi lewat `new URL(target)` dan izinkan HANYA `protocol === "http:" || protocol === "https:"` (`isUrl: true`); selain itu lempar `EnvError`. Jika tidak memuat skema, `isUrl: false` dan pangkas awalan `/` berlebih (`target.replace(/^\/+/, "")`), tolak bila kosong.
  - Flag yang didukung (berurutan ke `steps`): `--click <selector>`, `--fill <selector>=<value>` (belah pada `=` pertama; wajib ada `=` dan selector non-kosong), `--wait-for <selector>`, `--wait-text <text>`, `--reload-offline`, `--timeout <ms>` (bilangan bulat `> 0`). Flag tak dikenal atau kekurangan nilai melempar `EnvError`.
- `["run", scriptPath]`: `scriptPath` wajib non-kosong dan berakhir `.mjs` atau `.js`; argumen berlebih atau tidak valid melempar `EnvError`.

- [ ] **Step 1: Tulis test yang gagal** di `tests/test_webcheck_args.test.js`

```javascript
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWebcheckArgs } from "../tools/webcheck-args.mjs";
import { EnvError } from "../tools/webcheck-data.mjs";

test("test_parse_default_and_legacy_spike_args", () => {
  assert.deepEqual(parseWebcheckArgs([]), { mode: "spike", scenarios: ["opfs", "resume", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["spike"]), { mode: "spike", scenarios: ["opfs", "resume", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["spike", "opfs,memory"]), { mode: "spike", scenarios: ["opfs", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["opfs,resume"]), { mode: "spike", scenarios: ["opfs", "resume"] });
});

test("test_parse_mode_check_and_run_distinct_from_spike", () => {
  const c = parseWebcheckArgs(["check", "/index.html", "--wait-text", "Cari", "--reload-offline", "--timeout", "15000"]);
  assert.equal(c.mode, "check");
  assert.equal(c.target, "index.html");
  assert.equal(c.isUrl, false);
  assert.equal(c.reloadOffline, true);
  assert.equal(c.timeoutMs, 15000);
  assert.deepEqual(c.steps, [{ type: "waitText", text: "Cari" }]);

  const r = parseWebcheckArgs(["run", "tests/browser/smoke_check_scenario.mjs"]);
  assert.deepEqual(r, { mode: "run", scriptPath: "tests/browser/smoke_check_scenario.mjs" });
});

test("test_parse_check_accepts_http_and_https_urls", () => {
  const u1 = parseWebcheckArgs(["check", "http://127.0.0.1:8000/index.html"]);
  assert.equal(u1.isUrl, true);
  assert.equal(u1.target, "http://127.0.0.1:8000/index.html");

  const u2 = parseWebcheckArgs(["check", "https://example.com/path?a=1"]);
  assert.equal(u2.isUrl, true);
});

test("test_parse_check_rejects_non_http_schemes", () => {
  for (const bad of ["file:///C:/secret.txt", "javascript:alert(1)", "ftp://example.com"]) {
    assert.throws(() => parseWebcheckArgs(["check", bad]), EnvError);
  }
});

test("test_parse_check_fill_splits_on_first_equals_and_rejects_malformed", () => {
  const parsed = parseWebcheckArgs(["check", "index.html", "--fill", "#q=a=b&c=1", "--click", "button", "--wait-for", ".card"]);
  assert.deepEqual(parsed.steps, [
    { type: "fill", selector: "#q", value: "a=b&c=1" },
    { type: "click", selector: "button" },
    { type: "waitFor", selector: ".card" },
  ]);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--fill", "no_equals"]), EnvError);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--fill", "=val"]), EnvError);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--unknown"]), EnvError);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test tests/test_webcheck_args.test.js`
Expected: gagal, `Cannot find module '../tools/webcheck-args.mjs'`.

- [ ] **Step 3: Implementasikan `parseWebcheckArgs(argv)` di `tools/webcheck-args.mjs`** sesuai aturan dan interface di atas.

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `node --test tests/test_webcheck_args.test.js`
Expected: 5 test lulus (`fail 0`).

- [ ] **Step 5: Serahkan ke Reviewer**

Stage: `tools/webcheck-args.mjs`, `tests/test_webcheck_args.test.js`. Pesan commit: `feat(webcheck): parser argumen untuk mode spike, check, dan run`.

---

### Task 5: Laporan mode `check` (`webcheck-report.mjs`)

**Files:**
- Modify: `tools/webcheck-report.mjs`
- Modify: `tests/test_webcheck_report.test.js`

**Interfaces:**
- Produces (tambahan di `tools/webcheck-report.mjs`):
  - `summarizeCheck(input: { target: string, status: number | null, title: string | null, domText: string | null, extra: string[], failedResponses: string[], error: string | null }): CheckResult`
  - `CheckResult = { target: string, ok: boolean, status: number | null, title: string, domPreview: string, extra: string[], failedResponses: string[], error: string | null }`
  - `formatCheckReport(result: CheckResult, ctx: { browser: string, artifactBase: string }): string`
  - `exitCodeForCheck(result: CheckResult): 0 | 1`

Aturan `summarizeCheck`:
- `ok` bernilai `true` HANYA jika `error === null`, `status !== null && status >= 200 && status < 400`, `extra.length === 0`, dan `failedResponses.length === 0`.
- `domPreview`: `domText ?? ""` dirapikan baris kosong berlebih lalu dipotong ke maks `1500` karakter dan maks `25` baris (bila terpotong tambahkan `... (terpotong; lihat .dom.txt)`).
- Format `formatCheckReport` (dipatok untuk grep agent):
  - Baris 1: `webcheck-check: <target> | <browser>`
  - Baris 2: `<PASS|FAIL> status=<status ?? "-"> title=<JSON.stringify(title)> console_or_page_errors=<extra.length> http_errors=<failedResponses.length>`
  - Bila ada `error`: `  error: <error>`
  - Tiap `extra` (maks 10): `  browser: <item>`
  - Tiap `failedResponses` (maks 10): `  http: <item>`
  - Baris artefak: `  artifacts: <artifactBase>.log  dom: <artifactBase>.dom.txt  screenshot: <artifactBase>.png`
  - Jika `domPreview` tidak kosong: `  dom_preview:` lalu tiap baris `domPreview` diindentasi `    `
  - Baris terakhir: `RESULT: check lulus` atau `RESULT: check gagal`

- [ ] **Step 1: Tambah test gagal ke `tests/test_webcheck_report.test.js`**

```javascript
test("test_summarize_check_passes_only_when_clean", () => {
  const ok = summarizeCheck({
    target: "http://127.0.0.1:5000/index.html",
    status: 200,
    title: "SPKRT",
    domText: "Cari Komoditas\nKelompok 01",
    extra: [],
    failedResponses: [],
    error: null,
  });
  assert.equal(ok.ok, true);
  assert.equal(exitCodeForCheck(ok), 0);
});

test("test_summarize_check_fails_on_console_error_or_http_error", () => {
  const r1 = summarizeCheck({
    target: "index.html",
    status: 200,
    title: "SPKRT",
    domText: "Isi",
    extra: ["console.error: ReferenceError: x is not defined"],
    failedResponses: [],
    error: null,
  });
  assert.equal(r1.ok, false);
  assert.equal(exitCodeForCheck(r1), 1);

  const r2 = summarizeCheck({
    target: "index.html",
    status: 200,
    title: "SPKRT",
    domText: "Isi",
    extra: [],
    failedResponses: ["404 http://127.0.0.1:5000/js/missing.js"],
    error: null,
  });
  assert.equal(r2.ok, false);

  const r3 = summarizeCheck({
    target: "https://example.com/nope",
    status: 404,
    title: "Not Found",
    domText: "Not Found",
    extra: [],
    failedResponses: [],
    error: null,
  });
  assert.equal(r3.ok, false);
});

test("test_format_check_report_contains_pinned_strings_and_truncates_dom", () => {
  const longDom = Array.from({ length: 40 }, (_, i) => `Baris ${i}`).join("\n");
  const res = summarizeCheck({
    target: "https://example.com",
    status: 200,
    title: "Example",
    domText: longDom,
    extra: ["pageerror: boom"],
    failedResponses: ["500 https://example.com/api"],
    error: null,
  });
  const out = formatCheckReport(res, { browser: "Chromium 136 headless", artifactBase: "tmp/webcheck/check-example" });
  const lines = out.split("\n");
  assert.equal(lines[0], "webcheck-check: https://example.com | Chromium 136 headless");
  assert.ok(lines[1].startsWith('FAIL status=200 title="Example" console_or_page_errors=1 http_errors=1'));
  assert.ok(lines.includes("  browser: pageerror: boom"));
  assert.ok(lines.includes("  http: 500 https://example.com/api"));
  assert.ok(lines.includes("  artifacts: tmp/webcheck/check-example.log  dom: tmp/webcheck/check-example.dom.txt  screenshot: tmp/webcheck/check-example.png"));
  assert.ok(out.includes("(terpotong; lihat .dom.txt)"));
  assert.equal(lines.at(-1), "RESULT: check gagal");
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `node --test tests/test_webcheck_report.test.js`
Expected: gagal, `summarizeCheck` / `formatCheckReport` / `exitCodeForCheck` belum diekspor.

- [ ] **Step 3: Implementasikan `summarizeCheck`, `formatCheckReport`, `exitCodeForCheck` di `tools/webcheck-report.mjs`** (tetap fungsi murni tanpa I/O).

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `node --test tests/test_webcheck_report.test.js`
Expected: seluruh test (lama + 3 baru) lulus (`fail 0`).

- [ ] **Step 5: Serahkan ke Reviewer**

Stage: `tools/webcheck-report.mjs`, `tests/test_webcheck_report.test.js`. Pesan commit: `feat(webcheck): ringkasan dan laporan untuk mode check`.

---

### Task 6: Perluas CLI `tools/webcheck.mjs` untuk mode `spike`, `check`, dan `run`

**Files:**
- Modify: `tools/webcheck.mjs`

**Interfaces:**
- Consumes: `parseWebcheckArgs` (Task 4), `summarizeCheck`, `formatCheckReport`, `exitCodeForCheck`, `summarizeScenario`, `formatReport`, `exitCodeFor` (Task 2 & 5), `startStaticServer` (Task 1), `ensureSpikeData`, `EnvError` (Task 3).
- Produces: CLI `node tools/webcheck.mjs` mendukung:
  1. `node tools/webcheck.mjs` / `spike [s1,s2,...]` → perilaku `spike_db.html` tetap identik.
  2. `node tools/webcheck.mjs check <path-atau-url> [--click sel] [--fill sel=val] [--wait-for sel] [--wait-text txt] [--reload-offline] [--timeout ms]` → buka halaman lokal atau `http`/`https`, jalankan langkah berurutan, tangkap `pageerror`/`console.error`/`requestfailed`/HTTP `>= 400` (kecuali `404` pada `/favicon.ico`), tulis `.log`, `.dom.txt`, dan `.png` di `tmp/webcheck/`, cetak `formatCheckReport`.
  3. `node tools/webcheck.mjs run <path-skenario.mjs>` → muat modul E2E lewat `import(pathToFileURL(absPath).href)` yang mengekspor `name?: string` dan `async function run({ page, context, baseUrl, root, timeout })` → mengembalikan `{ pass: number, fail: number, logText: string }`, lalu dirangkum oleh `summarizeScenario` & `formatReport`.

Aturan penting di `tools/webcheck.mjs`:
- `ensureSpikeData({ root: ROOT })` dipanggil **HANYA** saat `parsed.mode === "spike"`.
- `startStaticServer(ROOT)` dipanggil pada `spike`, `run`, dan `check` ketika `!parsed.isUrl`; untuk `check` URL `http`/`https`, server statis lokal TIDAK dinyalakan.
- Pada mode `check`, bila `parsed.reloadOffline` aktif: setelah navigasi awal dan `steps` selesai, tunggu singkat jika `navigator.serviceWorker` ada (maks 5000 ms agar tidak menggantung di halaman tanpa SW), lalu `await context.setOffline(true)` dan `await page.reload({ waitUntil: "load", timeout })`.
- `finally` selalu menutup `context`, menutup `server` (jika ada), dan menghapus folder sementara `profile`; `armWatchdog()` tetap aktif sesudah laporan.

- [ ] **Step 1: Perbarui `tools/webcheck.mjs`** sesuai interface dan aturan di atas.

- [ ] **Step 2: Jalankan sintaks check & suite unit test**

Run: `node --check tools/webcheck.mjs` dan `node --test`
Expected: `node --check` exit 0; seluruh unit test lulus; `tools/webcheck.mjs` tidak ikut dieksekusi sebagai test.

- [ ] **Step 3: Verifikasi jalur `EnvError` (tanpa Playwright di folder palsu) untuk `spike` dan `check`**

Run (`powershell.exe`):
`$env:WEBCHECK_PW_DIR='C:\tidak-ada\'; node tools/webcheck.mjs check https://example.com; $c=$LASTEXITCODE; Remove-Item Env:WEBCHECK_PW_DIR; exit $c`
Expected: kode keluar `2` dan keluaran `ENV ERROR: Playwright tidak ditemukan di C:\tidak-ada\...` tanpa mencoba membangun DB spike.

- [ ] **Step 4: Serahkan ke Reviewer**

Stage: `tools/webcheck.mjs`. Pesan commit: `feat(webcheck): dukung mode spike, check http/https, dan run skenario`.

---

### Task 7: Prasyarat Playwright lokal per mesin & verifikasi nyata (`spike`, `check`, `run`)

**Files:**
- Create: `tests/browser/smoke_check_scenario.mjs`

**Catatan lingkungan (wajib persetujuan user sebelum instalasi):**
Mesin ini (`C:\Users\wirjo`) belum memiliki folder Playwright di `<home>\spike-runner`. Karena `P:\My Drive` tidak mendukung `npm install` (`EBADF`/`EPERM`), pemasangan dilakukan satu kali di luar repo.

- [ ] **Step 1: Buat skenario uji ringan `tests/browser/smoke_check_scenario.mjs`** untuk membuktikan mode `run`: membuka `${baseUrl}/tests/browser/spike_db.html?s=reset` (atau halaman statis lokal yang ada), memeriksa judul/elemen `<pre id="log">` terisi dan tanpa error, lalu mengembalikan `{ pass: 1, fail: 0, logText: "PASS smoke_run: halaman reset terbuka\n" }`.

- [ ] **Step 2: Minta persetujuan user untuk memasang Playwright `1.52.0` + Chromium di `<home>\spike-runner`** (bila belum ada)

Perintah yang dijalankan di folder `%USERPROFILE%\spike-runner`:
`npm install playwright@1.52.0`
`npx playwright install chromium`

- [ ] **Step 3: Uji mode `spike` (jalur penuh `spike_db.html`)**

Run: `node tools/webcheck.mjs`
Expected: kode keluar `0`, baris `PASS opfs`, `PASS resume`, `PASS memory`, `RESULT: semua 3 skenario lulus`, tanpa baris `PERINGATAN:`.

- [ ] **Step 4: Uji mode `check` pada file lokal & URL `http`/`https` (serta jalur gagal)**

Run:
1. `node tools/webcheck.mjs check tests/browser/spike_db.html?s=reset --wait-text "reset"` → Expected: kode keluar `0`, `RESULT: check lulus`, berkas `tmp/webcheck/check-*.dom.txt` dan `.png` terbuat.
2. `node tools/webcheck.mjs check https://example.com --wait-text "Example Domain"` → Expected: kode keluar `0`, `RESULT: check lulus` (bila ada koneksi internet; catat jika jaringan sandbox/mesin dibatasi).
3. `node tools/webcheck.mjs check halaman-tidak-ada.html` → Expected: kode keluar `1`, `FAIL status=404`, `RESULT: check gagal`, proses kembali sendiri tanpa menggantung.

- [ ] **Step 5: Uji mode `run`**

Run: `node tools/webcheck.mjs run tests/browser/smoke_check_scenario.mjs`
Expected: kode keluar `0`, `PASS smoke_check_scenario`, `RESULT: semua 1 skenario lulus`.

- [ ] **Step 6: Verifikasi tidak ada proses Chromium/server tertinggal**

Run (`powershell.exe`): `Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '*ms-playwright*' }`
Expected: keluaran kosong.

- [ ] **Step 7: Serahkan ke Reviewer**

Stage: `tests/browser/smoke_check_scenario.mjs`. Pesan commit: `test(webcheck): skenario smoke dan verifikasi mode check/run`.

---

### Task 8: Sinkronkan aturan agent agar tidak bergantung pada `browser_*` MCP

**Files:**
- Modify: `.rules/web-testing.md`, `.rules/core.md`, `.agents/roles/coder.md`, `.agents/roles/reviewer.md`, `.agents/roles/planner.md`
- Propose update via `.agents/inbox/planner.md` untuk `.memory/decisions.md`

- [ ] **Step 1: Perbarui `.rules/web-testing.md`:**
  - Ubah judul/pembuka menjadi prosedur runner `webcheck` untuk **semua** uji web via `run_command` (LocalBridge):
    - `node tools/webcheck.mjs` / `spike` untuk `tests/browser/spike_db.html` (`T-006`).
    - `node tools/webcheck.mjs check <path-atau-url> [opsi]` untuk inspeksi cepat halaman aplikasi, URL `http`/`https`, UI, error konsol/network, dan screenshot.
    - `node tools/webcheck.mjs run <skenario.mjs>` untuk skenario E2E berulang (`T-007`..`T-010`, termasuk uji offline PWA `--reload-offline`).
  - Turunkan bagian MCP `browser_*` menjadi bagian pendek **Opsional (hanya jika tool `browser_*` tersedia di sesi)** — tegaskan bahwa di setup LocalBridge, ketiadaan `browser_*` BUKAN alasan `blocked` atau minta user buka browser manual.
- [ ] **Step 2: Perbarui `.rules/core.md` dan `.agents/roles/{coder,reviewer,planner}.md`:**
  - Bagian "Pengujian web" / "GERBANG (uji web)" merujuk pada 3 mode `node tools/webcheck.mjs` (`spike`, `check`, `run`) sebagai alat mandiri via `run_command`; gunakan `check` atau `run` untuk halaman UI baru tanpa menunggu harness `spike_db.html` atau `browser_*`.
- [ ] **Step 3: Catat keputusan di `.memory/decisions.md`** (atau kirim lewat `.agents/inbox/planner.md` sesuai aturan hak tulis): bahwa uji web mandiri melalui LocalBridge memakai `node tools/webcheck.mjs` (`spike` / `check` / `run`) sebagai jalur utama untuk semua halaman `http`/`https` dan PWA, sementara `browser_*` MCP bersifat opsional.
- [ ] **Step 4: Verifikasi akhir**

Run: `node --test` dan cek `git status`
Expected: seluruh unit test lulus; `.vscode/mcp.json` dan `data/master-komoditas.sqlite` tidak berubah.

- [ ] **Step 5: Serahkan ke Reviewer**

Stage: `.rules/web-testing.md`, `.rules/core.md`, `.agents/roles/coder.md`, `.agents/roles/reviewer.md`, `.agents/roles/planner.md`, `.memory/decisions.md` (dan `.agents/inbox/planner.md` tidak di-stage karena di-gitignore). Pesan commit: `docs(webcheck): jadikan webcheck runner serbaguna jalur utama uji web`.
