# Lembar Bantu Blok IV.1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Petugas menyimpan Keterangan ART (Blok IV.1 dokumen S, kolom (3)-(15)) per rumah tangga per triwulan, membacanya dari foto, mengeditnya, dan melihat error dan warning dari aturan yang ditulis di file JSON.

**Architecture:** Enam task berurutan. T-035 (model sel, mesin aturan, rekap) dan T-036 (penyimpanan bertingkat IndexedDB lalu localStorage, dengan ekspor/impor) adalah modul murni dengan tes `node --test`. T-037 menggeneralisasi klien Gemini dan menambah pembaca ART. T-038 sampai T-040 membangun layar di panel "Dokumen S" secara bertahap. Kegagalan simpan selalu terlihat petugas dan ada alternatif manual.

**Tech Stack:** HTML + JS ES module (zero build) + DaisyUI 5, IndexedDB, Gemini (klien `pages/scan/gemini.js`), `node --test`, skenario Playwright via `node tools/webcheck.mjs run`.

**Spec:** `docs/superpowers/specs/2026-12-20-lembar-bantu-blok-iv1-design.md`, `D-054`; `.memory/DESIGN.md`, `.memory/PRODUCT.md` untuk UI.

## Global Constraints

- Sel ART bernilai bilangan bulat >= 0, `null` (kosong), atau `"?"` (tidak terbaca atau tidak sah). Kunci kolom `k3` sampai `k15`.
- Tidak boleh ada kolom, isian, atau berkas yang menyimpan atau mengirim nama atau alamat responden. Nomor RT adalah teks 1-3 digit.
- Simpan bertingkat dan selalu terlihat: IndexedDB `spkrt-lembar` (store `rt`, keyPath `id`), lalu localStorage `spkrt-lembar-rt:<id>` bila IndexedDB gagal, lalu alternatif manual (unduh atau salin JSON RT yang ada di layar) bila keduanya gagal. Status penyimpanan (`utama`, `cadangan`, `gagal`) selalu tampil; tidak boleh ada kegagalan simpan yang tidak diketahui petugas (`D-055`).
- Hasil scan tidak tersimpan sebelum petugas mengonfirmasi lewat modal; baris ART yang sudah tersimpan tidak berubah sampai saat itu. Draf hanya hidup di memori layar.
- Aturan di `rules/blok-iv1.json` (BUKAN `data/`: `sw.js` tidak mencegat `./data/**`, `D-018` butir 8). Hanya warning yang bisa ditandai "sudah dicek".
- DOM tanpa `innerHTML`; warna hanya token tema; target sentuh >= 44 px; tanpa scroll horizontal di 390 px; teks tingkat ("Error", "Peringatan") selalu ada, warna bukan satu-satunya pembeda.
- `Dokumen LK` tetap placeholder. `D-054` mengikat daftar aturan awal di spec.
- `sw.js`: `SHELL_VERSION` naik satu dari nilai yang berlaku pada task yang menambah berkas precache (T-038, T-039; `D-050` butir 3).
- Perintah verifikasi: `node --test tests/*.test.js`; skenario: `node tools/webcheck.mjs run tests/browser/<nama>.mjs` (dari salinan di luar `P:\` bila `EPERM`, `D-028` butir 5).

## Review Focus

- Sel `"?"` tidak boleh menghasilkan error palsu; hanya `TAK-TERBACA` (tes di T-035).
- RT tanpa baris ART tidak melempar; hanya `S4-KRT-TEPAT-1` (tes di T-035).
- Berkas impor rusak, versi asing, atau berisi `dicek` bukan teks: ditolak atau dinormalisasi, data yang sudah ada tidak berubah (tes di T-036).
- Simpan gagal di IndexedDB lalu di localStorage: data tetap di layar, status `gagal` terlihat, ada unduh dan salin, dan peringatan sebelum menutup halaman (tes di T-036 dan T-038).
- Hasil scan yang belum dikonfirmasi tidak menimpa baris ART yang sudah tersimpan, termasuk bila halaman dimuat ulang (tes di T-039).
- Sel `"?"` pada kolom yang dipakai rekap dilaporkan "belum pasti", tidak dihitung diam-diam (tes di T-035).
- Menghapus baris ART menggeser kunci `dicek`; tanda "sudah dicek" tidak pindah ke ART lain (tes di T-036).
- Umur dua kotak terbaca `"2 5"` atau `"25"` menjadi 25 (tes di T-037).

---

### Task 1 (T-035): Model sel ART, mesin aturan, dan rekap

**Files:**
- Create: `pages/lembar/art-model.js`, `pages/lembar/rules.js`, `rules/blok-iv1.json`
- Create: `tests/test_lembar_model.test.js`, `tests/test_lembar_rules.test.js`

**Interfaces:**
- Produces (`art-model.js`): `ART_COLUMNS: readonly ["k3",...,"k15"]`; `UNREADABLE = "?"`; `parseCell(text: string): number | null | "?"`; `normalizeArtRow(raw: unknown): ArtRow` (kunci hilang menjadi `null`; nilai selain bilangan bulat >= 0 atau `"?"` menjadi `null`); `createArtRow(): ArtRow` (semua `null`).
- Produces (`rules.js`): `class RuleError extends Error`; `validateRuleSet(ruleSet: unknown): RuleSet` (mengembalikan masukan atau melempar `RuleError` yang menyebut id aturan); `evaluate(ruleSet: RuleSet, rt: { art: ArtRow[] }): Finding[]`; `applyDismissed(findings: Finding[], dicek: string[]): (Finding & { dicek: boolean })[]`; `summarize(findings): { error: number, warning: number }` (hanya yang `dicek !== true`); `computeRekap(ruleSet: RuleSet, rt: { art: ArtRow[] }): { id, label, untuk: string | null, jumlah: number, tidakPasti: number }[]` (urutan sama dengan `rekap` di JSON; `where` tingkat baris, baris tak-tentu masuk `tidakPasti`, bukan `jumlah`); `loadRuleSet({ fetchImpl = fetch, url = "./rules/blok-iv1.json" } = {}): Promise<RuleSet>` (non-ok atau JSON tak sah melempar `RuleError`). `Finding = { key, ruleId, level: "error" | "warning", row: number | null, message }`. Urutan hasil: tingkat RT (`row: null`) dahulu, lalu baris naik; di dalam satu baris: `domain`, aturan JSON sesuai urutan file, lalu `TAK-TERBACA`.
- Consumed oleh: T-036 (`normalizeArtRow`), T-037 (`ART_COLUMNS`, `parseCell`, `normalizeArtRow`), T-038 (`evaluate`, `applyDismissed`, `summarize`, `computeRekap`, `loadRuleSet`).

- [ ] **Step 1: Tulis tes model** di `tests/test_lembar_model.test.js`: `parseCell` memberi `""`/`"  "` → `null`; `"7"` → `7`; `"2 5"` → `25`; `"?"`, `"abc"`, `"1.5"`, `"-3"` → `"?"`. `normalizeArtRow({k3: 1, k4: "x", k5: "?"})` → `k3: 1`, `k4: null`, `k5: "?"`, 10 kunci lain `null`. `ART_COLUMNS` tepat 13 nama berurutan.
- [ ] **Step 2: Jalankan, pastikan GAGAL** (`node --test tests/test_lembar_model.test.js`; modul belum ada).
- [ ] **Step 3: Implementasi `art-model.js`** sesuai Interfaces.
- [ ] **Step 4: Jalankan, pastikan LULUS.**
- [ ] **Step 5: Tulis tes aturan** di `tests/test_lembar_rules.test.js`:
  - `validateRuleSet menolak`: op tak dikenal, kolom tak dikenal, id ganda, level selain error/warning, `first` atau `count` pada `per: "art"`, `value` bukan bilangan (atau larik bilangan untuk `in`/`notIn`), `domain` dengan min > max; tiap kasus melempar `RuleError` yang pesannya memuat id aturan (atau nama kolom untuk `domain`).
  - `rules/blok-iv1.json lolos validateRuleSet` (dibaca dengan `fs`), dan memuat tepat 15 aturan, 13 kolom `domain`, dan 6 butir `rekap` sesuai tabel di spec.
  - Tes tabel: `FIXTURES = { [ruleId]: { bad: rt, good: rt } }` untuk ke-15 id aturan dan `DOM-k3`; assert `evaluate(rules, bad)` memuat temuan ber-`ruleId` itu dan `evaluate(rules, good)` tidak. Tes meta: kumpulan id di JSON sama dengan kunci `FIXTURES` (tanpa `DOM-` dan `TAK-TERBACA`).
  - `sel "?" tidak memicu error`: satu baris `{k3:1,k4:1,k5:"?",k6:1}` (sisanya `null`) → `evaluate(...).map(f => f.ruleId)` sama persis dengan `["TAK-TERBACA"]`, `row: 0`, pesan memuat `(5)`.
  - `RT tanpa ART`: `evaluate(rules, { art: [] }).map(f => f.ruleId)` sama persis dengan `["S4-KRT-TEPAT-1"]`.
  - `kunci dan pesan`: temuan baris indeks 2 punya `key === "<id>#2"` dan pesan `{no}` menjadi `3`; temuan RT punya `key === "S4-KRT-TEPAT-1#-"`.
  - `logika tiga nilai` dengan `ruleSet` kecil buatan tes: `any([salah, tak-tentu])` tak-tentu, `any([benar, tak-tentu])` benar, `all([benar, tak-tentu])` tak-tentu, `all([salah, tak-tentu])` salah, `not(tak-tentu)` tak-tentu; tiap kasus dibuktikan lewat ada atau tidaknya temuan.
  - `ref`: `{k:"k9", op:"lte", ref:"k8"}` benar untuk (k9=3, k8=4), salah untuk (k9=5, k8=4).
  - `applyDismissed`: warning ber-key di `dicek` → `dicek: true`; error ber-key di `dicek` → `dicek: false`. `summarize` tidak menghitung `dicek: true`.
  - `loadRuleSet`: fetch tiruan 200 dengan JSON sah → `RuleSet`; 404 dan JSON rusak → `RuleError`.
  - `computeRekap` dengan data contoh 5 baris (KRT laki-laki 40; istri 38; anak perempuan 14 dengan `k7=2`; anak laki-laki 4; anak perempuan 4; sel lain lengkap dan sah) → `jumlah`: ART-TOTAL 5, ART-LAKI 2, ART-PEREMPUAN 3, ART-SEKOLAH 1, ART-WANITA-DEWASA 2, ART-BALITA 2, dan `tidakPasti` 0 untuk semuanya. Umur tepat 12 tidak masuk ART-WANITA-DEWASA, umur tepat 5 tidak masuk ART-BALITA. Baris dengan `k5: "?"` masuk `tidakPasti` (bukan `jumlah`) untuk ART-BALITA, dan untuk ART-WANITA-DEWASA bila `k4` = 2. RT tanpa baris: semua `jumlah` 0. `validateRuleSet` menolak `rekap` dengan id ganda atau `where` yang memakai `first` atau `count`.
- [ ] **Step 6: Jalankan, pastikan GAGAL.**
- [ ] **Step 7: Tulis `rules/blok-iv1.json`** persis sesuai tabel di spec (id, per, level, when, expect, pesan; pesan Indonesia singkat yang menyebut nomor kolom) dan tabel "Rekap keterangan RT" (id, label, untuk, where). Implementasi `rules.js`: logika tiga nilai (`true`/`false`/`null`) dan semantik di spec; `first` pada daftar kosong = tak-tentu; daun pada sel `null` dengan op perbandingan = `false`, pada sel `"?"` = tak-tentu (juga `filled`/`empty`).
- [ ] **Step 8: Jalankan seluruh `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 9: Commit** (oleh Reviewer): `T-035: model sel ART dan mesin aturan`.

---

### Task 2 (T-036): Penyimpanan bertingkat RT, ekspor dan impor

**Files:**
- Create: `pages/lembar/rt-store.js`, `tests/test_lembar_store.test.js`
- Create: `tests/browser/lembar_check.html`, `tests/browser/lembar_scenario.mjs`

**Interfaces:**
- Consumes: `normalizeArtRow`, `createArtRow`, `ART_COLUMNS` (`pages/lembar/art-model.js`).
- Produces (`rt-store.js`): `class StoreUnavailableError extends Error`; `class ImportError extends Error`; `rtId(tahun, triwulan, nomorRt): string`; `createRt({ tahun, triwulan, nomorRt, now?: () => Date }): Rt` (melempar `RangeError` bila `triwulan` bukan 1-4, `nomorRt` bukan `^\d{1,3}$`, atau `tahun` bukan bilangan bulat 2000-2100); `normalizeRt(raw: unknown): Rt | null` (data tak tepercaya; `null` bila identitas tidak sah; `id` dihitung ulang; `dicek` disaring ke teks); `setCell(rt, row, col, value): Rt`; `addArtRow(rt): Rt`; `removeArtRow(rt, row): Rt` (menghapus kunci `dicek` baris itu dan menurunkan indeks kunci baris sesudahnya; indeks baris adalah angka sesudah tanda `#` terakhir, jadi berlaku juga untuk `TAK-TERBACA:<kolom>#<baris>` (`D-057` butir 3); kunci tingkat RT `#-` tetap); `createMemoryBackend(): Backend`; `openIdbBackend(indexedDB = globalThis.indexedDB): Promise<Backend>` (menolak dengan `StoreUnavailableError`); `createLocalStorageBackend(storage, prefix = "spkrt-lembar-rt:"): Backend` (kunci `prefix + id`, nilai JSON; galat storage menjadi `StoreUnavailableError`); `createFallbackBackend(primary: Backend | null, secondary: Backend): Backend & { status(): "utama" | "cadangan" | "gagal", heal(): Promise<number> }` (aturan di Step 1 dan 3); `buildExport(rts: Rt[], now: () => Date): string` (murni; dipakai `exportAll` dan UI untuk RT yang ada di layar); `createRtStore(backend, { now }): RtStore` dengan `list({ tahun?, triwulan? })` (urut `nomorRt` numerik), `get(id)`, `save(rt)` (menormalkan, mengisi `diubah`; menolak `rt` tak sah dengan `RangeError`), `remove(id)`, `exportAll(): Promise<string>`, `importAll(text): Promise<{ ditambah, diganti, dilewati, ditolak }>`, `status(): "utama" | "cadangan" | "gagal"` (dari backend; `"utama"` bila backend tidak punya `status`); `requestPersistence(storageManager = navigator.storage): Promise<boolean>` (tidak pernah melempar). `Backend = { getAll(), get(id), put(obj), delete(id) }`, semuanya `Promise`.

- [ ] **Step 1: Tulis tes** di `tests/test_lembar_store.test.js` (backend memori):
  - `rtId(2027, 1, "03") === "2027-T1-03"`; `createRt` menolak `triwulan` 0 dan 5, `nomorRt` `""`, `"1234"`, `"a1"`.
  - `list` mengurutkan `"2"` sebelum `"10"`; `list({ triwulan: 2 })` hanya triwulan 2.
  - `save` mengisi `diubah` dari `now` injeksi dan mengganti dokumen berid sama; `save` menolak RT dengan `triwulan: 9`.
  - `normalizeRt`: `null` untuk `undefined`, `{}`, `{ tahun: 2027, triwulan: 7, nomorRt: "1" }`; `dicek: ["a", 5, null]` menjadi `["a"]`; baris ART berisi teks bebas menjadi `null` per `normalizeArtRow`; tidak ada kunci selain model (kunci `nama` pada masukan hilang).
  - `exportAll` menghasilkan JSON dengan `app`, `format: "lembar-bantu"`, `versi: 1`, `rts`; `importAll(exportAll())` pada store kosong → `{ ditambah: n, diganti: 0, dilewati: 0, ditolak: 0 }`; impor ulang → `dilewati: n`; impor berkas yang `diubah`-nya lebih baru → `diganti`.
  - `importAll` melempar `ImportError` untuk bukan JSON, `format` salah, `versi: 2`; data yang ada tidak berubah. Satu RT tak sah di dalam berkas yang lain sah → `ditolak: 1`, yang sah tetap masuk.
  - `backend gagal`: `save` dengan backend yang menolak meneruskan galat (tidak ditelan).
  - `removeArtRow`: `dicek: ["S4-JENJANG-UMUR#1", "S4-JENJANG-UMUR#2", "TAK-TERBACA:k5#2", "S4-KRT-TEPAT-1#-"]`, hapus baris 1 → `["S4-JENJANG-UMUR#1", "TAK-TERBACA:k5#1", "S4-KRT-TEPAT-1#-"]`. `setCell` mengembalikan salinan baru (RT lama tak berubah).
  - `requestPersistence` memakai `{ persist: async () => true }` → `true`; `persist` melempar → `false`; `undefined` → `false`.
  - `createLocalStorageBackend` dengan penyimpanan tiruan: `put`, `get`, `getAll`, `delete` berjalan; nilai bukan JSON di satu kunci ber-prefix diabaikan oleh `getAll`; kunci tanpa prefix tidak tersentuh; storage yang melempar menjadi `StoreUnavailableError`.
  - `createFallbackBackend`: (a) primer sehat: `put` ke primer, salinan sekunder dengan id sama dihapus, `status()` `"utama"`; (b) primer menolak: `put` ke sekunder, `status()` `"cadangan"`, `getAll` tetap mengembalikannya; (c) keduanya menolak: `put` menolak dengan `StoreUnavailableError`, `status()` `"gagal"`; (d) `primary: null` berperilaku seperti (b); (e) `getAll` dengan id sama di dua sisi memilih `diubah` lebih baru, seri memilih primer; (f) `heal()` menyalin dokumen yang hanya ada atau lebih baru di sekunder ke primer, menghapusnya dari sekunder, dan mengembalikan jumlahnya; bila primer gagal, `heal()` memberi 0 dan sekunder tak berubah; (g) `get` dan `getAll` mengabaikan kegagalan satu sisi dan menolak hanya bila kedua sisi gagal.
  - `buildExport([rt], now)` sama persis dengan keluaran `exportAll()` untuk RT yang sama dan tidak menyentuh backend.
- [ ] **Step 2: Jalankan, pastikan GAGAL.**
- [ ] **Step 3: Implementasi `rt-store.js`** sesuai Interfaces. Backend IndexedDB: satu `openDB` kecil sendiri (tanpa pustaka); `onblocked` dan galat membuka menjadi `StoreUnavailableError`. Backend bertingkat memakai aturan di Step 1; `status()` mulai `"utama"` (atau `"cadangan"` bila primer `null`) dan berubah menurut hasil `put` terakhir.
- [ ] **Step 4: Jalankan seluruh `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 5: Tes browser** (ikuti pola `sync_check.html` dan `sync_scenario.mjs`): halaman `lembar_check.html` mengekspos `window.__lembar = { createRtStore, openIdbBackend, createLocalStorageBackend, createFallbackBackend, createRt }`. Cek `I1` simpan RT lalu muat ulang halaman → RT masih ada; `I2` ekspor dari store, hapus RT, impor → kembali; `I3` IndexedDB dipaksa gagal (`indexedDB.open` melempar sebelum halaman dimuat) → store bertingkat tetap menyimpan RT di localStorage, `status()` `"cadangan"`, RT masih ada setelah muat ulang; `I4` tidak ada permintaan jaringan selain berkas halaman; `I5` IndexedDB pulih pada muat ulang berikutnya → `heal()` memindahkan RT ke IndexedDB dan kunci localStorage terhapus; `I6` IndexedDB dan `Storage.prototype.setItem` sama-sama gagal → `save` menolak dan `status()` `"gagal"`.
- [ ] **Step 6: Jalankan** `node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs`; Expected: semua cek lulus, exit 0.
- [ ] **Step 7: Commit** (oleh Reviewer): `T-036: penyimpanan RT, ekspor dan impor`.

---

### Task 3 (T-037): Pembaca Gemini untuk kolom (3)-(15)

**Files:**
- Modify: `pages/scan/gemini.js`, `tests/test_scan_gemini.test.js`
- Create: `pages/lembar/art-reader.js`, `tests/test_lembar_reader.test.js`

**Interfaces:**
- Consumes: `ART_COLUMNS`, `parseCell`, `normalizeArtRow` (`art-model.js`); `readTable`, `ScanError` (`gemini.js`).
- Produces (`gemini.js`, tambahan, tanpa mengubah perilaku bawaan): `KOMODITAS_SPEC = Object.freeze({ fields, prompt, schema })`; `buildRequest(imageBase64, spec = KOMODITAS_SPEC)`; `parseResponse(body, spec = KOMODITAS_SPEC)`; `readTable({ ..., spec = KOMODITAS_SPEC })`. Seluruh tes lama tetap lulus tanpa diubah.
- Produces (`art-reader.js`): `ART_SPEC` (`fields` = `ART_COLUMNS`; skema 13 properti string, semua `required`); `toArtRows(rawRows: Record<string,string>[]): ArtRow[]` (memakai `parseCell`; baris yang seluruh selnya `null` dibuang); `readArt({ imageBase64, apiKey, fetchImpl, models, timeoutMs }): Promise<ArtRow[]>`.

- [ ] **Step 1: Tulis tes** (`test_lembar_reader.test.js`): `buildRequest("AAA", ART_SPEC)` berskema 13 properti `k3`-`k15` dengan `required` yang sama, memuat `inline_data` dan `thinkingConfig`; teks prompt menyebut "tanda tanya" untuk sel tidak terbaca, melarang menebak, dan menyebut bahwa umur dua kotak digabung. `parseResponse` dengan `ART_SPEC` memetakan hanya kunci ART. `toArtRows([{k3:"1",k4:"2",k5:"2 5",k6:"2",...kosong}])` → `k5: 25`, sel `""` → `null`, `"?"` → `"?"`; baris semua kosong dibuang. `readArt` dengan `fetchImpl` tiruan (balasan Gemini sah) mengembalikan baris ter-normalisasi; jawaban tanpa baris → `ScanError` `bad-response` (perilaku `readTable` tetap).
- [ ] **Step 2: Tulis tes tambahan di `test_scan_gemini.test.js`:** `buildRequest(x)` tanpa `spec` sama persis dengan hasil sebelum perubahan (snapshot nilai dari kode saat ini).
- [ ] **Step 3: Jalankan, pastikan GAGAL.**
- [ ] **Step 4: Implementasi:** refaktor `gemini.js` agar prompt, skema, dan daftar kolom datang dari `spec` (default komoditas); `art-reader.js` sesuai Interfaces. Prompt ART (bahasa Indonesia) memuat: potongan tabel keterangan anggota rumah tangga kolom 3 sampai 15 tanpa nama; salin tiap baris terisi dari atas ke bawah hanya berupa angka; umur dua kotak digabung; sel kosong diisi string kosong; sel berisi tetapi tidak terbaca diisi `?`; jangan menebak.
- [ ] **Step 5: Jalankan seluruh `node --test tests/*.test.js`, pastikan LULUS** (tes `scan` lama tidak diubah).
- [ ] **Step 6: Commit** (oleh Reviewer): `T-037: pembaca Gemini kolom (3)-(15)`.

---

### Task 4 (T-038): Layar Dokumen S: RT, tabel ART, temuan, rekap, status simpan, PWA

**Files:**
- Create: `pages/lembar/dokumen-s.js`, `pages/lembar/transfer.js`, `tests/test_lembar_transfer.test.js`
- Modify: `js/app.js`, `index.html` (hanya isi `panel-s`: wadah kosong), `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs` (daftar aset), `tests/browser/lembar_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Consumes: `createRtStore`, `openIdbBackend`, `createLocalStorageBackend`, `createFallbackBackend`, `buildExport`, `createRt`, `setCell`, `addArtRow`, `removeArtRow`, `requestPersistence` (`rt-store.js`); `loadRuleSet`, `evaluate`, `applyDismissed`, `summarize`, `computeRekap` (`rules.js`); `parseCell` (`art-model.js`).
- Produces (`transfer.js`): `downloadText(filename: string, text: string, doc = document): void` (Blob dan tautan unduh sementara); `copyText(text: string, nav = navigator): Promise<boolean>` (`false` bila clipboard tidak ada atau menolak; tidak melempar). Dipakai juga oleh T-040.
- Produces: `mountDokumenS(container, { openIdb = openIdbBackend, storage = localStorage, loadRules = loadRuleSet, now = () => new Date() }): { destroy(): void }`. `app.js` memasangnya ke `#panel-s` saat panel pertama dibuka. `sw.js` `LOCAL_ASSETS` bertambah `./rules/blok-iv1.json`, `./pages/lembar/art-model.js`, `./pages/lembar/rules.js`, `./pages/lembar/rt-store.js`, `./pages/lembar/transfer.js`, `./pages/lembar/dokumen-s.js`, `SHELL_VERSION` naik satu.
- Hook `data-role` yang diuji: `s-tahun`, `s-triwulan`, `s-rt-list`, `s-rt-nomor`, `s-rt-add`, `s-rt-open`, `s-art-add`, `s-art-remove`, `s-cell-k3` sampai `s-cell-k15`, `s-summary` (teks "N error, M peringatan"), `s-finding` (atribut `data-level`), `s-finding-dismiss`, `s-store-status` (atribut `data-state`: `utama`, `cadangan`, `gagal`), `s-fail-download`, `s-fail-copy`, `s-fail-retry`, `s-rekap`, `s-rekap-item` (atribut `data-id`).

- [ ] **Step 1: Tambah cek merah ke `lembar_scenario.mjs`** (ikuti pola `search_scenario.mjs`): `U1` panel Dokumen S tidak lagi berteks "Masih dalam pengembangan." dan memuat `s-triwulan`; `U2` tambah RT `03` triwulan 1 → muncul di `s-rt-list`, tetap ada setelah muat ulang halaman; `U3` nomor ganda ditolak dengan pesan dan tidak membuat RT kedua; `U4` buka RT, tambah baris, isi `k3=1,k4=1,k5=30,k6=2` → `s-summary` "0 error"; ganti `k5` menjadi `2` dengan `k7=2` → muncul `s-finding` `data-level="error"` bertuliskan "Error"; `U5` sel diisi `?` → hanya warning `TAK-TERBACA`, tanpa error baru; `U6` warning bisa "Sudah dicek" (hilang dari hitungan, tetap setelah muat ulang), error tidak punya tombol itu; `U7` hapus baris 1 dari dua baris yang berwarning-dicek tidak memindahkan tanda ke baris yang tersisa; `U8` `indexedDB.open` dipaksa gagal sebelum halaman dimuat → `s-store-status` ber-`data-state="cadangan"` dengan teks penyimpanan cadangan, RT tetap bisa ditambah dan bertahan setelah muat ulang; `U8b` `indexedDB.open` dan `Storage.prototype.setItem` sama-sama dipaksa gagal → `data-state="gagal"`, isian tetap bisa diedit di layar, `s-fail-download` menghasilkan berkas JSON berisi RT yang ada di layar, `s-fail-copy` menyalin teks yang sama, `s-fail-retry` menyimpan setelah kegagalan dicabut (status kembali `utama` atau `cadangan`), dan menutup halaman saat belum tersimpan memicu peringatan `beforeunload`; `U10` `s-rekap` tampil di RT yang punya baris, memuat enam `s-rekap-item` berjumlah sesuai data contoh yang sama dengan tes `computeRekap` di T-035, dan butir yang menyentuh sel `?` menampilkan "belum pasti"; `U9` kontras teks temuan >= 4,5:1 di `corporate` dan `sunset`, target sentuh `s-art-add`, `s-rt-add`, `s-finding-dismiss`, dan semua `s-cell-*` >= 44 px, tanpa scroll horizontal di 390 px. `pwa_scenario` memeriksa keenam aset baru (`./rules/blok-iv1.json` dan lima berkas `pages/lembar/`) ada di precache.
- [ ] **Step 2: Jalankan skenario, pastikan merah tepat pada cek baru** (`node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs`).
- [ ] **Step 3: Implementasi `dokumen-s.js`** sesuai Interfaces dan spec bagian "Alur layar" (tanpa scan, tanpa ekspor/impor). Tahun bawaan dari `now`, triwulan bawaan dari bulan `now`. Setiap suntingan sel: `parseCell` → `setCell` → `save` → hitung ulang temuan sinkron. `requestPersistence` dipanggil pada simpan pertama. Backend dirakit saat mount: `openIdb()` (galatnya ditangkap, primer menjadi `null`), `createLocalStorageBackend(storage)`, `createFallbackBackend`, lalu `heal()`. Kegagalan simpan menandai "belum tersimpan", menampilkan banner `s-store-status` `gagal` dengan tombol unduh (`downloadText` dengan `buildExport` dari RT di layar), salin (`copyText`), dan simpan ulang, serta memasang peringatan `beforeunload` selama tanda itu aktif. Status `cadangan` menampilkan satu baris pemberitahuan dan menganjurkan ekspor cadangan. Rekap dihitung dengan `computeRekap` dari RT yang sedang dibuka; "N (+M belum pasti)" bila `tidakPasti` > 0. Tes unit `copyText`: clipboard tiruan menerima → `true`; menolak atau tak ada → `false`.
- [ ] **Step 4: Sambungkan** `app.js`, `sw.js` (daftar dan versi), `tests/test_pwa_assets.test.js` (daftar aset), `index.html` (`panel-s` berisi satu wadah), dan perbarui `DESIGN.md` (Layout) dan `PRODUCT.md` (Capabilities).
- [ ] **Step 5: Jalankan** `node --test tests/*.test.js` dan `lembar_scenario`, `pwa_scenario`, `search_scenario`, `scan_scenario`; Expected: semuanya lulus, exit 0.
- [ ] **Step 6: Commit** (oleh Reviewer): `T-038: layar Dokumen S (RT, ART, temuan)`.

---

### Task 5 (T-039): Scan Blok IV.1 sebagai draf dengan modal konfirmasi simpan

**Files:**
- Modify: `pages/lembar/dokumen-s.js`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`, `tests/browser/lembar_scenario.mjs`

**Interfaces:**
- Consumes: `mountCropper(container, { file, sendLabel, onDone(imageBase64), onCancel, onError })` (`pages/scan/crop.js`); `readArt` (`art-reader.js`); `createStore(storage)` dengan `getKey()` dan `setKey()` (`pages/scan/store.js`).
- Produces: `mountDokumenS` menerima opsi tambahan `{ readArt = readArtDefault, keyStore }`. Hook: `s-scan-camera`, `s-scan-file`, `s-scan-status`, `s-scan-error`, `s-scan-retry`, `s-scan-key-input`, `s-scan-key-save`, `s-scan-privacy`, `s-scan-draft` (banner "Hasil scan belum disimpan"), `s-scan-save`, `s-scan-confirm` (`<dialog>`), `s-scan-confirm-summary`, `s-scan-confirm-back`, `s-scan-confirm-ok`, `s-discard-dialog`, `s-discard-ok`, `s-discard-back`. `sw.js`: `./pages/lembar/art-reader.js` masuk `LOCAL_ASSETS`, `SHELL_VERSION` naik satu.

- [ ] **Step 1: Cek merah di `lembar_scenario.mjs`** (Gemini tiruan seperti di `scan_scenario.mjs`): `V1` `s-scan-privacy` tampil dengan teks yang menyebut kolom Nama dan kolom (3) sampai (15); `V2` tanpa API key → kotak key tampil, tidak ada permintaan ke Gemini; `V3` setelah crop dan kirim, tabel menampilkan baris dari jawaban tiruan dan banner `s-scan-draft`, tetapi RT di penyimpanan TIDAK berubah (muat ulang halaman → baris lama utuh, draf hilang); `V4` RT yang sudah punya baris menampilkan "Baris lama akan diganti" sebelum kirim; `V4b` sel draf bisa dikoreksi dan temuan serta rekap mengikuti draf; `V4c` `s-scan-save` membuka `s-scan-confirm` yang `s-scan-confirm-summary`-nya memuat jumlah baris, sel belum terbaca, error, dan warning; "Kembali periksa" dan tombol Escape menutup modal tanpa menyimpan; "Sudah sesuai, simpan" mengganti semua baris RT, mengosongkan `dicek`, menampilkan toast "Tersimpan" dan rekap RT; error atau sel `?` tidak memblokir simpan; `V4d` membuka RT atau triwulan lain saat draf ada menampilkan `s-discard-dialog` (buang atau kembali), dan bila simpan di modal gagal, draf tetap ada dan banner `gagal` dari T-038 tampil; `V5` jawaban galat (`429` untuk dua model) menampilkan `s-scan-error` dan `s-scan-retry`, baris lama utuh; `V6` permintaan ke Gemini tidak memuat teks nama atau alamat apa pun dari halaman (isi body hanya gambar dan prompt) dan API key tidak muncul di URL.
- [ ] **Step 2: Jalankan, pastikan merah tepat pada `V1`-`V6`.**
- [ ] **Step 3: Implementasi** alur scan di `dokumen-s.js`: dua input berkas (kamera dan galeri), `mountCropper`, `readArt`, hasilnya menjadi draf di memori (tidak ditulis ke IndexedDB maupun localStorage), `<dialog>` konfirmasi sebelum `save` yang mengganti semua baris RT aktif dan mengosongkan `dicek`, dialog buang draf saat pindah RT atau triwulan, pola galat dan "Kirim ulang" seperti `scan.js`. Teks privasi mengingatkan crop mulai dari kolom (3) tanpa kolom Nama.
- [ ] **Step 4: Perbarui precache dan versi** (`sw.js`, tes aset), lalu jalankan `node --test tests/*.test.js` dan keempat skenario (`lembar`, `pwa`, `search`, `scan`); Expected: lulus, exit 0.
- [ ] **Step 5: Commit** (oleh Reviewer): `T-039: scan Blok IV.1`.

---

### Task 6 (T-040): Ekspor dan impor cadangan di layar Dokumen S

**Files:**
- Modify: `pages/lembar/dokumen-s.js`, `tests/browser/lembar_scenario.mjs`, `.memory/PRODUCT.md`

**Interfaces:**
- Consumes: `store.exportAll()`, `store.importAll(text)`, `ImportError` (`rt-store.js`); `downloadText` (`transfer.js`, dibuat di T-038).
- Produces: hook `s-export` (tombol), `s-import` (input berkas), `s-import-result`. Nama berkas unduhan `spkrt-lembar-<tanggal>.json`.

- [ ] **Step 1: Cek merah:** `W1` tombol `s-export` menghasilkan unduhan JSON yang `format`-nya `lembar-bantu` dan memuat RT yang ada; `W2` hapus RT lalu impor berkas itu → RT kembali, `s-import-result` menyebut jumlah ditambah; `W3` impor berkas rusak → pesan galat jelas dan RT yang ada tidak berubah; `W4` `s-export` dan `s-import` berukuran sentuh >= 44 px.
- [ ] **Step 2: Jalankan, pastikan merah tepat pada `W1`-`W4`.**
- [ ] **Step 3: Implementasi** unduhan lewat `downloadText` (`transfer.js`); impor lewat `FileReader` atau `file.text()`; tampilkan hasil `importAll` atau pesan `ImportError`; setelah impor, daftar RT dan temuan dimuat ulang. Setelah satu RT selesai disimpan pertama kali dalam sesi, tampilkan pengingat satu baris untuk mengekspor cadangan.
- [ ] **Step 4: Jalankan** `node --test tests/*.test.js` dan skenario `lembar`, `pwa`, `search`, `scan`; Expected: lulus, exit 0.
- [ ] **Step 5: Commit** (oleh Reviewer): `T-040: ekspor dan impor cadangan`.
