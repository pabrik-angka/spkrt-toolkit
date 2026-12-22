# Lembar Bantu BL (Blok V) dan Rekap Blok VI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Petugas memindai lembar BL per RT per bulan, memeriksa dan mengoreksinya sebagai draf, menyimpan setelah konfirmasi, dan melihat rekap per kualitas selama dua bulan ditata per kelompok seperti Blok VI dokumen S, lengkap dengan halaman S.

**Architecture:** Tujuh task berurutan. T-041 (model baris BL dan perluasan dokumen RT), T-043 (aturan temuan), dan T-044 (rekap Blok VI) adalah modul murni dengan `node --test`. T-042 menambah pencarian kode 10 digit ke klien database. T-045 menambah pembaca Gemini untuk BL (memakai `spec` dari T-037). T-046 dan T-047 membangun layar di panel "Dokumen S". Aturan BL berupa kode karena bergantung pada hasil pencarian database; bentuk `Finding` sama dengan `rules.js` sehingga `applyDismissed` dan `summarize` dipakai ulang.

**Tech Stack:** HTML + JS ES module (zero build) + DaisyUI 5, IndexedDB lewat `rt-store.js`, SQLite WASM lewat `js/db.js`, Gemini (`pages/scan/gemini.js`), `node --test`, skenario Playwright via `node tools/webcheck.mjs run`.

**Spec:** `docs/superpowers/specs/2026-12-20-lembar-bantu-bl-blok-vi-design.md`, `D-056`; plan sebelumnya `docs/superpowers/plans/2026-12-20-lembar-bantu-blok-iv1.md` (T-035 sampai T-040 harus `done`); `.memory/DESIGN.md`, `.memory/PRODUCT.md` untuk UI.

## Global Constraints

- Sel BL: `tgl`, `no`, `harga`, `nilai`, `cara`, `pasar` bilangan bulat >= 0, `null`, atau `"?"`; `jumlah` bilangan >= 0 (boleh desimal), `null`, atau `"?"`; `kode` teks 10 digit, `""`, atau `"?"`; `satuan` huruf besar maks 20 karakter; `nama` maks 120 karakter; maksimal 200 baris per lembar.
- Tidak boleh ada kolom, isian, atau berkas yang menyimpan atau mengirim nama atau alamat responden. Kolom (10) Keterangan tidak dibaca dan tidak disimpan. Gambar yang dikirim ke Gemini hanya hasil crop petugas.
- Nilai rekap = `Math.round(jumlah * harga)`; nilai tertulis hanya pembanding (`BL-NILAI-BEDA`, toleransi selisih 1).
- Hasil scan tidak tersimpan sebelum petugas mengonfirmasi lewat modal; lembar yang sudah tersimpan tidak berubah sampai saat itu. Draf hanya hidup di memori layar. Scan ulang bulan dan halaman yang sama menggantikan hanya lembar itu dan menghapus kunci `dicek` berawalan `BL<bulan>-<lembar>/`.
- Penyimpanan memakai `rt-store.js` bertingkat (D-055); status `utama`, `cadangan`, `gagal` tetap terlihat. Berkas ekspor `versi: 2`, impor menerima 1 dan 2.
- Kode `01xxxxxxxx` selalu error dan tidak pernah masuk rekap. Rekap dihitung saat tampil, tidak disimpan.
- DOM tanpa `innerHTML`; warna hanya token tema; target sentuh >= 44 px; tanpa scroll horizontal di 390 px; teks tingkat ("Error", "Peringatan") selalu ada.
- `sw.js`: `SHELL_VERSION` naik satu dari nilai yang berlaku pada task yang menambah berkas precache (T-046, T-047; `D-050` butir 3). Berkas baru masuk `LOCAL_ASSETS` dan `tests/test_pwa_assets.test.js`.
- Perintah verifikasi: `node --test tests/*.test.js`; skenario: `node tools/webcheck.mjs run tests/browser/<nama>.mjs` (dari salinan di luar `P:\` bila `EPERM`, `D-028` butir 5). Hasil uji tidak boleh bergantung pada jaringan; Gemini ditiru seperti `scan_scenario.mjs`.

## Review Focus

- Kode berawalan `01` (juga `0100000000`) menjadi error `BL-KODE-01`, tidak masuk rekap, dan dihitung di "baris tidak masuk rekap" (tes di T-043 dan T-044).
- Scan ulang lembar yang sama menggantikan hanya lembar itu; lembar bulan atau halaman lain dan `dicek` miliknya utuh (tes di T-041 dan T-046).
- Satu kualitas dengan cara perolehan atau jenis pasar berbeda menampilkan semua kode ("1, 6"), bukan salah satunya (tes di T-044).
- Satu kualitas dengan satuan berbeda ("KG" dan "BUNGKUS") tidak dijumlahkan menjadi satu angka (tes di T-044).
- Database belum siap atau pencarian kode gagal: aturan database dilewati tanpa error palsu, rekap tidak melempar, dan layar menyebut bahwa kode belum bisa diperiksa (tes di T-043 dan T-046).

---

### Task 1 (T-041): Model baris BL dan lembar BL di dokumen RT

**Files:**
- Create: `pages/lembar/bl-model.js`, `tests/test_lembar_bl_model.test.js`
- Modify: `pages/lembar/rt-store.js`, `tests/test_lembar_store.test.js`

**Interfaces:**
- Consumes: `UNREADABLE` (`art-model.js`); `createRt`, `normalizeRt`, `buildExport`, `importAll`, `removeArtRow` (`rt-store.js`).
- Produces (`bl-model.js`): `BL_COLUMNS: readonly ["tgl","no","kode","nama","jumlah","satuan","harga","nilai","cara","pasar"]`; `parseInteger(text: string): number | null | "?"` (spasi, titik, dan koma dibuang sebagai pemisah ribuan; `""` menjadi `null`; selain angka menjadi `"?"`); `parseJumlah(text: string): number | null | "?"` (titik atau koma tunggal = desimal); `parseKode(text: string): string` (spasi dibuang; `""` tetap `""`; ada karakter non-angka menjadi `"?"`); `normalizeSatuan(text: unknown): string`; `normalizeBlRow(raw: unknown): BlRow` (kunci hilang atau tak sah menjadi `null`, `""` untuk teks); `createBlRow(): BlRow`; `nilaiHitung(row: BlRow): number | null` (`null` bila `jumlah` atau `harga` bukan bilangan); `splitKode(kode: string): { kom: string, kual: string } | null` (`null` bila bukan tepat 10 digit); `pasarEfektif(row: BlRow): number | "?"` (`pasar` `null` menjadi 1, Pasar Tradisional; `"?"` tetap `"?"`; bilangan dikembalikan apa adanya; dipakai aturan dan rekap, nilai tersimpan tidak diubah).
- Produces (`rt-store.js`, tambahan): `blKey(bulan: 1 | 2, lembar: number): string` (`"1-3"`); `setBlLembar(rt: Rt, bulan: 1 | 2, lembar: number, rows: BlRow[], now?: () => Date): Rt` (mengganti lembar itu saja, menormalkan baris, memotong di 200, mengisi `diubah`, menghapus kunci `dicek` berawalan `BL<bulan>-<lembar>/`; melempar `RangeError` bila `bulan` bukan 1 atau 2 atau `lembar` bukan bilangan bulat 1-999); `removeBlLembar(rt, bulan, lembar): Rt` (juga menghapus kunci `dicek` itu); `setBlCell(rt, bulan, lembar, row: number, col: BlColumn, value: unknown): Rt` (menormalkan nilai sesuai kolom; lembar atau baris tak ada: `RangeError`); `listBlLembar(rt): { bulan: 1 | 2, lembar: number, jumlahBaris: number }[]` (urut bulan lalu lembar). `Rt` memuat `bl: Record<string, { bulan, lembar, diubah, rows: BlRow[] }>`; `createRt` mengisi `{}`; `normalizeRt` mengembalikan `bl` ter-normalisasi (kunci dihitung ulang, bulan di luar 1-2 dan lembar tak sah dibuang); `buildExport` memakai `versi: 2`; `importAll` menerima `versi` 1 dan 2.
- Consumed oleh: T-043 (`BlRow`, `nilaiHitung`, `splitKode`), T-044, T-045 (`parseInteger`, `parseJumlah`, `parseKode`, `normalizeSatuan`, `normalizeBlRow`), T-046 (`setBlLembar`, `removeBlLembar`, `setBlCell`, `listBlLembar`).

- [ ] **Step 1: Tulis tes model** (`test_lembar_bl_model.test.js`): `parseInteger("125,000")` 125000; `"2.500.000"` 2500000; `"1 5"` 15; `""` dan `"  "` `null`; `"abc"`, `"-3"`, `"1.5x"` `"?"`; `parseJumlah("1")` 1; `"1,5"` dan `"1.5"` 1.5; `"0,25"` 0.25; `""` `null`; `"1,5,2"` dan `"kg"` `"?"`; `parseKode("121 100 5001")` `"1211005001"`; `""` `""`; `"12110O5001"` `"?"`; `normalizeSatuan("  kali ")` `"KALI"`, teks 30 karakter dipotong 20, `"12"` menjadi `""`; `nilaiHitung({jumlah: 2.5, harga: 1000})` 2500, `{jumlah: 3, harga: 3333}` 9999, `{jumlah: "?", harga: 5}` `null`; `splitKode("1211005001")` `{kom: "1211005", kual: "001"}`, sembilan digit `null`; `pasarEfektif({pasar: null})` 1, `{pasar: 4}` 4, `{pasar: "?"}` `"?"`; `normalizeBlRow({kode: 5, satuan: 7, cara: "x"})` memberi `kode: ""`, `satuan: ""`, `cara: null`, kunci lain bernilai awal; `BL_COLUMNS` tepat 10 nama berurutan.
- [ ] **Step 2: Jalankan, pastikan GAGAL** (`node --test tests/test_lembar_bl_model.test.js`).
- [ ] **Step 3: Implementasi `bl-model.js`** sesuai Interfaces.
- [ ] **Step 4: Jalankan, pastikan LULUS.**
- [ ] **Step 5: Tambah tes store** di `test_lembar_store.test.js`: `createRt` memuat `bl: {}`; `setBlLembar(rt, 1, 2, rows)` lalu `listBlLembar` memberi `[{bulan: 1, lembar: 2, jumlahBaris: n}]`; mengganti lembar `1-2` tidak mengubah lembar `1-3` dan `2-2` (bandingkan dengan `deepStrictEqual`) dan menghapus hanya kunci `dicek` `BL1-2/...` (kunci `BL1-3/...` dan `S4-KRT-TEPAT-1#-` tetap); `removeBlLembar` menghapus lembar dan kunci `dicek`-nya; `setBlLembar` dengan 250 baris menyimpan 200; `setBlLembar(rt, 3, 1, [])` dan `(rt, 1, 0, [])` melempar `RangeError`; `setBlCell` pada kolom `harga` dengan `"3.000"` menyimpan 3000 dan mengembalikan salinan baru (RT lama tak berubah); `setBlCell` pada lembar tak ada melempar `RangeError`; `normalizeRt` membuang `bl["5-1"]` dan `bl["1-1000"]`, memperbaiki kunci yang tidak cocok dengan isinya, dan memberi `bl: {}` untuk dokumen lama tanpa `bl`; `exportAll` berisi `versi: 2` dan `bl`; `importAll` untuk berkas `versi: 1` tanpa `bl` berhasil (`bl: {}`) dan `versi: 3` ditolak dengan `ImportError`.
- [ ] **Step 6: Jalankan, pastikan GAGAL.**
- [ ] **Step 7: Implementasi perubahan `rt-store.js`;** perbarui tes ekspor lama yang menyebut `versi: 1`. `removeArtRow` tidak boleh menyentuh kunci `dicek` berawalan `BL`.
- [ ] **Step 8: Jalankan `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 9: Commit** (oleh Reviewer): `T-041: model baris BL dan lembar BL di dokumen RT`.

---

### Task 2 (T-042): Pencarian kode 10 digit dan daftar kelompok S di klien database

**Files:**
- Modify: `js/db-queries.js`, `js/db.js`, `tests/test_db_queries.test.js`, `tests/browser/search_scenario.mjs`

**Interfaces:**
- Produces (`db-queries.js`): `buildKomoditasByKodeQuery(kodeKoms: string[]): { sql: string, params: string[] }` (`kode_kom IN (...)`, kolom `id, kode_k, kode_kom, nama, hal_s_min, hal_s_max, method_s, hal_lk_min, hal_lk_max, method_lk`); `buildKualitasByKomoditasIdsQuery(ids: number[]): { sql, params }` (kolom `komoditas_id, kode_kual, nama_kual`); `buildKelompokSQuery(): { sql, params }` (level `KELOMPOK`, `kode_k != '01'`, `hal_s_min IS NOT NULL`, urut `kode_k`; kolom `kode_k, kode_kom, nama, hal_s_min, hal_s_max, method_s`). Ketiganya melempar `RangeError` bila daftar kosong atau berisi lebih dari 500 elemen (kecuali `buildKelompokSQuery`).
- Produces (`db.js`, pada klien): `lookupKodes(kodes: string[]): Promise<Map<string, { komoditas: KomoditasRow | null, kualitas: { kode_kual: string, nama_kual: string } | null }>>` (setiap kode masukan ada di Map; bukan 10 digit angka: `komoditas: null, kualitas: null`; kualitas dicocokkan lewat `formatKodeKual(kode_kual)` dari `pages/search/format.js` terhadap 3 digit terakhir, jadi `"5"` di DB cocok dengan `"005"`; kode ganda dalam masukan diproses sekali; pencarian dipecah per 200 kode); `listKelompokS(): Promise<KelompokRow[]>`. Keduanya menolak dengan `Error` "DB belum siap" bila `isReady()` salah (pola `search`).
- Consumed oleh: T-043 (bentuk `LookupEntry` = isi Map), T-044, T-046, T-047.

- [ ] **Step 1: Tulis tes unit** (`test_db_queries.test.js`): ketiga builder menghasilkan `sql` berparameter (tanpa nilai disisipkan ke teks SQL; jumlah `?` sama dengan `params.length`); daftar kosong dan 501 elemen melempar `RangeError`; `buildKelompokSQuery().sql` memuat `kode_k != '01'` dan `hal_s_min IS NOT NULL`.
- [ ] **Step 2: Jalankan, pastikan GAGAL** (`node --test tests/test_db_queries.test.js`).
- [ ] **Step 3: Implementasi builder** dan `lookupKodes`, `listKelompokS` sesuai Interfaces; satu kueri komoditas dan satu kueri kualitas per potongan, perakitan Map di `db.js`.
- [ ] **Step 4: Jalankan `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 5: Tambah grup `N1`-`N6` di `search_scenario.mjs`** (DB nyata): `N1` kode komoditas `0212004` dengan kualitas yang ada di DB menghasilkan `komoditas` dan `kualitas` terisi (ambil kualitas pertama lewat `dbClient.getKualitas`); `N2` kode yang sama dengan kualitas `"999"` memberi `komoditas` terisi, `kualitas: null`; `N3` `"9999999001"` memberi keduanya `null`; `N4` `"01"+ 8 digit` yang ada di DB (ambil satu komoditas kelompok 01) tetap ditemukan oleh `lookupKodes` (penolakan kelompok adalah tugas aturan, bukan pencarian); `N5` kualitas bernomor 1 digit di DB (cari lewat `getKualitas` satu komoditas yang `kode_kual` nya `"5"` atau `"05"`; bila tidak ada, pilih kode_kual terpendek) cocok dengan `"00N"`; `N6` `listKelompokS()` mengembalikan tepat kelompok `02`-`09`, `11`, `12` (10 elemen, tanpa `10` dan `01`) dengan `hal_s_min` bukan `null`.
- [ ] **Step 6: Jalankan** `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`; Expected: seluruh cek lulus, exit 0 (grup lama tetap lulus; `B1` yang flaky bukan regresi, ulangi run).
- [ ] **Step 7: Commit** (oleh Reviewer): `T-042: pencarian kode 10 digit di klien database`.

---

### Task 3 (T-043): Aturan temuan BL

**Files:**
- Create: `pages/lembar/bl-rules.js`, `tests/test_lembar_bl_rules.test.js`

**Interfaces:**
- Consumes: `BlRow`, `nilaiHitung`, `splitKode` (`bl-model.js`); `Finding` bentuk `{ key, ruleId, level, row, message }`, `applyDismissed`, `summarize` (`rules.js`); `LookupEntry` = nilai Map dari `lookupKodes` (T-042).
- Produces: `evaluateBl(lembar: { bulan: 1 | 2, lembar: number, rows: BlRow[] }, ctx: { lookup: Map<string, LookupEntry> | null, kelompokS: Set<string> | null }): Finding[]` (`lookup: null` atau `kelompokS: null` = database belum siap: aturan yang memakainya dilewati; urutan: per baris naik, dalam satu baris urutan tabel di spec, `TAK-TERBACA` paling akhir; `key` = `BL<bulan>-<lembar>/<ruleId>#<indeks baris>`; pesan Indonesia singkat yang menyebut nomor baris tampilan (`indeks + 1`) dan nomor kolom dokumen, mis. "Baris 3: kode kelompok 10 tidak ada di Dokumen S"). Daftar `ruleId` persis tabel di spec: `TAK-TERBACA`, `BL-KODE-KOSONG`, `BL-KODE-FORMAT`, `BL-KODE-01`, `BL-KODE-KELOMPOK`, `BL-KODE-KOMODITAS`, `BL-KODE-KUALITAS`, `BL-NAMA-BEDA`, `BL-JUMLAH-KOSONG`, `BL-HARGA-KOSONG`, `BL-ANGKA-NOL`, `BL-NILAI-BEDA`, `BL-CARA`, `BL-PASAR`, `BL-TGL`, `BL-NO-GANDA`.
- Consumed oleh: T-046 (`evaluateBl`, dan `applyDismissed`, `summarize` dari `rules.js`).

- [ ] **Step 1: Tulis tes** (`test_lembar_bl_rules.test.js`):
  - Tes tabel `FIXTURES = { [ruleId]: { bad: rows, good: rows } }` untuk ke-16 id; assert `evaluate(bad)` memuat temuan ber-`ruleId` itu dan `evaluate(good)` tidak. Tes meta: kunci `FIXTURES` sama dengan daftar id di spec (dibaca dari konstanta `RULE_IDS` yang diekspor `bl-rules.js`).
  - Baris contoh sah (dari BL nyata): `{tgl: 1, no: 1, kode: "1211005001", nama: "PREMI ASURANSI BPJS NON-PBI", jumlah: 1, satuan: "BULAN", harga: 125000, nilai: 125000, cara: 1, pasar: 3}` dengan `lookup` tiruan (komoditas `1211005`, kualitas `001`, `kode_k` `"12"`) dan `kelompokS` berisi `"02"`-`"09"`, `"11"`, `"12"` menghasilkan nol temuan.
  - `kode "0111001001"` menghasilkan `BL-KODE-01` dan tidak `BL-KODE-KELOMPOK`; `"1011001001"` menghasilkan `BL-KODE-KELOMPOK`; `"121100500"` (9 digit) hanya `BL-KODE-FORMAT`.
  - Sel `"?"`: baris `{kode: "1211005001", jumlah: "?", harga: 1000, ...}` tidak menghasilkan `BL-JUMLAH-KOSONG` maupun `BL-NILAI-BEDA`; hanya `TAK-TERBACA` untuk baris itu, pesan memuat `(5)`. Kode `"?"` hanya `TAK-TERBACA`.
  - `nilai`: `{jumlah: 3, harga: 3333, nilai: 9999}` tanpa `BL-NILAI-BEDA`; `nilai: 10000` memunculkannya; `nilai: null` tidak memunculkannya.
  - `lookup: null` dan `kelompokS: null`: baris dengan kode salah tidak menghasilkan `BL-KODE-KOMODITAS`, `BL-KODE-KUALITAS`, `BL-KODE-KELOMPOK`, `BL-NAMA-BEDA` (dan tidak melempar); aturan non-database tetap jalan.
  - `BL-NAMA-BEDA`: nama "TOKEN LISTRIK PLN 2200 VA" terhadap komoditas "TOKEN LISTRIK" tidak memunculkannya; nama "BAJU KAOS" terhadap "TOKEN LISTRIK" memunculkannya; kata lebih pendek dari 3 karakter diabaikan.
  - `BL-NO-GANDA`: dua baris `no: 4` memberi temuan pada baris kedua saja (`row: 1`).
  - Domain kode: `cara` 1 sampai 6 sah dan `cara` 0, 7, serta `null` memunculkan `BL-CARA`; `pasar` 1 sampai 5 sah dan `pasar` 0 dan 6 memunculkan `BL-PASAR`; `pasar: null` tidak memunculkan temuan apa pun (dihitung 1). Baris contoh nyata dengan `cara: 6, pasar: 3` (sewa rumah milik sendiri) tidak menghasilkan temuan.
  - `key` dan `applyDismissed`: temuan baris indeks 2 lembar `{bulan: 2, lembar: 3}` ber-`key` `BL2-3/BL-TGL#2`; `applyDismissed` dengan `dicek: ["BL2-3/BL-TGL#2"]` menandai warning itu `dicek: true` dan tidak menandai error ber-`key` yang ada di `dicek`.
- [ ] **Step 2: Jalankan, pastikan GAGAL.**
- [ ] **Step 3: Implementasi `bl-rules.js`:** satu fungsi kecil per aturan (`row, ctx` menjadi temuan atau `null`), digabung dalam larik berurutan; sel `"?"` membuat aturan yang menyentuh sel itu dilewati (logika tiga nilai, sama dengan T-035). Ekspor `RULE_IDS`.
- [ ] **Step 4: Jalankan `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 5: Commit** (oleh Reviewer): `T-043: aturan temuan BL`.

---

### Task 4 (T-044): Rekap Blok VI per kelompok

**Files:**
- Create: `pages/lembar/blok-vi.js`, `tests/test_lembar_blok_vi.test.js`

**Interfaces:**
- Consumes: `BlRow`, `nilaiHitung`, `splitKode` (`bl-model.js`); `Rt` dengan `bl` (T-041); `LookupEntry` dan `KelompokRow` (T-042); `formatKodeKual` (`pages/search/format.js`).
- Produces: `buildBlokVI(rt: Rt, lookup: Map<string, LookupEntry>, kelompokS: KelompokRow[]): { groups: BlokVIGroup[], dikecualikan: number }` dengan `BlokVIGroup = { kodeK: string, nama: string, entries: BlokVIEntry[], tidakPasti: number }` dan `BlokVIEntry = { kode: string, kodeKom: string, kodeKual: string, namaKomoditas: string, namaKualitas: string, cara: number[], pasar: number[], jumlah: { satuan: string, nilai: number }[], nilai: number, tidakPasti: number, komoditas: KomoditasRow }`. Satu `BlokVIGroup` untuk setiap elemen `kelompokS` (urutan sama, termasuk yang `entries` kosong). `kodeKual` 3 digit. `cara` dan `pasar` unik naik. `jumlah` urut abjad satuan, nilai dibulatkan 4 desimal. `entries` urut `kode`. `tidakPasti` entri = jumlah baris dengan `jumlah`, `harga`, atau `cara` bukan bilangan (`null` atau `"?"`) atau `pasar` `"?"`; `pasar` `null` tidak tak-pasti dan masuk sebagai 1 lewat `pasarEfektif` (`bl-model.js`). `tidakPasti` kelompok = jumlah `tidakPasti` entrinya. `dikecualikan` = baris yang `kode`-nya bukan 10 digit, berawalan `01`, tidak ada di `lookup` (komoditas atau kualitas `null`), atau berkelompok di luar `kelompokS`. `formatEntryCodes(codes: number[]): string` mengembalikan `"1, 6"` (dipakai T-047). Lembar bulan 1 dan 2 dari semua lembar digabung; baris dengan `jumlah` bukan bilangan tidak ikut jumlah dan baris dengan `nilaiHitung` `null` tidak ikut `nilai`, tetapi tetap ikut `cara`/`pasar` bila bilangan dan terhitung di `tidakPasti`.
- Consumed oleh: T-047.

- [ ] **Step 1: Tulis tes** (`test_lembar_blok_vi.test.js`) dengan RT tiruan dan `lookup` tiruan:
  - Data contoh dari BL nyata: lima baris di dua lembar (bulan 1 dan bulan 2): `0742001008` (BCA, 1 BULAN, 15000, cara 1, pasar 3) di bulan 1 dan 2, `0742001010` (BRI, 12000), `0749004006` dua baris di lembar yang sama dengan harga 3000 (pasar 5) dan 2500 (pasar 5, satuan sama) → entri `0749004006` bernilai 5500, `jumlah` `[{satuan: "KALI", nilai: 2}]`; entri `0742001008` bernilai 30000 dan `jumlah` `[{satuan: "BULAN", nilai: 2}]`.
  - `cara` berbeda untuk satu kualitas (baris cara 1 dan baris cara 6) menghasilkan `cara: [1, 6]`; `formatEntryCodes([1, 6])` `"1, 6"`, `formatEntryCodes([3])` `"3"`, `formatEntryCodes([])` `""`.
  - Satuan berbeda untuk satu kualitas: baris `{jumlah: 2, satuan: "KG"}` dan `{jumlah: 3, satuan: "BUNGKUS"}` menghasilkan `jumlah` `[{satuan: "BUNGKUS", nilai: 3}, {satuan: "KG", nilai: 2}]`, tidak satu angka 5.
  - Kode `"0111001001"`, `"1011001001"` (kelompok 10), `"9999999001"` (tak ada di `lookup`), `"12345"`, `"?"`, dan `""` tidak membuat entri dan menaikkan `dikecualikan` satu per baris (total 6 pada data uji).
  - Sel tak pasti: baris dengan `jumlah: "?"` tidak menambah `jumlah` maupun `nilai`, menaikkan `tidakPasti` entri dan kelompok masing-masing 1; baris dengan `cara: null` tidak menambah `cara` tetapi tetap menambah nilai dan `tidakPasti`.
  - Jenis pasar kosong: baris `pasar: null` menghasilkan `pasar: [1]` dan tidak menaikkan `tidakPasti`; baris `pasar: null` bersama baris `pasar: 3` pada kode yang sama menghasilkan `pasar: [1, 3]`; baris `pasar: "?"` tidak menambah `pasar` dan menaikkan `tidakPasti` 1.
  - Setiap `kelompokS` menghasilkan grup, termasuk grup tanpa entri (`entries: []`, `tidakPasti: 0`); RT tanpa `bl` (`{}`) menghasilkan semua grup kosong dan `dikecualikan: 0`; `lookup` kosong menghasilkan `dikecualikan` sama dengan jumlah baris.
  - `nilai` 2.5 KG x 1000 = 2500; tiga baris 0.1 KG menjumlah `0.3` (bukan `0.30000000000000004`).
- [ ] **Step 2: Jalankan, pastikan GAGAL.**
- [ ] **Step 3: Implementasi `blok-vi.js`:** kelompokkan baris sah per `kode` memakai `Map`, jumlahkan per satuan dengan pembulatan 4 desimal.
- [ ] **Step 4: Jalankan `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 5: Commit** (oleh Reviewer): `T-044: rekap Blok VI per kelompok`.

---

### Task 5 (T-045): Pembaca Gemini untuk lembar BL

**Files:**
- Create: `pages/lembar/bl-reader.js`, `tests/test_lembar_bl_reader.test.js`

**Interfaces:**
- Consumes: `buildRequest`, `parseResponse`, `readTable`, `ScanError` dengan `spec` (`pages/scan/gemini.js`, T-037); `parseInteger`, `parseJumlah`, `parseKode`, `normalizeSatuan`, `normalizeBlRow` (`bl-model.js`).
- Produces: `BL_SPEC` (`fields` = `["tgl","no","kode","nama","jumlah","satuan","harga","nilai","cara","pasar"]`; skema 10 properti string, semua `required`; prompt di Step 3); `toBlRows(rawRows: Record<string, string>[]): BlRow[]` (baris yang seluruh selnya kosong dibuang); `readBl({ imageBase64, apiKey, fetchImpl, models, timeoutMs }): Promise<BlRow[]>`.
- Consumed oleh: T-046.

- [ ] **Step 1: Tulis tes** (`test_lembar_bl_reader.test.js`): `buildRequest("AAA", BL_SPEC)` berskema 10 properti dengan `required` yang sama dan memuat `inline_data`; teks prompt menyebut "tanda tanya" untuk sel tidak terbaca, melarang menebak, menyebut bahwa kolom Keterangan tidak dibaca, dan meminta jumlah dan satuan dipisah. `toBlRows([{tgl:"1", no:"1", kode:"1 2 1 1 0 0 5 0 0 1", nama:"PREMI", jumlah:"1", satuan:"bulan", harga:"125,000", nilai:"125,000", cara:"1", pasar:"3"}])` memberi `kode: "1211005001"`, `satuan: "BULAN"`, `harga: 125000`, `nilai: 125000`; sel `""` menjadi `null` (teks `""`); `"?"` menjadi `"?"`; baris semua kosong dibuang; kunci `keterangan` pada masukan tidak muncul di hasil. `readBl` dengan `fetchImpl` tiruan (balasan Gemini sah dua baris) mengembalikan dua `BlRow`; jawaban tanpa baris melempar `ScanError` `bad-response`; permintaan yang dikirim tidak memuat API key di URL.
- [ ] **Step 2: Jalankan, pastikan GAGAL.**
- [ ] **Step 3: Implementasi `bl-reader.js`.** Prompt (bahasa Indonesia): potongan tabel "V. Pengeluaran Konsumsi Bukan Makanan" dokumen BL; salin tiap baris terisi dari atas ke bawah; kolom [1] tanggal, [2] nomor urut, [3] kode 10 digit dari kotak-kotak (angka saja), [4] jenis barang/jasa, [5] jumlah dan satuan (pisahkan angka ke `jumlah` dan teks ke `satuan`), [6] harga per satuan, [7] nilai, [8] cara perolehan, [9] jenis pasar; abaikan kolom Keterangan; sel kosong diisi string kosong; sel berisi tetapi tidak terbaca diisi `?`; jangan menebak.
- [ ] **Step 4: Jalankan `node --test tests/*.test.js`, pastikan LULUS.**
- [ ] **Step 5: Commit** (oleh Reviewer): `T-045: pembaca Gemini lembar BL`.

---

### Task 6 (T-046): Layar Lembar BL: syarat ART, scan, draf, konfirmasi

**Files:**
- Create: `pages/lembar/bl-screen.js`
- Modify: `pages/lembar/dokumen-s.js`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`, `tests/browser/lembar_scenario.mjs`

**Interfaces:**
- Consumes: `mountCropper` (`pages/scan/crop.js`); `readBl` (`bl-reader.js`); `evaluateBl`, `RULE_IDS` (`bl-rules.js`); `applyDismissed`, `summarize` (`rules.js`); `setBlLembar`, `removeBlLembar`, `setBlCell`, `listBlLembar`, `blKey` (`rt-store.js`); `parseInteger`, `parseJumlah`, `parseKode`, `normalizeSatuan`, `createBlRow` (`bl-model.js`); `dbClient.lookupKodes`, `dbClient.listKelompokS` (T-042).
- Produces: `mountBlScreen(container, { getRt: () => Rt, saveRt: (rt: Rt) => Promise<void>, startArtScan: () => void, dbClient, readBl = readBlDefault, keyStore, onChange: () => void }): { refresh(): void, destroy(): void }`. `dokumen-s.js` memasangnya di bawah tabel ART bila ada RT terbuka dan memanggil `refresh()` saat RT berubah. Hook `data-role`: `bl-gate` (banner "Data ART belum ada" bila `rt.art.length === 0`), `bl-gate-art` (tombol menuju scan ART), `bl-scan-camera`, `bl-scan-file` (nonaktif dengan `aria-disabled="true"` selama gate aktif), `bl-bulan` (1 atau 2), `bl-lembar` (nomor halaman), `bl-list` dan `bl-list-item` (atribut `data-bulan`, `data-lembar`), `bl-open`, `bl-delete`, `bl-draft` (banner "Hasil scan belum disimpan"), `bl-cell-<kolom>` (kolom `tgl`, `no`, `kode`, `jumlah`, `satuan`, `harga`, `nilai`, `cara`, `pasar`; `nama` hanya teks), `bl-nilai-hitung`, `bl-row-remove` (hanya pada draf), `bl-summary` ("N error, M peringatan"), `bl-finding` (`data-level`), `bl-finding-dismiss`, `bl-db-notice` (kode belum bisa diperiksa), `bl-save`, `bl-confirm` (`<dialog>`), `bl-confirm-summary`, `bl-confirm-back`, `bl-confirm-ok`, `bl-scan-error`, `bl-scan-retry`, `bl-discard-dialog`, `bl-discard-ok`, `bl-discard-back`. `sw.js`: `./pages/lembar/bl-model.js`, `bl-rules.js`, `bl-reader.js`, `bl-screen.js` masuk `LOCAL_ASSETS`, `SHELL_VERSION` naik satu.

- [ ] **Step 1: Cek merah di `lembar_scenario.mjs`** (Gemini ditiru seperti `scan_scenario.mjs`, DB nyata): `X1` RT tanpa ART: `bl-gate` tampil, `bl-scan-camera` dan `bl-scan-file` `aria-disabled="true"`, `bl-gate-art` memicu `startArtScan`; RT dengan ART: gate hilang; `X2` bulan dan nomor halaman wajib: kirim tanpa nomor halaman menampilkan pesan dan tidak memanggil Gemini; `X3` jawaban tiruan lima baris (dari BL nyata, kode dari DB) menjadi draf: tabel memuat lima baris, `bl-draft` tampil, penyimpanan RT tidak berubah (muat ulang: `bl` kosong); `X4` baris dengan kode `0111001001` memunculkan `bl-finding` `data-level="error"` bertuliskan "Error" dan "tidak ada di Dokumen S" atau teks `BL-KODE-01`; `X5` sel `jumlah` diubah dan `bl-nilai-hitung` mengikuti (`jumlah x harga`); sel `bl-cell-pasar` kosong menampilkan placeholder "1" dan tidak menimbulkan temuan; `X6` `bl-save` membuka `bl-confirm` yang `bl-confirm-summary`-nya memuat jumlah baris, sel belum terbaca, error, warning, dan "Bulan 1, halaman 2"; Escape dan "Kembali periksa" tidak menyimpan; "Sudah sesuai, simpan" menyimpan, draf hilang, `bl-list-item` `data-bulan="1" data-lembar="2"` muncul dan bertahan setelah muat ulang; error dan sel `?` tidak memblokir simpan; `X7` scan ulang bulan 1 halaman 2 dengan lima baris lain menggantikan hanya lembar itu: lembar bulan 1 halaman 3 dan bulan 2 halaman 2 utuh, dan warning yang sudah ditandai "sudah dicek" pada lembar itu kembali muncul; `X8` `bl-open` membuka lembar tersimpan, sel boleh diedit (`setBlCell`) dan tersimpan, `bl-row-remove` tidak ada pada lembar tersimpan; `bl-delete` meminta konfirmasi lalu menghapus lembar itu saja; `X9` pindah RT, bulan, atau halaman saat draf ada menampilkan `bl-discard-dialog`; `X10` pencarian kode gagal (`dbClient.lookupKodes` ditolak lewat opsi mount): `bl-db-notice` tampil, tidak ada error `BL-KODE-KOMODITAS`, tabel tetap bisa diedit dan disimpan; `X11` jawaban galat `429` menampilkan `bl-scan-error` dan `bl-scan-retry`, lembar tersimpan utuh; `X12` permintaan ke Gemini hanya memuat gambar dan prompt, tanpa teks halaman dan tanpa key di URL; `X13` kontras teks temuan >= 4,5:1 di `corporate` dan `sunset`, target sentuh `bl-scan-camera`, `bl-save`, `bl-finding-dismiss`, `bl-open`, `bl-delete`, dan semua `bl-cell-*` >= 44 px, tanpa scroll horizontal di 390 px; `X14` simpan gagal (IndexedDB dan localStorage dipaksa gagal) menampilkan banner `gagal` dari T-038 dan draf tetap ada. `pwa_scenario` memeriksa empat aset baru di precache.
- [ ] **Step 2: Jalankan skenario, pastikan merah tepat pada cek baru** (`node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs`).
- [ ] **Step 3: Implementasi `bl-screen.js`** sesuai Interfaces dan spec bagian "Alur". Setiap suntingan sel draf: `parse*` sesuai kolom, perbarui draf di memori, hitung ulang `evaluateBl` dengan `lookup` terbaru (pencarian kode dilakukan sekali per kumpulan kode baru, hasilnya di-cache selama layar hidup). Lembar tersimpan: suntingan sel lewat `setBlCell` lalu `saveRt`. Kegagalan `lookupKodes` atau `listKelompokS` mengisi `ctx` dengan `null` dan menampilkan `bl-db-notice`. Crop memakai `mountCropper` dan teks privasi yang menyebut kepala lembar. Pola galat dan "Kirim ulang" seperti `scan.js`. Ukuran berkas: bila `bl-screen.js` melewati sekitar 400 baris, pisahkan tabel sel ke `bl-table.js` dan sebutkan di handoff.
- [ ] **Step 4: Sambungkan** `dokumen-s.js`, `sw.js`, `tests/test_pwa_assets.test.js`, daftar aset `pwa_scenario.mjs`.
- [ ] **Step 5: Jalankan** `node --test tests/*.test.js` dan skenario `lembar`, `pwa`, `search`, `scan`; Expected: semuanya lulus, exit 0.
- [ ] **Step 6: Commit** (oleh Reviewer): `T-046: layar Lembar BL (scan, draf, konfirmasi)`.

---

### Task 7 (T-047): Layar Blok VI: collapse per kelompok, kolom halaman S, Blok IV.1 collapse

**Files:**
- Create: `pages/lembar/blok-vi-screen.js`
- Modify: `pages/lembar/dokumen-s.js`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`, `tests/browser/lembar_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Consumes: `buildBlokVI`, `formatEntryCodes` (`blok-vi.js`); `formatPageBadge`, `formatKodeKual` (`pages/search/format.js`); `dbClient.lookupKodes`, `dbClient.listKelompokS` (T-042).
- Produces: `mountBlokVI(container, { getRt: () => Rt, dbClient }): { refresh(): Promise<void>, destroy(): void }`. `dokumen-s.js` membungkus Blok IV.1 dari T-038 dalam collapse "Blok IV.1 Keterangan Anggota Keluarga Ekonomi" dan memasang `mountBlokVI` di bawahnya; `refresh()` dipanggil setiap RT atau lembar berubah. Hook: `s4-collapse` (Blok IV.1), `vi-group` (atribut `data-kode-k`), `vi-group-title` ("Blok VI. Pengeluaran Konsumsi <nama>"), `vi-group-count` (jumlah kualitas), `vi-group-uncertain` ("N belum pasti", hanya bila > 0), `vi-row` (atribut `data-kode`), `vi-col-no`, `vi-col-kode` (`0212004 001`), `vi-col-jenis`, `vi-col-kualitas`, `vi-col-cara`, `vi-col-pasar`, `vi-col-jumlah`, `vi-col-nilai`, `vi-col-hal` (kolom (9)), `vi-uncertain-row` ("+N belum pasti"), `vi-excluded` ("N baris tidak masuk rekap"), `vi-empty` ("Belum ada data BL"), `vi-db-notice`. `sw.js`: `./pages/lembar/blok-vi.js` dan `./pages/lembar/blok-vi-screen.js` masuk `LOCAL_ASSETS`, `SHELL_VERSION` naik satu.

- [ ] **Step 1: Cek merah di `lembar_scenario.mjs`:** `Y1` RT dengan dua lembar BL tersimpan (bulan 1 dan 2, data dari BL nyata) menampilkan tepat 10 `vi-group` ber-`data-kode-k` `02`-`09`, `11`, `12` (tanpa `10` dan `01`), semuanya tertutup, judul "Blok VI. Pengeluaran Konsumsi" diikuti nama dari database; `Y2` collapse kelompok `07` dibuka: `vi-row` `data-kode="0742001008"` dengan `vi-col-kode` `0742001 008`, `vi-col-jumlah` "2 BULAN", `vi-col-nilai` 30.000 (kolom nilai diformat ribuan), `vi-col-cara` "1", `vi-col-pasar` "3", `vi-col-hal` berisi teks `formatPageBadge(row, "s")` untuk komoditasnya; `Y3` kualitas yang sama dengan cara 1 dan 6 menampilkan `vi-col-cara` "1, 6" dan pasar 3 dan 5 "3, 5"; `Y4` satuan berbeda menampilkan "2 KG + 3 BUNGKUS" pada `vi-col-jumlah`; `Y5` baris `?` pada jumlah menampilkan `vi-uncertain-row` "+1 belum pasti" dan `vi-group-uncertain` pada judul kelompok; `Y6` baris dengan kode `01...` atau `10...` tidak masuk tabel dan menaikkan `vi-excluded`; `Y7` mengganti lembar (scan ulang) memperbarui rekap tanpa muat ulang halaman; `Y8` RT tanpa lembar BL menampilkan `vi-empty` dan semua kelompok kosong, tanpa error; `Y9` `dbClient` menolak: `vi-db-notice` tampil dan layar tidak melempar; `Y10` Blok IV.1 berada dalam `s4-collapse` yang bisa dibuka dan ditutup, tabel ART dari T-038 utuh di dalamnya; `Y11` kolom `vi-col-hal` bertuliskan "-" untuk komoditas tanpa halaman S; `Y12` kontras teks, target sentuh judul collapse >= 44 px, tanpa scroll horizontal di 390 px (tabel Blok VI bergulir di dalam wadahnya sendiri), pada `corporate` dan `sunset`. `pwa_scenario` memeriksa dua aset baru.
- [ ] **Step 2: Jalankan skenario, pastikan merah tepat pada cek baru.**
- [ ] **Step 3: Implementasi `blok-vi-screen.js`:** `refresh()` mengumpulkan semua `kode` dari `rt.bl`, memanggil `lookupKodes` dan `listKelompokS`, lalu `buildBlokVI`; DOM dibangun dengan `createElement`/`textContent`; collapse memakai `<details>` atau komponen collapse DaisyUI; nilai Rp diformat `id-ID`. Kegagalan database: `vi-db-notice` dan tidak ada tabel. Perbarui `DESIGN.md` (Layout: collapse per kelompok, kolom (9)) dan `PRODUCT.md` (Capabilities).
- [ ] **Step 4: Sambungkan** `dokumen-s.js`, `sw.js`, tes aset, daftar aset `pwa_scenario.mjs`.
- [ ] **Step 5: Jalankan** `node --test tests/*.test.js` dan skenario `lembar`, `pwa`, `search`, `scan`; Expected: semuanya lulus, exit 0.
- [ ] **Step 6: Commit** (oleh Reviewer): `T-047: layar Blok VI (rekap per kelompok, halaman S)`.

---

## Self-Review

- **Spec coverage:** alur 1-6 dan gate ART (T-046), data `bl` dan ekspor v2 (T-041), 16 aturan (T-043), rekap dan kolom (1)-(9) (T-044, T-047), pencarian kode dan daftar kelompok (T-042), pembaca BL tanpa kolom Keterangan (T-045), Blok IV.1 menjadi collapse (T-047). Terbuka 1-3 di spec tidak punya task: ketiganya menunggu keputusan user dan hanya mengubah satu konstanta atau satu aturan.
- **Type consistency:** `LookupEntry` (T-042) dipakai persis di T-043, T-044, T-046, T-047; `Finding` dan `key` `BL<bulan>-<lembar>/<id>#<baris>` sama di T-041 (penghapusan `dicek` berawalan `BL<bulan>-<lembar>/`) dan T-043; `blKey` T-041 menghasilkan `"<bulan>-<lembar>"`, tidak dipakai sebagai awalan `dicek` (yang memakai `BL` di depan).
- **Proportion:** plan lebih panjang dari spec karena daftar cek skenario dan tes tabel; tidak ada badan fungsi, hanya tanda tangan, nama tes, dan nilai tepat.
