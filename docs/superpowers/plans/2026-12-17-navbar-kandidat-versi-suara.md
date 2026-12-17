# Navbar, Semua Kandidat, Update Aplikasi, Pencarian Suara - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (atau subagent-driven-development). Langkah memakai checkbox.

**Goal:** Drawer + toast, semua kandidat bisa dicari, update aplikasi berbasis rilis GitHub, dan cari lewat suara.

**Architecture:** Tetap PWA tanpa build. Logika baru ditaruh di modul kecil tanpa DOM bila bisa (diuji `node --test`), UI di `js/app.js` dan `pages/`. Empat task berurutan, tiap task bisa dirilis sendiri.

**Tech Stack:** HTML/JS ES module, DaisyUI 5 + Tailwind 4 (CDN), service worker, Web Speech API, GitHub REST API.

**Spec:** `.memory/decisions.md` D-043 s/d D-046; `.memory/DESIGN.md`; `.memory/PRODUCT.md`.

## Global Constraints

- Tanpa bundler, tanpa dependensi baru, tanpa `innerHTML` dari data.
- Komponen dan warna DaisyUI; kontras teks >= 4,5:1 di `corporate` dan `sunset`; target sentuh >= 44 px; baca `.agents/skills/daisyui/SKILL.md`.
- Teks UI bahasa Indonesia, disalin persis dari plan ini.
- Tiap task menaikkan `SHELL_VERSION` (T-027 `v6`, T-031 `v7`, T-028 `v8`, T-029 `v9`, T-030 `v10`; D-047: T-031 dikerjakan sebelum T-028, plan `2026-12-17-drawer-desain-ulang.md`) dan memasukkan berkas baru ke `LOCAL_ASSETS` (`sw.js`, `tests/browser/pwa_scenario.mjs`).
- Gerbang tiap task: `node --test` exit 0, lalu `node tools/webcheck.mjs run tests/browser/{pwa,search,scan}_scenario.mjs` satu per satu, semua exit 0 (EPERM: D-028 butir 5).

## Review Focus

- Termuat ulang saat update setengah jalan (jaringan putus): shell lama harus utuh (T-029).
- Kata generik ("IKAN") menghasilkan ratusan calon: panel tetap bisa digulir dan diketik (T-028, ukur di HP).
- Repo tanpa release atau API menolak (403/404): tidak ada label, tidak ada galat (T-029).
- Dialog rekam ditutup sebelum hasil datang: kotak cari tidak boleh berubah (T-030).
- Pasang ulang halaman cari sesudah DB diperbarui: mikrofon dan kamera tetap berfungsi, tanpa rekaman ganda (T-030).

---

### Task 1 (T-027): Navbar, drawer, toast

**Files:**
- Create: `js/toast.js`, `tests/test_toast.test.js`
- Modify: `index.html`, `js/app.js`, `sw.js`, `tests/browser/pwa_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Produces: `toastSpec(result) -> { text: string, variant: "alert-success"|"alert-warning"|"alert-error" }`; `showToast(doc, spec, ms = 2000)` (satu toast; yang baru menggantikan yang lama; `data-role="app-toast"`, `role="status"`).
- DOM: `data-role` = `menu-button`, `app-drawer` (checkbox), `nav-cari`, `nav-lk`, `nav-s`, `panel-cari`, `panel-lk`, `panel-s`, `drawer-footer`.

- [ ] Tulis tes:

```js
assert.deepEqual(toastSpec({ state: "ready", updated: false }), { text: "Database sudah terbaru.", variant: "alert-success" });
assert.deepEqual(toastSpec({ state: "ready", updated: true }), { text: "Database diperbarui.", variant: "alert-success" });
assert.equal(toastSpec({ state: "offline-fallback" }).variant, "alert-warning");
assert.equal(toastSpec({ state: "version-mismatch" }).variant, "alert-warning");
assert.deepEqual(toastSpec({ state: "error", error: "x" }), { text: "Pembaruan gagal: x", variant: "alert-error" });
```

- [ ] `node --test tests/test_toast.test.js` -> FAIL (modul belum ada).
- [ ] Implementasi `js/toast.js` (pindahkan `resultText` dari `app.js`), wadah `toast toast-top toast-center z-50`.
- [ ] `index.html`: tombol menu (`aria-label="Buka menu"`, ikon garis tiga), `drawer`; item dengan ikon SVG `currentColor` (lup, dokumen); "Lembar Bantu" sebagai `menu-title`; kaki drawer `mt-auto` berisi teks "SPKRT Toolkit". Hapus tablist dan `update-status`.
- [ ] `app.js`: pilih menu menampilkan satu panel, menutup drawer, memberi `menu-active` + `aria-current="page"`. Tombol database: `disabled` + `loading loading-spinner` selama cek, lalu toast.
- [ ] `pwa_scenario.mjs`: cek tab diganti cek drawer (default `panel-cari`; `nav-lk` menampilkan "Masih dalam pengembangan."; kembali ke cari, kueri bertahan; Escape menutup drawer). Cek C6 dan dua cek teks lain membaca `app-toast`; tambah cek toast hilang dalam 3000 ms.
- [ ] Perbarui DESIGN.md dan PRODUCT.md (header, drawer, toast). Jalankan gerbang. Commit (Reviewer): `T-027: navbar drawer dan toast`.

### Task 2 (T-028): Semua kandidat + kotak cari kandidat

**Files:**
- Modify: `pages/scan/match.js`, `pages/scan/scan.js`, `pages/scan/store.js`, `sw.js`, `tests/test_scan_match.test.js`, `tests/test_scan_rows.test.js`, `tests/browser/scan_scenario.mjs`, `.memory/DESIGN.md`

**Interfaces:**
- Produces: `findCandidates(db, { jenis, kualitas })` tanpa potongan jumlah, memanggil `db.search(term, 1000)`; `filterCandidates(candidates, query) -> candidates` (tiap kata harus ada di `kode nama namaKual`, tanpa beda huruf besar; query kosong = semua; urutan tetap).

- [ ] Tulis tes:

```js
// db tiruan: 40 komoditas bernama "IKAN ...", masing-masing 2 kualitas
assert.equal((await findCandidates(db, { jenis: "IKAN", kualitas: "" })).length, 80);
assert.ok(db.searchCalls.every(([, limit]) => limit === 1000));
const list = [{ kode: "0111001001", nama: "BERAS", namaKual: "IR 64" }, { kode: "0111001002", nama: "BERAS", namaKual: "PANDAN WANGI" }];
assert.deepEqual(filterCandidates(list, "beras pandan"), [list[1]]);
assert.deepEqual(filterCandidates(list, "001001"), [list[0]]);
assert.deepEqual(filterCandidates(list, "  "), list);
// store: saveDraft lalu loadDraft
assert.deepEqual(store.loadDraft()[0].candidates, []);
```

- [ ] `node --test` -> tes baru FAIL.
- [ ] Implementasi: hapus `limit` dan `maxKomoditas`; `saveDraft`/`loadDraft` mengosongkan `candidates`; sesuaikan tes store lama yang mengharapkan calon tersimpan.
- [ ] `scan.js`: bila calon > 5, pasang `input type="search"` (`data-role="cand-filter"`, label "Cari di daftar calon", tinggi 44 px) di atas daftar; hanya daftar yang menggulir (`overflow-y-auto min-h-0`), judul, kotak cari, dan "Pilih manual" tetap terlihat. Kosong: "Tidak ada calon yang cocok."
- [ ] `scan_scenario.mjs`: S4 tidak lagi membaca `draft()[2].candidates[0]` (baca dari DOM) dan tidak membatasi `options <= 5`; cek baru: calon > 5 memunculkan `cand-filter`, mengetik menyaring, memilih hasil saringan mengisi kode.
- [ ] Gerbang. Commit: `T-028: semua calon kode dan kotak cari`.

### Task 3 (T-029): Versi dan update aplikasi

**Files:**
- Create: `js/app-update.js`, `tests/test_app_update.test.js`
- Modify: `index.html`, `js/app.js`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Produces: `checkVersion({ fetchImpl, storage, now }) -> Promise<{ installed: string|null, latest: string|null, available: boolean }>` (kunci `spkrt-app-version`, `spkrt-release-check` = `{tag, at}`; jeda 3 600 000 ms; tidak pernah reject; galat storage ditelan).
- `markInstalled(storage, tag)`; `applyUpdate({ container, reload }) -> Promise<boolean>` (`container` = `navigator.serviceWorker`; tanpa controller: `reload()`, `true`).
- Pesan ke SW: `{type:"refresh-shell"}` dibalas lewat port `{ok:boolean}`; `{type:"skip-waiting"}`.

- [ ] Tulis tes `app-update`: cek pertama -> `installed === latest === "v1"`, `available false`; sesudah jeda tag "v2" -> `available true`, `installed "v1"`; dalam jeda tidak memanggil fetch; respons 404/403 dan fetch melempar -> `{installed: null, latest: null, available: false}`.
- [ ] Tulis tes SW (`test_pwa_assets.test.js`): (a) berkas shell ter-cache disajikan tanpa fetch revalidasi; (b) `refresh-shell` sukses mengganti semua berkas lokal dengan `{cache:"reload"}` dan membalas `{ok:true}`; (c) satu berkas gagal -> `{ok:false}` dan tidak satu pun berkas berubah; (d) `skip-waiting` memanggil `self.skipWaiting()`. Ganti tes revalidasi lama.
- [ ] `node --test` -> FAIL.
- [ ] `sw.js`: hapus `revalidate`; tambah handler `message` (unduh semua dulu, baru `put`); `skipWaiting` hanya lewat pesan.
- [ ] `applyUpdate`: `registration.update()`; bila ada worker baru, tunggu `installed`, kirim `skip-waiting`, reload saat `controllerchange`; bila tidak, `refresh-shell` lalu reload bila `ok`.
- [ ] Kaki drawer: `update-label` "Versi {latest} tersedia" dan `app-update-button` (ikon unduh, "Update aplikasi"), keduanya `hidden` bila `available` salah; `app-version` "SPKRT Toolkit {installed}" (tanpa versi bila null). Sukses: `markInstalled` sebelum reload. Offline: toast "Butuh internet untuk update aplikasi." Gagal: toast "Update gagal. Coba lagi." Cek versi saat buka dan saat `online`.
- [ ] `pwa_scenario.mjs`: tiru `api.github.com` dengan `context.route`; cek label/tombol tersembunyi, lalu muncul untuk "v2", dan hilang sesudah update dengan versi "v2".
- [ ] Gerbang. Commit: `T-029: versi rilis dan tombol update aplikasi`.

### Task 4 (T-030): Pencarian suara

**Files:**
- Create: `pages/search/voice.js`, `tests/test_voice.test.js`, `assets/icons/mic.png` (salinan biner `doc/05. referensi/mic_648861.png`)
- Modify: `pages/search/search.js`, `sw.js`, `tests/browser/search_scenario.mjs`, `tests/browser/pwa_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Produces: `getRecognition(win)` (`SpeechRecognition ?? webkitSpeechRecognition ?? null`); `startVoice(Recognition, { onText(text, isFinal), onError(message), onEnd() }) -> { stop(), abort() }` (`lang "id-ID"`, `interimResults true`, `continuous false`; teks di-trim dan titik akhir dibuang; sesudah `abort()` tidak ada callback); `voiceErrorText(code) -> string`.
- Salinan galat: `not-allowed`/`service-not-allowed` "Izin mikrofon ditolak. Aktifkan di setelan peramban."; `network` "Pencarian suara butuh internet. Gunakan ketik."; `no-speech` "Suara tidak terdengar. Coba lagi."; lainnya "Pencarian suara gagal. Coba lagi."

- [ ] Tulis tes dengan `Recognition` tiruan: properti diset; "beras." -> "beras"; `abort()` lalu hasil datang -> `onText` tidak dipanggil; empat pemetaan galat; `getRecognition({})` -> `null`.
- [ ] `node --test tests/test_voice.test.js` -> FAIL, implementasi, -> PASS.
- [ ] `search.js` (hanya bila tanpa `onPick`): `mic-button` 44 px, `aria-label="Cari dengan suara"`, di kiri kamera; input `pe-24`. Offline: toast "Pencarian suara butuh internet. Gunakan ketik." Tanpa dukungan: "Peramban ini tidak mendukung pencarian suara."
- [ ] Dialog info pertama (`data-role="voice-info"`, `alert alert-info`): "Butuh internet dan peramban Chrome, Edge, atau Safari. Izinkan mikrofon saat diminta. Suara dikirim ke layanan pengenal suara peramban; jangan sebut nama atau alamat responden." Tombol "Mulai bicara" (simpan `spkrt-voice-info`) dan "Batal".
- [ ] Dialog rekam (`data-role="voice-dialog"`): "Mendengarkan…", teks sementara (`aria-live="polite"`), tombol "Batal". Hasil final: isi kotak cari, tutup dialog, cari. `destroy()` dan penutupan dialog memanggil `abort()`.
- [ ] `search_scenario.mjs`: suntik `SpeechRecognition` tiruan lewat `addInitScript`; cek info hanya sekali, hasil mengisi kotak dan memunculkan daftar, "Batal" tidak mengubah kotak, `onPick` tanpa `mic-button`.
- [ ] Gerbang. Uji manual user: mikrofon asli di HP. Commit: `T-030: pencarian suara`.
