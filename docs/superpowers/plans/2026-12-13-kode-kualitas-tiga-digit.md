# Kode Kualitas Tiga Digit (T-014) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kode kualitas (variasi) di popup komoditas tampil 3 digit: `5 CDR` menjadi `005 CDR`, `14 HEMAVITON` menjadi `014 HEMAVITON`, baik popup dari pilihan hierarki maupun dari hasil pencarian.

**Architecture:** Hanya lapisan tampilan. Satu fungsi murni `formatKodeKual(value)` ditambahkan ke `pages/search/format.js` (diuji di Node), lalu dipakai di tiga titik `pages/search/search.js`. DB, pipeline, audit, controller, dan `css/app.css` tidak disentuh (D-010: `kode_kual` disimpan apa adanya tanpa `zfill`; D-012: DB diaudit terhadap Excel).

**Tech Stack:** JavaScript ES module tanpa build, `node --test`, uji web `node tools/webcheck.mjs run`.

**Spec:** `.memory/decisions.md` entri `D-024` (melengkapi `D-020` butir 4 dan `D-021`; `D-010` tidak diamandemen). Baca juga `D-010` (alasan DB tidak diubah).

## Global Constraints

- Aturan tampilan (D-024 butir 1): hanya-digit dan panjang < 3 diberi nol kiri sampai 3 digit; 3 digit tetap; non-angka atau > 3 digit tidak diubah (sesudah `trim`); `null`, `undefined`, dan kosong menjadi `""` (pemanggil menampilkan `-`).
- Tanda tangan persis: `export function formatKodeKual(value)` menerima `string | number | null | undefined` dan mengembalikan `string`; `format.js` tetap tanpa `import`, DOM, atau API Node (test 12 `tests/test_search_logic.test.js`).
- Pemakaian di `search.js` hanya tiga titik (D-024 butir 4). `kode_kom` (7 digit), kode hierarki, dan nilai yang disalin tombol Salin kode TIDAK diformat.
- Tidak mengubah `js/`, `data/`, `tools/`, `pages/search/controller.js`, `css/app.css`, `sw.js`, `format.js` selain tambahan fungsi baru (`formatPageBadge` dan `formatCommodityCard` tidak berubah).
- Tanpa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`. Ubah file hanya dengan `edit_file` atau `apply_patch`. Hanya Reviewer yang commit (stage saja).

## Review Focus

- Kode non-standar jangan rusak: `A1` dan `1234` tampil apa adanya (tidak dipotong, tidak diberi nol); test 3.
- Idempotensi: kode yang sudah `005` tidak boleh menjadi `0005` bila fungsi dipanggil dua kali; test 2.
- Filter variasi sinkron dengan yang terlihat: mengetik `005` menemukan `5 CDR`, dan mengetik `14` menemukan `014 HEMAVITON`; J2.
- Kode kosong/`null`: tampil `-`, bukan `000` atau `undefined`; test 4 dan `|| "-"` di `search.js`.
- Kode komoditas 7 digit dan nilai Salin kode tidak ikut diformat: skenario D3-D4 yang sudah ada (`clip === kode_kom`) harus tetap lulus tanpa diubah.

---

### Task 1: `formatKodeKual` dan pemakaiannya di popup

**Files:**
- Modify: `pages/search/format.js` (tambah satu fungsi ekspor)
- Modify: `pages/search/search.js` (impor + tiga pemakaian)
- Modify: `tests/test_search_logic.test.js` (impor + 4 test)
- Modify: `tests/browser/search_scenario.mjs` (grup baru J1-J2, komentar kepala)

**Interfaces:**
- Consumes: baris `kualitas` dari `controller.getState().detail.kualitas` (`{ kode_kual, nama_kual }`, `kode_kual` bertipe teks), dan `card.matchedKualitas[]` dengan bentuk yang sama.
- Produces: `formatKodeKual(value: string | number | null | undefined): string` di `pages/search/format.js`. Tidak ada perubahan API controller atau hook `data-role` baru.

- [ ] **Step 0: Gerbang tree bersih**

  Jalankan `git_status`. Syarat: `T-012` dan `T-013` sudah di-commit Reviewer (`assets/icons/camera.png` dan `assets/icons/search.png` ter-track; `pages/search/search.js` dan `tests/browser/search_scenario.mjs` TIDAK staged/modified; `.memory/` dikecualikan). Bila belum, berhenti dan lapor ke user: `T-014` menunggu commit `T-012` dan `T-013` (`D-024` butir 7). Catat `git_status` awal di Bukti.

- [ ] **Step 1: Test Node (merah dulu)**

  Di `tests/test_search_logic.test.js` tambahkan `formatKodeKual` ke impor dari `../pages/search/format.js`, lalu tambah empat test (nama persis):
  - `formatKodeKual pads one- and two-digit kualitas codes to three digits`: `"5"` menjadi `"005"`, `"14"` menjadi `"014"`, `"0"` menjadi `"000"`, `5` (number) menjadi `"005"`.
  - `formatKodeKual keeps three-digit codes unchanged and is idempotent`: `"605"` tetap `"605"`, `"005"` tetap `"005"`, `formatKodeKual(formatKodeKual("5"))` sama dengan `"005"`.
  - `formatKodeKual trims and leaves non-numeric or longer codes unchanged`: `" 5 "` menjadi `"005"`, `"A1"` tetap `"A1"`, `"5A"` tetap `"5A"`, `"1234"` tetap `"1234"`, `"1 2"` tetap `"1 2"`.
  - `formatKodeKual returns an empty string for null, undefined, and blank values`: `null`, `undefined`, `""`, dan `"   "` semuanya menjadi `""`.

- [ ] **Step 2: Jalankan test Node, pastikan MERAH**

  Run: `node --test tests/test_search_logic.test.js`
  Expected: kode keluar bukan `0`; berkas gagal dimuat karena `format.js` belum mengekspor `formatKodeKual` (pesan memuat `does not provide an export named 'formatKodeKual'`). Catat ekor keluaran mentah di Bukti.

- [ ] **Step 3: Implementasikan `formatKodeKual(value)` di `pages/search/format.js`**

  Ekspor fungsi murni dengan tanda tangan di atas; letakkan sesudah fungsi yang ada, dengan komentar satu baris yang menyebut `D-024`. Pendekatan: `String(value ?? "").trim()`; bila hasil `/^\d+$/` dan `length < 3` maka `padStart(3, "0")`; selain itu kembalikan hasil `trim` apa adanya. Tanpa `import`, tanpa DOM.

- [ ] **Step 4: Jalankan test Node, pastikan HIJAU**

  Run: `node --test tests/test_search_logic.test.js`
  Expected: `# tests 16`, `# pass 16`, `# fail 0` (12 lama + 4 baru; test 12 tentang kebersihan `format.js` tetap lulus).

- [ ] **Step 5: Tambah grup J1-J2 di `tests/browser/search_scenario.mjs` (merah dulu)**

  Sisipkan sesudah grup `D6-D8` dan sebelum bagian `F1-F4` (modal sudah tertutup; sesi berikutnya memulai ulang, jadi tidak ada pemulihan lain). Persiapan (di luar `group`, gaya yang sama dengan blok D1-D8): `searchInput.fill("HEMAVITON")`, tunggu `[data-role="komoditas-row"][data-kode-kom="0511003"]` terlihat, klik, lalu `waitForFunction` hingga `kualitas-modal` terbuka dan `kualitas-row` > 0. Lalu `await group("J1-J2", [...], ...)` dengan label dan syarat lulus:
  - **J1** `J1 modal 0511003: semua kode kualitas 3 digit; 005 CDR dan 014 HEMAVITON ada`: kumpulkan tiap `kualitas-row` sebagai `{ code: <teks .kode-text>, name: <teks nama> }`; lulus bila SEMUA `code` cocok `/^\d{3}$/`, ada baris `code === "005"` dengan `name.trim() === "CDR"`, dan ada baris `code === "014"` dengan `name.trim() === "HEMAVITON"`; cetak beberapa kode pertama.
  - **J2** `J2 filter "005" menemukan CDR (bukan HEMAVITON); filter "14" menemukan HEMAVITON`: isi `[data-role="kualitas-filter"]` dengan `005`, tunggu `kualitas-row` atau `kualitas-empty` ada (render filter terjadi pada event input), lalu lulus bila ada baris `005` dengan nama `CDR` dan TIDAK ada baris `014`; ulangi dengan `14`: ada baris `014` dengan nama `HEMAVITON`.
  Sesudah grup: kosongkan filter (`fill("")`) dan tutup modal lewat `close-modal`, tunggu `open === false`. Evaluasi harus tidak melempar bila elemen tak ada (agar tiap cek tercatat terpisah di fase merah). Perbarui komentar kepala file: total cek menjadi 47 dan sebut T-014 (`D-024`, plan ini). Bila pencarian `HEMAVITON` ternyata tidak memuat `0511003` pada data nyata, catat sebagai ruling dan pilih kueri lain yang menampilkan komoditas yang sama.

- [ ] **Step 6: Jalankan skenario, pastikan MERAH**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar bukan `0`; `FAIL` tepat pada J1 dan J2; `RESULT search_scenario checks=47 pass=45 fail=2`. Bila jumlah gagal berbeda (cek lulus hampa), perketat cek itu. Catat ekor keluaran mentah di Bukti. (Fungsi sudah ada tetapi belum dipakai di `search.js`, jadi popup masih menampilkan `5` dan `14`.)

- [ ] **Step 7: Pakai `formatKodeKual` di `pages/search/search.js`**

  Tambah `import { formatKodeKual } from "./format.js";` di samping impor yang ada. Ganti tepat tiga titik: (a) teks kode pada setiap `kualitas-row` menjadi `formatKodeKual(k.kode_kual) || "-"`; (b) `hay` di filter variasi menjadi `${formatKodeKual(k.kode_kual)} ${k.nama_kual ?? ""}` (tetap `.toLowerCase()`); (c) cadangan catatan menjadi `first.nama_kual || formatKodeKual(first.kode_kual)`. Tidak ada perubahan lain (tanpa menyentuh `kode_kom`, header modal, `copy-code`, atau CSS).

- [ ] **Step 8: Jalankan skenario, pastikan HIJAU**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar `0`, `PASS search_scenario checks=47 pass=47 fail=0`; D3-D4 (`clip === kode_kom`) tetap lulus; G1 bersih. Skenario `webcheck` tidak menulis log rinci saat lulus; untuk mencatat angka, bungkus sementara di `tmp/` (gitignored) dan hapus sesudahnya.

- [ ] **Step 9: Suite penuh**

  Run: `node --test` (tanpa argumen). Expected: `# tests 126`, `# pass 126`, `# fail 0` (122 + 4 baru; catat selisih).
  Run: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`. Expected: `Ran 30 tests` / `OK`.

- [ ] **Step 10: Stage dan handoff**

  `git add` HANYA empat path: `pages/search/format.js`, `pages/search/search.js`, `tests/test_search_logic.test.js`, `tests/browser/search_scenario.mjs`. `git_status` memastikan tepat empat path ter-stage dan `js/`, `data/`, `tools/`, `css/app.css`, `pages/search/controller.js`, `sw.js` tidak berubah. Jangan memakai `git add -A`. Kirim handoff ke `.agents/inbox/reviewer.md`.
