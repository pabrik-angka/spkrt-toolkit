# Migrasi Vite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development atau
> superpowers:executing-plans, task demi task. Langkah memakai checkbox (`- [ ]`).

**Goal:** SPKRT Toolkit berjalan di Vite + React (ReUI/shadcn) dengan perilaku dan data petugas yang sama.

**Architecture:** Logika tanpa DOM dipindah apa adanya ke `lib/`, `services/`, dan `features/*/domain|data`.
Hanya UI yang ditulis ulang. Service worker tetap buatan sendiri; Vite hanya menyuntik daftar precache.

**Tech Stack:** TypeScript (`tsc --noEmit`), Vite, React, Tailwind CSS 4, shadcn/ui + ReUI (Base UI), vite-plugin-pwa, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-migrasi-vite-design.md`

## Global Constraints
- Semua kerja di branch `migrasi-vite`, salinan di luar Google Drive. `main` tidak disentuh sampai Task 9.
- Branch dibuat sekarang. Urutan: T-050, T-051, T-059, T-052, T-053, T-054, T-057, T-055, T-056, T-058. Pindah ke `main` hanya bila fitur setara. T-049 dikerjakan sesudah migrasi.
- Versi paket dipin exact (tanpa `^`), rilis berumur minimal 14 hari; `package-lock.json` di-commit.
- `base: './'`. TypeScript `.ts`/`.tsx`, `"tsx": true`, style `base-nova`.
- `lib/`, `services/`, `features/*/domain`, `features/*/data`: tanpa React, impor relatif berakhiran `.ts`.
- `.tsx` hanya untuk berkas berisi JSX; logika dan tes `.ts` (D-060).
- `app` mengimpor fitur hanya lewat `features/<nama>/index.ts`.
- Arah impor: `app` -> `features` -> `components`/`services` -> `lib`; fitur tidak saling impor.
- Nama data tidak berubah: `spkrt-lembar`, `spkrt-data-v1`, `/spkrt-sahpool`, semua kunci `spkrt-*`, `sw.js`.
- `data-role` lama dipertahankan. Teks UI disalin persis. Target sentuh >= 44 px. Tanpa `innerHTML`.
- Kontras teks >= 4,5:1 di kedua tema.
- Tes: `node --test "tests/*.test.js"` sampai Task 2, `"tests/*.test.ts"` mulai Task 2b. Skenario: `npm run build`, lalu
  `WEBCHECK_ROOT=dist node tools/webcheck.mjs run <skenario>` (PowerShell: `$env:WEBCHECK_ROOT='dist'`).
- Mulai Task 2b, tiap task wajib lulus `npm run typecheck`.
- Komponen: ReUI bila ada yang cocok, kalau tidak shadcn/ui; primitif Base UI saja.
- Commit per task oleh Reviewer, pesan diawali ID task (`.rules/protocol-inbox.md`).

## Review Focus
1. HP dengan SW lama `v14` menerima build baru: cache `spkrt-shell-v14` terhapus sesudah aktif, data utuh (Task 8).
2. Draf scan dan data RT buatan versi lama terbaca di UI baru (Task 6 dan 7).
3. Offline sesudah update: DB dan `rules/blok-iv1.json` tetap terbuka (Task 8).
4. "Update aplikasi" ditekan saat deploy belum selesai: versi tidak ditandai terpasang (Task 8).
5. Tema `sunset` tersimpan dari versi lama tetap gelap saat pertama dibuka (Task 4).

---

### Task 0: Izin dan aturan (Planner, dengan persetujuan USER)
**Files:** Modify: `.rules/core.md`, `.rules/web-testing.md`, `.agents/roles/coder.md`, `.agents/roles/reviewer.md`, `.memory/{decisions,index,project,architecture,PRODUCT,DESIGN,tasks}.md`, `START.md` (baris Stack dan Status).

- [ ] Catat D-059 (menggantikan D-001; mengubah D-041 cara tema dan D-045 cara deploy).
- [ ] Coder boleh menulis `src/`, `public/`, `package.json`, `package-lock.json`, berkas konfigurasi di akar, `index.html`, `.github/workflows/`.
- [ ] Aturan uji: tambah `npm ci`, `npm run typecheck`, `npm run build` sebagai perintah baku.
- [ ] Daftarkan T-050 sampai T-059 di `tasks.md`; T-039 sampai T-047 `blocked` (menunggu migrasi; plan lamanya memakai path lama dan harus disesuaikan).
### Task 1 (T-050): Kerangka Vite dan uji kelayakan
**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `components.json`, `src/main.tsx`,
  `src/app/App.tsx`, `src/styles/index.css`, `src/components/ui/button.tsx`, `src/lib/utils.ts`
- Modify: `index.html` (ganti isi), `.gitignore` (tambah `node_modules/`, `dist/`, `doc/scan/`)
- Delete: `sw.js`, `tests/test_pwa_assets.test.js` (diganti di Task 8)

**Interfaces:** Produces: alias `@/` -> `src/`; skrip `dev`, `build`, `preview`, `test`.

- [ ] Pasang Vite, React, Tailwind 4; `vite.config.ts`: `base: './'`, `worker: { format: 'es' }`, alias `@`.
- [ ] `npx shadcn@latest init`, daftarkan `"@reui": "https://reui.io/r/{style}/{name}.json"`,
  `npx shadcn@latest add button @reui/badge`. Expected: berkas `.tsx` di `src/components/ui/`.
  Bila keluar `.jsx`, menarik Radix, atau gagal, STOP dan lapor Planner.
- [ ] Spike: impor sementara `js/db.js` di `App.tsx`, `npm run build && npm run preview`. Expected: worker
  memuat sqlite-wasm dari CDN tanpa galat console. Bila Vite gagal membundel impor CDN, STOP dan lapor.
- [ ] Hapus impor spike. `npm run build` exit 0; `node --test "tests/*.test.js"` semua lulus.

### Task 2 (T-051): Pindahkan logika murni
**Files (`git mv`):**

| Lama | Baru |
|---|---|
| `js/{db,db-worker,db-queries}.js` | `src/services/db/` |
| `js/sync.js`, `js/app-update.js` | `src/services/sync/`, `src/services/app-update/` |
| `pages/scan/gemini.js` | `src/services/gemini/` |
| `pages/search/format.js` | `src/lib/format.ts` |
| `pages/search/{controller,drilldown,highlight,rank,voice}.js` | `src/features/search/domain/` |
| `pages/scan/{match,rows,crop-math}.js`, `store.js` | `src/features/scan/domain/`, `.../data/` |
| `pages/lembar/{art-model,rules}.js`, `art-reader.js` | `src/features/lembar/domain/` |
| `pages/lembar/{rt-store,transfer}.js` | `src/features/lembar/data/` |

- Create: `src/lib/kode.ts`, `src/lib/badge.ts`, `src/lib/toast-spec.ts`, `src/lib/theme.ts`,
  `tests/test_architecture.test.js` (menjadi `.ts` di Task 2b)
- Modify: impor di `tests/*.test.js`, `js/app.js`, `pages/**`

**Interfaces:** Produces: `buildKode(kodeKom, kodeKual)` (`lib/kode.ts`), `badgeView(pageBadge)`
(`lib/badge.ts`), `toastSpec(result)`, `resolveTheme({stored, prefersDark})`; `formatKodeKual`,
`formatPageBadge`, `formatCommodityCard` (`lib/format.ts`). Isi fungsi tidak berubah; tipe ditambahkan di Task 2b.

- [ ] Tulis tes penjaga:
```js
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";

const files = readdirSync("src", { recursive: true }).map((f) => `src/${f.replaceAll("\\", "/")}`)
  .filter((f) => /\.[jt]sx?$/.test(f));
// Menangkap `from "x"`, `import "x"`, dan `import("x")`.
const imports = (f) => [...readFileSync(f, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)]
  .map((m) => m[1]);
const resolve = (file, spec) => spec.startsWith("@/") ? `src/${spec.slice(2)}`
  : spec.startsWith(".") ? posix.join(posix.dirname(file), spec) : null;
const internal = files.flatMap((file) => imports(file).map((spec) => ({ file, spec, target: resolve(file, spec) })))
  .filter((i) => i.target);
const featureOf = (path) => path.match(/features\/([^/]+)\//)?.[1];
const RANK = { app: 4, features: 3, components: 2, services: 2, lib: 1 };
const rankOf = (path) => RANK[path.split("/")[1]];
const isPure = (f) => /^src\/(lib|services)\/|^src\/features\/[^/]+\/(domain|data)\//.test(f);

test("fitur tidak mengimpor fitur lain", () => {
  assert.ok(files.some((f) => f.startsWith("src/features/")), "src/features kosong");
  for (const { file, spec, target } of internal.filter((i) => featureOf(i.file))) {
    const other = featureOf(`${target}/`);
    assert.ok(!other || other === featureOf(file), `${file} -> ${spec}`);
  }
});

test("impor tidak naik lapisan", () => {
  for (const { file, spec, target } of internal) {
    assert.ok(!(rankOf(target) > rankOf(file)), `${file} -> ${spec}`);
  }
});

test("app mengimpor fitur hanya lewat index", () => {
  for (const { file, spec, target } of internal.filter((i) => i.file.startsWith("src/app/"))) {
    if (target.startsWith("src/features/")) {
      assert.match(target, /^src\/features\/[^/]+(\/index(\.ts)?)?$/, `${file} -> ${spec}`);
    }
  }
});

test("lapisan logika tanpa React", () => {
  for (const file of files.filter(isPure)) {
    for (const spec of imports(file)) assert.doesNotMatch(spec, /^react($|[-/])|^@base-ui\//, `${file} -> ${spec}`);
  }
});
```
- [ ] Jalankan. Expected: FAIL (`src/features` belum ada).
- [ ] Pindahkan sesuai tabel; pecah `buildKode`, `badgeView`, `toastSpec`, `resolveTheme` ke `lib/`.
  `src/lib/utils.ts` (`cn`) tidak diimpor berkas yang diuji Node.
- [ ] `node --test "tests/*.test.js"` semua lulus; jumlah tes = sebelum pindah + 4.

### Task 2b (T-059): Konversi ke TypeScript
**Files:** `git mv` semua `.js` di `src/lib`, `src/services`, `src/features/*/{domain,data}` menjadi `.ts` dan `tests/*.test.js` menjadi `.test.ts`; Create: `src/vite-env.d.ts`, `src/features/{search,scan,lembar}/domain/types.ts`; Modify: `tsconfig.json`, `package.json`.

**Interfaces:** Produces: skrip `typecheck` = `tsc --noEmit`; `test` = `node --test "tests/*.test.ts"`; tipe inti di `types.ts`, diturunkan dari bentuk data yang dipakai kode sekarang.

- [ ] `tsconfig.json`: `include` `src` dan `tests`, opsi persis seperti bagian TypeScript di spec; deklarasi modul untuk URL CDN sqlite-wasm di `vite-env.d.ts`.
- [ ] Pasang `@types/node` (versi exact) agar tes lolos typecheck.
- [ ] Tambah tiga tes di `tests/test_architecture.test.ts` (memakai `files`, `imports`, `isPure` yang sama):
```ts
test("lapisan logika memakai impor relatif berakhiran .ts", () => {
  for (const file of files.filter(isPure)) {
    for (const spec of imports(file).filter((s) => s.startsWith(".") || s.startsWith("@/"))) {
      assert.match(spec, /^\..*\.(ts|json)$/, `${file} -> ${spec}`);
    }
  }
});

test(".tsx hanya di tempat UI", () => {
  for (const file of files.filter((f) => f.endsWith(".tsx"))) {
    assert.match(file, /^src\/(main\.tsx$|app\/|components\/|features\/[^/]+\/ui\/)/, file);
  }
});

test("tanpa any, ts-ignore, dan innerHTML", () => {
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /:\s*any\b|\bas any\b|<any[>,]|@ts-(ignore|nocheck)|innerHTML/i, file);
  }
});
```
- [ ] Create `.github/workflows/check.yml`: pemicu `push` ke `migrasi-vite`, `pull_request`, dan `workflow_call`;
  langkah `npm ci`, `npm run typecheck`, `npm test`, `python -B -m unittest discover -s tests -p "test_*.py"`.
  Bila tes Python butuh paket yang belum tercatat atau gagal di `ubuntu-latest`, STOP dan lapor Planner.
- [ ] Catat jumlah tes. Konversi per folder, `lib` dulu, tanpa mengubah perilaku.
- [ ] `npm run typecheck` exit 0; `npm test` lulus dengan jumlah tes sebelum konversi + 3. Tanpa `any` baru atau `@ts-ignore`.
### Task 3 (T-052): Aset publik dan pipeline data
**Files:** `git mv assets public/assets`, `rules public/rules`, `manifest.json public/`,
`data/{master-komoditas.sqlite,hierarchy.json} public/data/`; Modify: `tools/build_sqlite.py`,
`tools/audit_master.py`, tes Python dan JS yang menyebut path lama. `data/mapping_halaman.json` tetap.

**Interfaces:** Produces: URL runtime `./data/…`, `./rules/…`, `./assets/…` tidak berubah.

- [ ] Ubah `DEFAULT_OUT_DB`, `DEFAULT_OUT_HIERARCHY`, dan default `--db`, `--hierarchy` ke `public/data/`.
- [ ] `python -B -m unittest discover -s tests -p "test_*.py"` lulus; `python tools/audit_master.py` ke
  berkas laporan sementara (`--help` untuk nama argumennya) exit 0. Jangan menimpa `audit_T-004.md`.
- [ ] `npm run build`. Expected: `dist/data/master-komoditas.sqlite` dan `dist/rules/blok-iv1.json` ada.

### Task 4 (T-053): Rangka aplikasi dan tema
**Files:** Create: `src/app/{App,AppHeader,AppDrawer,ThemeToggle,providers}.tsx`,
`tests/browser/shell_scenario.mjs`; Modify: `src/styles/index.css`, `index.html`, `tools/webcheck.mjs`
(`startStaticServer(path.resolve(ROOT, process.env.WEBCHECK_ROOT ?? "."))`); Delete: `js/app.js`,
`js/theme.js`, `js/toast.js`, `css/app.css`.

**Interfaces:** Produces: `<App/>` menyediakan `dbClient`, `syncManager`, `storage` lewat
`useServices()`; panel `cari`, `lk`, `s` disembunyikan (`hidden`), tidak dibongkar; `toast(spec)`
2000 ms; token warna `corporate` di `:root`, `sunset` di `[data-theme=sunset]`.

- [ ] `@custom-variant dark` diarahkan ke `[data-theme=sunset]`, agar kelas `dark:` dari shadcn/ReUI ikut tema.
- [ ] Skenario (MERAH dulu): `spkrt-theme="sunset"` tersimpan -> `html[data-theme=sunset]` sejak muat
  pertama; tanpa simpanan ikut `colorScheme`; drawer membuka, memilih Dokumen S menampilkan panelnya;
  semua tombol header >= 44 px; tanpa scroll horizontal di 390 px; tanpa galat console.
- [ ] Implementasi; skrip kecil di `<head>` memasang `data-theme` sebelum React agar tidak berkedip.
- [ ] Build + skenario lulus.

### Task 5 (T-054): Fitur Cari Kode
**Files:** Create: `src/features/search/{index.ts,ui/SearchPage.tsx,ui/ResultList.tsx,ui/HierarchyList.tsx,ui/KualitasSheet.tsx,ui/VoiceDialog.tsx}`;
Modify: `src/app/App.tsx`, `tests/browser/search_scenario.mjs`, `tests/test_search_view.test.ts`;
Delete: `pages/search/search.js`, `tests/browser/search_check.html`.

**Interfaces:** Consumes: `createSearchController({syncManager, dbClient, resultLimit, fetchLimit})`.
Produces: `<SearchPage onScan? onPick? />` dengan kontrak yang sama seperti `mountSearchPage`.

- [ ] Arahkan `search_scenario` ke `dist/index.html`; ganti hanya selektor kelas DaisyUI dengan
  `data-role` atau ARIA. Jumlah cek tidak boleh berkurang. Jalankan: MERAH.
- [ ] Implementasi; komponen dari `components/ui` (Input, Badge, Drawer/Sheet, Dialog).
- [ ] Skenario dan `node --test` lulus.

### Task 6 (T-055): Fitur Scan Dokumen
**Files:** Create: `src/components/common/Cropper.tsx`, `src/features/scan/{index.ts,ui/ScanDialog.tsx,ui/ResultTable.tsx,ui/CodeSheet.tsx}`;
Modify: `src/app/App.tsx` (menyambung `onScan` dan `openPicker`), `tests/browser/scan_scenario.mjs`;
Delete: `pages/scan/{scan,crop}.js`.

**Interfaces:** Consumes: `SearchPage onPick` (disambung di `app/`, bukan diimpor fitur scan),
`cropPlan`, `moveCorner`, `createStore(storage)`, `readTable`.
Produces: `<Cropper file sendLabel onDone onCancel onError />`, `<ScanDialog openPicker onClose />`.

- [ ] Tambah cek: draf `spkrt-scan-draft` berformat lama dimuat dan barisnya tampil; draf `{}` tidak
  membuat galat. Jalankan: MERAH.
- [ ] Implementasi; semua cek lama scan lulus.

### Task 7 (T-056): Dokumen S (Lembar Bantu)
**Files:** Create: `src/features/lembar/{index.ts,ui/DokumenS.tsx,ui/ArtTable.tsx,ui/SaveStatus.tsx}`;
Modify: `tests/browser/lembar_scenario.mjs`; Delete: `pages/lembar/dokumen-s.js`.

**Interfaces:** Consumes: `createRtStore`, `createFallbackBackend`, `openIdbBackend`,
`createLocalStorageBackend`, `loadRuleSet`, `evaluate`, `computeRekap`.

- [ ] Tambah cek: RT yang ditulis versi lama ke IndexedDB `spkrt-lembar` tampil utuh; salinan bentrok
  (D-058) tetap meminta pilihan petugas. Jalankan: MERAH.
- [ ] Implementasi; `pages/` kosong lalu dihapus; semua cek lembar lulus.

### Task 8 (T-057): PWA, offline, update
**Files:** Create: `src/pwa/sw.ts`, `tests/test_sw.test.ts`; Modify: `vite.config.ts`
(`VitePWA({ strategies: "injectManifest", srcDir: "src/pwa", filename: "sw.ts", manifest: false,
injectRegister: false })`), `src/app/App.tsx`, `tests/browser/pwa_scenario.mjs`.

**Interfaces:** Produces: `dist/sw.js`; cache `spkrt-shell-<hash daftar precache>`; pesan
`skip-waiting` -> `skipWaiting()`; `refresh-shell` membalas `{ok:false}` (aset ber-hash diganti lewat
worker baru, jadi tanpa worker baru tidak ada yang diperbarui).

- [ ] Tes `node:vm` dengan Cache API palsu (pola tes PWA lama di riwayat git):
  `aktivasi menghapus spkrt-shell-v14 dan menyisakan spkrt-data-v1`; `./data/x.sqlite tidak dicegat`;
  `api.github.com dan generativelanguage.googleapis.com tidak dicegat`;
  `refresh-shell membalas ok false`; `skip-waiting hanya lewat pesan`. Jalankan: MERAH.
- [ ] Implementasi: precache `self.__WB_MANIFEST` (globIgnores `data/**`) + sqlite CDN, semua atau tidak
  sama sekali; cache dulu; navigasi -> `index.html`. Registrasi sama seperti `js/app.js` lama.
- [ ] Skenario offline memakai pemutusan request SW (D-028): halaman, DB, dan aturan tersaji offline.

- [ ] Versi (spec, bagian Versi aplikasi): `__APP_VERSION__` dari env `APP_VERSION` di `vite.config.ts`; `checkVersion` menerima `installed?: string` yang mengalahkan `spkrt-app-version`. Tes: `versi tertanam sama dengan rilis -> available false walau simpanan lama`.

### Task 9 (T-058): Deploy dan pindah
**Files:** Create: `.github/workflows/deploy.yml`; Modify: `.memory/{architecture,PRODUCT,DESIGN}.md`,
`.github/workflows/check.yml`, `.rules/web-testing.md` (USER atau Planner sesuai hak tulis).

- [ ] `check.yml`: tambah `npm run build` dan semua skenario `tests/browser/*_scenario.mjs` terhadap `dist/`
  (`WEBCHECK_ROOT=dist`). `deploy.yml` memanggil `check.yml` dan hanya menerbitkan bila lulus. Bila
  `tools/webcheck.mjs` tidak jalan di `ubuntu-latest`, STOP dan lapor Planner.

- [ ] Workflow mengisi `APP_VERSION` dengan tag Release, lalu: `npm ci`, `npm run typecheck`, `node --test "tests/*.test.ts"`, `npm run build`, `upload-pages-artifact`
  (`dist`), `deploy-pages`. Checkout `fetch-depth: 0`; `APP_VERSION` = `git describe --tags --abbrev=0`. Pemicu: `push` ke `main`, `release: published`, `workflow_dispatch`; environment `github-pages` harus mengizinkan tag).
- [ ] USER: Settings > Pages > Source = "GitHub Actions"; merge ke `main`; terbitkan Release.
- [ ] USER uji HP yang sudah memasang versi lama: update, data RT dan draf utuh, key tetap ada, mode
  pesawat bisa mencari kode, mikrofon dan kamera jalan. Gagal = kembalikan Source ke branch `main` lama
  (tandai dulu dengan tag `pra-vite` sebelum merge).
