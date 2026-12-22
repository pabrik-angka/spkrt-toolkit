# Hasil Cari: Kandidat Kualitas dan Komoditas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hasil pencarian di layar Cari Kode menampilkan kandidat berupa baris KUALITAS (kode 10 digit, langsung siap dipakai) dan baris KOMODITAS (tetap bisa dibuka ke variasi kualitas), diurutkan dari yang paling mendekati kata kunci, dengan kualitas di atas komoditas. Kata kunci boleh berupa nama komoditas, nama kualitas, atau gabungan keduanya (`tempe murni`).

**Architecture:** Dua task berurutan. T-033 menambah lapisan data tanpa mengubah tampilan: pembangun kueri kandidat kualitas, metode `dbClient.searchCandidates`, dan modul murni `pages/search/rank.js` (pengurutan dan perakitan item hasil). T-034 menyambungkan controller dan tampilan ke lapisan itu, menambah label tipe dan tombol "Pilih" langsung pada mode pilih manual, lalu memperbarui skenario dan dokumen. `dbClient.search` dan `findCandidates` milik Scan Dokumen TIDAK diubah.

**Tech Stack:** HTML + JS + DaisyUI 5 + Tailwind 4 (CDN), SQLite WASM (`js/db-worker.js`), `node --test`, skenario Playwright via `node tools/webcheck.mjs run`.

**Spec:** Review user atas hasil pencarian (sesi Planner 2026-12-18) dan `D-051`; `.memory/DESIGN.md` (Colors, Layout); `.memory/PRODUCT.md` (Capabilities, Accessibility).

## Global Constraints

- Daftar polos tanpa kartu; kata cocok ditebalkan lewat `highlightMatch` (D-020 butir 4); DOM tanpa `innerHTML`.
- Warna hanya token tema (The Token Rule): label "Kualitas" memakai `badge-success` (`--color-success`), label "Komoditas" memakai `badge-warning` (`--color-warning`); teks label selalu ada (The Label Rule). Kontras teks label >= 4,5:1 di `corporate` dan `sunset`.
- Target sentuh >= 44 px untuk baris dan tombol "Pilih"; tanpa scroll horizontal di 390 px.
- Kode kualitas pada baris kualitas adalah kode 10 digit = `kode_kom` (7 digit) + `formatKodeKual(kode_kual)` (3 digit), dibentuk lewat `buildKode` (`pages/scan/match.js`).
- DB, pipeline, `tools/`, `findCandidates`, `dbClient.search`, dan daftar komoditas KELAS di mode jelajah tidak berubah.
- `sw.js`: `SHELL_VERSION` naik satu dari nilai yang berlaku saat T-034 dikerjakan (D-050 butir 3); `./pages/search/rank.js` masuk `LOCAL_ASSETS` (D-036).

## Review Focus

- Kata kunci kode murni (3 digit atau lebih, mis. `0117171`): hanya baris komoditas; tidak ada baris kualitas.
- Token pendek (< 3 karakter, mis. `a`, `ik`, `77`): tetap berfungsi, dipotong oleh batas, dan catatan "Menampilkan N hasil pertama" muncul.
- Dua baris kualitas dengan kode 10 digit sama tetapi nama beda (ada 2 kasus di data): keduanya tampil, tidak dibuang.
- Komoditas yang hanya cocok lewat nama kualitas tidak lagi muncul sebagai baris komoditas; ia muncul sebagai baris kualitas.
- Mode pilih manual (`onPick`): baris kualitas bisa dipilih langsung tanpa membuka modal; modal komoditas dan tombol "Pilih" di dalamnya tetap bekerja.
- Kata kunci dengan `%`, `_`, `\`, atau tanda kutip tidak merusak kueri dan dibaca apa adanya.
- Hasil kosong tetap menampilkan "Tidak ada hasil untuk ...".

---

### Task 1 (T-033): Lapisan data kandidat: kueri, `searchCandidates`, pengurutan

**Files:**
- Modify: `js/db-queries.js`
- Modify: `js/db.js`
- Create: `pages/search/rank.js`
- Modify: `tests/test_db_queries.test.js`
- Create: `tests/test_search_rank.test.js`
- Modify: `tests/browser/search_scenario.mjs` (grup baru `L1`-`L8`, tanpa menyentuh UI)

**Interfaces:**
- Consumes: `normalizeCodeQuery`, `buildKomoditasSearchQuery` (`js/db-queries.js`); `formatCommodityCard`, `formatKodeKual` (`pages/search/format.js`); `buildKode` (`pages/scan/match.js`); hook harness `window.__search.dbClient` di `search_scenario.mjs`.
- Produces (T-034 bergantung pada nama dan bentuk persis ini):
  - `tokenizeKeyword(rawTerm: string): string[]` di `js/db-queries.js`: `trim`, pecah spasi, huruf kecil, buang duplikat, urutan pertama dipertahankan.
  - `buildKualitasCandidateQuery(rawTerm: string, limit?: number): { mode: "candidate", sql: string, params: Array<string | number> }` di `js/db-queries.js` (limit bawaan 1000; kata kunci kosong atau limit bukan bilangan bulat positif melempar `Error` seperti pembangun lain).
  - `dbClient.searchCandidates(rawTerm: string, limit?: number): Promise<{ kualitas: KualitasRow[], komoditas: KomoditasRow[] }>` di `js/db.js` (limit bawaan 1000). `KualitasRow` = kolom `KUALITAS_COLUMNS` (`komoditas_id, kode_kom, nama, hal_lk_min, hal_lk_max, method_lk, hal_s_min, hal_s_max, method_s, kualitas_id, kode_kual, nama_kual`); `KomoditasRow` = kolom `KOMODITAS_COLUMNS` (`id, kode_kom, nama, ...`).
  - `rankKualitas(rows: KualitasRow[], keyword: string): KualitasRow[]`, `rankKomoditas(rows: KomoditasRow[], keyword: string): KomoditasRow[]`, `buildResultItems(found: { kualitas: KualitasRow[], komoditas: KomoditasRow[] }, keyword: string, options?: { resultLimit?: number, fetchLimit?: number }): { items: ResultItem[], truncated: boolean }` di `pages/search/rank.js` (`resultLimit` bawaan 500, `fetchLimit` bawaan 1000).
  - `ResultItem`: kualitas = `{ ...formatCommodityCard({ ...row, id: row.komoditas_id }), type: "kualitas", kualitas_id, kode_kual, nama_kual, kodeLengkap: string | null, kodeTampil: string }`; komoditas = `{ ...formatCommodityCard(row), type: "komoditas", matchedKualitas: Array<{ id: number, kode_kual: string, nama_kual: string }> }`. `kodeLengkap` = `buildKode(kode_kom, kode_kual)` (null bila bukan 10 digit); `kodeTampil` = `kodeLengkap ?? \`${kode_kom} ${formatKodeKual(kode_kual) || "-"}\``.

- [ ] **Step 1: Gerbang.** `git_log` memuat `T-029:` dan `T-032:`; tree bersih (`.memory/` dikecualikan); baca `D-051`, `D-010` (skema), `D-024`, `js/db-queries.js`, `js/db.js` (`search`), `.rules/web-testing.md`.

- [ ] **Step 2: Tulis tes dulu dan buktikan MERAH.** (a) `tests/test_db_queries.test.js`: `tokenizeKeyword("  Tempe  MURNI tempe ")` sama dengan `["tempe", "murni"]`; `buildKualitasCandidateQuery("tempe murni")` memuat `ESCAPE`, `params` memuat `%tempe%` dan `%murni%`, elemen terakhir `params` adalah `1000`, `limit` 25 menjadikan elemen terakhir `25`; token `50%_x\y` muncul sebagai `%50\%\_x\\y%` di `params`; `""` dan limit `0` melempar. (b) `tests/test_search_rank.test.js` dengan data tetap di bawah (semua baris berlevel KOMODITAS; kolom halaman boleh `null`/`"none"`):
  - `rankKualitas`, kata kunci `tempe murni`, masukan diacak `[ {0117171, kual 17, "MURNI MALANG"}, {0117171, kual 28, "TEMPE MURNI"} ]` (nama komoditas `TEMPE`) menghasilkan urutan kode `0117171028` lalu `0117171017`.
  - `rankKualitas`, kata kunci `tempe`, masukan: `0864052`/`STEMPEL`/kual 3/`STEMPEL TANGGAL`; `0321019`/`PASIR`/kual 35/`TEMPEL`; `0117171`/`TEMPE`/kual 28/`TEMPE MURNI`; `0119105`/`KERUPUK (SIAP MAKAN)`/kual 14/`TEMPE`; `0111014`/`KERIPIK (MENTAH)`/kual 5/`TEMPE`. Urutan kode lengkap: `0111014005`, `0119105014`, `0117171028`, `0321019035`, `0864052003`.
  - `rankKomoditas`, kata kunci `tempe`, masukan `0117185 TEMPE KORO / BENGUK`, `0411063 LAMPU TEMPEL`, `0117171 TEMPE`, `0117181 TEMPE GEMBUS`. Urutan kode: `0117171`, `0117181`, `0117185`, `0411063`.
  - Kata kunci `Tempe  MURNI` dan `tempe murni` menghasilkan urutan sama; masukan tidak diubah (bandingkan sebelum dan sesudah); dua panggilan dengan masukan diacak berbeda menghasilkan urutan sama (stabil lewat `kualitas_id`).
  - `buildResultItems`: 3 baris kualitas dan 2 komoditas dengan `resultLimit` 4 menghasilkan 4 item bertipe `kualitas, kualitas, kualitas, komoditas` dan `truncated === true`; dengan `resultLimit` 10 menghasilkan 5 item dan `truncated === false`; `fetchLimit` 3 dengan 3 baris kualitas menghasilkan `truncated === true` walau item <= `resultLimit`; item komoditas membawa `matchedKualitas` berisi kualitas komoditas yang sama dalam urutan hasil peringkat (`{ id: kualitas_id, kode_kual, nama_kual }`) dan `[]` bila tidak ada; item kualitas membawa `kodeLengkap` `0117171028` untuk `kode_kual` `"28"`; `kode_kual` `"x"` menghasilkan `kodeLengkap === null` dan `kodeTampil === "0117171 x"`; item tidak memuat `innerHTML` atau elemen DOM. Jalankan `node --test tests/test_db_queries.test.js tests/test_search_rank.test.js`: harapan MERAH (fungsi belum ada). Tempel ekor output.

- [ ] **Step 3: Implementasi `tokenizeKeyword` dan `buildKualitasCandidateQuery` di `js/db-queries.js`.** Makna kueri (bentuk SQL dipilih Coder): baris `kualitas` JOIN `komoditas` berlevel `KOMODITAS` yang untuk SETIAP token cocok di `k.nama` ATAU `q.nama_kual` (substring tanpa beda huruf, `LIKE '%tok%' ESCAPE '\'`, wildcard di-escape seperti `escapeLike`), DAN setidaknya satu token cocok di `q.nama_kual`; `ORDER BY k.kode_kom, q.id LIMIT ?`; kolom `KUALITAS_COLUMNS`. Makna ini sama dengan substring FTS trigram untuk token >= 3 karakter. Bila pengukuran Step 6 melewati batas, boleh menambah prasaring FTS (`kualitas_fts MATCH`) pada token terpanjang tanpa mengubah makna.

- [ ] **Step 4: Implementasi `searchCandidates` di `js/db.js`.** Lempar `NOT_READY` bila belum siap (seperti `search`). Bila `normalizeCodeQuery(rawTerm)` tidak null dan panjangnya >= 3: `kualitas` = `[]` dan `komoditas` dari `buildKomoditasSearchQuery(rawTerm, limit)`. Selain itu: dua kueri berjalan paralel (`buildKualitasCandidateQuery` dan `buildKomoditasSearchQuery`). `search` tidak diubah.

- [ ] **Step 5: Implementasi `rank.js`.** Kata utuh = pecahan huruf kecil teks pada `/[^a-z0-9]+/`. Urutan `rankKualitas` (menurun kecuali disebut menaik): (1) jumlah token yang menjadi substring `nama_kual`; (2) jumlah token yang sama dengan satu kata utuh di `nama_kual` atau `nama`; (3) jumlah kata `nama_kual`, MENAIK; (4) `kode_kom` + `formatKodeKual(kode_kual)` MENAIK sebagai teks; (5) `kualitas_id` MENAIK. Urutan `rankKomoditas`: (1) jumlah token yang sama dengan satu kata utuh di `nama`; (2) jumlah kata `nama`, MENAIK; (3) `kode_kom` MENAIK. Keduanya mengembalikan larik baru dan tidak mengubah masukan. `buildResultItems`: item kualitas hasil peringkat dahulu, lalu item komoditas hasil peringkat; `matchedKualitas` komoditas diambil dari SELURUH baris kualitas hasil ambil (sebelum dipotong `resultLimit`); `items` dipotong ke `resultLimit`; `truncated` benar bila `items` sebelum dipotong melebihi `resultLimit`, atau jumlah baris kualitas atau komoditas hasil ambil >= `fetchLimit`. Jalankan tes Step 2: HIJAU.

- [ ] **Step 6: Grup `L1`-`L8` di `tests/browser/search_scenario.mjs`** (tanpa UI; memanggil `window.__search.dbClient.searchCandidates` pada DB nyata): `L1` `"tempe murni"` menghasilkan `komoditas` kosong dan `kualitas` yang memuat tepat kode_kom `0117171` dengan `nama_kual` `TEMPE MURNI` dan `MURNI MALANG`; `L2` `"vitamin cdr"` menghasilkan tepat satu baris kualitas `0511003` / `kode_kual` `"5"` / `CDR`; `L3` `"tempe"` menghasilkan baris komoditas `0117171` dan baris kualitas `0117171` dengan `nama_kual` `TEMPE MURNI`; `L4` invarian pada kata kunci `tempe`, `tempe murni`, dan `kelapa muda`: setiap baris kualitas memuat tiap token di `nama` atau `nama_kual` (huruf kecil) dan sedikitnya satu token di `nama_kual`, setiap baris komoditas memuat tiap token di `nama` atau `kode_kom`; `L5` `"0117171"` menghasilkan `kualitas` kosong dan `komoditas` memuat `0117171`; `L6` `"zzzqqq"` menghasilkan keduanya kosong; `L7` `searchCandidates("a", 50)` menghasilkan tiap kelompok <= 50 baris; `L8` pengukuran waktu: median 5 panggilan `searchCandidates` untuk `"ikan"`, `"tempe murni"`, dan `"a"` masing-masing `<= 300` ms (cetak angka). Bila `L8` gagal pada metode pertama, terapkan prasaring FTS (Step 3) lalu ukur ulang; bila tetap gagal, `blocked` dan lapor ke Planner dengan angka. `dbClient.search("beras")` tetap mengembalikan larik dengan `matchedKualitas` (grup C lama tetap hijau).

- [ ] **Step 7: Verifikasi.** `node --test tests/*.test.js` exit 0 (laporkan jumlah sebenarnya); `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`, `scan_scenario.mjs`, dan `pwa_scenario.mjs` satu per satu exit 0; `git diff --cached --check` exit 0; tepat enam path di atas ter-stage, tanpa commit; tidak ada perubahan pada `pages/search/search.js`, `controller.js`, `sw.js`, atau `pages/scan/`.

- [ ] **Step 8: Handoff ke Reviewer** (`.agents/inbox/reviewer.md`, Putaran 0) dengan Bukti lengkap (`git_status` awal, ekor MERAH dan HIJAU, angka `L8`, ringkasan diff). Mutasi sementara untuk Reviewer: hapus syarat "minimal satu token di nama kualitas" pada kueri (`L4` harus merah); balik urutan kriteria (3) `rankKualitas` (tes `tempe` harus merah); `truncated` tanpa `fetchLimit` (tes `fetchLimit` harus merah).

---

### Task 2 (T-034): Controller, tampilan, pilih langsung, skenario, dokumen

**Files:**
- Modify: `pages/search/controller.js`
- Modify: `pages/search/search.js`
- Modify: `sw.js` (`SHELL_VERSION` naik satu; `./pages/search/rank.js` di `LOCAL_ASSETS`)
- Modify: `tests/test_search_controller.test.js`
- Modify: `tests/test_pwa_assets.test.js` (pin versi dan daftar aset)
- Modify: `tests/browser/search_scenario.mjs`
- Modify: `tests/browser/scan_scenario.mjs`
- Modify: `tests/browser/pwa_scenario.mjs` (hanya bila angka atau daftar aset terpengaruh)
- Modify: `.memory/DESIGN.md` (izin eksplisit hanya untuk Colors (label tipe memakai `success`/`warning`), Layout (hasil cari), dan Do's)
- Modify: `.memory/PRODUCT.md` (izin eksplisit hanya untuk Capabilities: baris penggabungan hasil kualitas ke komoditas induk)

**Interfaces:**
- Consumes: `dbClient.searchCandidates`, `buildResultItems` dan tipe `ResultItem` (T-033, nama persis); `controller.openKualitas(card)` yang menerima objek berisi `id, kode_kom, nama, lk, s` (item kualitas dan komoditas keduanya memenuhi); hook `onPick({ kode, nama, namaKual, lk, s })` (T-017).
- Produces: `createSearchController({ syncManager, dbClient, resultLimit = 500, fetchLimit = 1000 })` (menggantikan opsi `searchLimit`); `state.results: ResultItem[]`, `state.resultsTruncated: boolean`. Hook `data-role` baru: `hasil-kualitas` (tombol utama baris kualitas, atribut `data-kode` berisi `kodeLengkap ?? kodeTampil`), `hasil-kode` (teks kode di baris kualitas), `tipe-label` (label "Kualitas" atau "Komoditas"), `pick-hasil` (tombol "Pilih" pada baris kualitas, hanya bila `onPick` ada dan `kodeLengkap` tidak null). Hook lama dipertahankan: `komoditas-row`, `komoditas-code`, `kualitas-note`, `page-line`, `badge`, `kualitas-row`, `pick-kualitas`.

- [ ] **Step 1: Gerbang.** `git_log` memuat `T-033:`; tree bersih; baca `D-051`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`, `.agents/skills/daisyui/SKILL.md` (`badge`, `list`), dan `search_file` untuk `searchLimit`, `komoditas-row`, `.search(` di `tests/` dan `pages/` (kecuali `tmp/`) agar semua pemakai tercatat.

- [ ] **Step 2: Tes controller dulu dan buktikan MERAH** (`tests/test_search_controller.test.js`): fake `dbClient` mendapat `searchCandidates` (fake `search` lama dibuang dari jalur ini). Cek: `searchQuery("tempe murni")` mengisi `results` dengan item bertipe `kualitas` sebelum `komoditas`; `resultLimit: 2` memotong dan `resultsTruncated === true`; panggilan `searchCandidates` menerima `fetchLimit` sebagai argumen kedua; kata kunci kosong mengosongkan hasil; galat dari `searchCandidates` masuk ke `searchError` tanpa reject; pencarian yang lebih baru membatalkan yang lama (token). Tes controller lain tidak berubah. `node --test tests/test_search_controller.test.js` MERAH, tempel ekor.

- [ ] **Step 3: Controller.** `runSearch` memanggil `dbClient.searchCandidates(query, fetchLimit)` lalu `buildResultItems(found, query, { resultLimit, fetchLimit })`; isi `state.results` dan `state.resultsTruncated`. Tidak ada method yang reject. Tes Step 2 HIJAU.

- [ ] **Step 4: Tampilan di `pages/search/search.js`** (hanya cabang `state.query !== ""`; daftar KELAS di mode jelajah TIDAK diberi label dan tidak berubah). Urutan render = urutan `state.results`. Baris kualitas: baris 1 = `hasil-kode` (`kodeTampil`, kelas sama dengan kode komoditas: `kode-text font-mono text-base font-semibold tracking-wide`, disorot) diikuti `tipe-label` `badge badge-sm badge-success` berteks `Kualitas`; baris 2 = `{nama} | {nama_kual}` (kosong menjadi `-`), disorot; lalu dua `page-line` LK dan S seperti sekarang. Baris komoditas: label `tipe-label` `badge badge-sm badge-warning` berteks `Komoditas` sebaris dengan `komoditas-code`; sisanya (nama, catatan "Cocok di kualitas: ... (+N lainnya)", dua `page-line`) tidak berubah; `matchedKualitas` sudah berurutan sehingga contoh pertama adalah kualitas paling dekat. Ketukan baris kualitas membuka modal komoditas induk lewat `controller.openKualitas(item)`; ketukan baris komoditas seperti sekarang. Dengan `onPick`: baris kualitas menjadi `li` berisi tombol utama dan tombol `pick-hasil` ("Pilih", `btn btn-primary h-11 min-h-11 shrink-0 px-4`, di samping, bukan di dalam tombol utama) yang memanggil `onPick({ kode: item.kodeLengkap, nama: item.nama, namaKual: item.nama_kual ?? "", lk: item.lk, s: item.s })`; tanpa `kodeLengkap` tombol tidak dipasang. Ukur kontras teks `tipe-label` di dua tema; bila < 4,5:1, gelapkan pakai pola `color-mix(... black)` seperti `D-040` hanya untuk label baru dan catat angka serta kontras badge "Pasti" yang tidak diubah di Bukti. Catatan terpotong ("Menampilkan N hasil pertama...") tetap lewat `resultsTruncated`.

- [ ] **Step 5: `sw.js` dan pin tes.** Naikkan `SHELL_VERSION` satu dari nilai saat itu; tambahkan `./pages/search/rank.js` ke `LOCAL_ASSETS`; sesuaikan `tests/test_pwa_assets.test.js` (pin versi dan daftar aset) dan `pwa_scenario.mjs` bila daftar aset atau angkanya dipin di sana.

- [ ] **Step 6: Skenario (tulis MERAH dulu untuk grup baru, lalu perbaiki yang lama).** `search_scenario.mjs`: perbarui grup C5-C6 dan D dan seterusnya yang bergantung pada `kualTarget` (pilih target dinamis dari `searchCandidates("beras")`: komoditas yang punya `matchedKualitas`, kueri = `beras`) dan grup yang menghitung `komoditas-row`; tambah grup `M1`-`M10`: `M1` `"tempe murni"`: baris pertama `hasil-kualitas` dengan `data-kode` `0117171028`, `tipe-label` `Kualitas` berkelas `badge-success`, teks baris nama `TEMPE | TEMPE MURNI`, dua `page-line`; `M2` `"tempe"`: semua `hasil-kualitas` mendahului semua `komoditas-row` di DOM; baris komoditas `0117171` punya `tipe-label` `Komoditas` berkelas `badge-warning` dan `kualitas-note` berawalan `Cocok di kualitas:` dengan akhiran `(+N lainnya)` yang N-nya dihitung dari `searchCandidates("tempe")` (jumlah kualitas `0117171` dikurangi 1); `M3` ketukan `hasil-kualitas` membuka modal dengan `komoditas-code` `0117171`; `M4` `"vitamin cdr"`: tepat satu `hasil-kualitas` `0511003005` dan nol `komoditas-row`; `M5` kontras `tipe-label` >= 4,5 di `corporate` dan `sunset`; `M6` lebar 390 px: tanpa scroll horizontal dan tinggi tiap baris dan tombol >= 44 px; `M7` `"a"`: jumlah baris hasil <= 500 dan `truncated-note` ada; `M8` mode jelajah (buka KELAS lewat hierarki): `komoditas-row` ada dan `tipe-label` TIDAK ada; `M9` `"0117171"`: nol `hasil-kualitas` dan satu `komoditas-row` `0117171`; `M10` `"zzzqqq"`: `empty` memuat "Tidak ada hasil". `scan_scenario.mjs`: S5 tetap (periksa bahwa `"kelapa muda"` masih menghasilkan `komoditas-row`; bila tidak, ubah kueri S5 dengan alasan tertulis) dan tambah cek `S5b`: pada picker `Pilih manual`, kueri `"tempe murni"`, ketuk `pick-hasil` pada baris `hasil-kualitas` `0117171028` (tinggi >= 44 px) menutup picker dan mengisi kode baris scan dengan `0117171028`; picker tanpa `scan-button` tetap. Jalankan skenario: grup baru MERAH sebelum Step 3-5 dan HIJAU sesudahnya (rekam angka merah dari commit sebelum perubahan).

- [ ] **Step 7: Dokumen.** `.memory/DESIGN.md` (Colors: satu butir bahwa `success`/`warning` juga dipakai pada label tipe hasil cari "Kualitas"/"Komoditas" disertai teks, dan bahwa warna ini TIDAK berarti status halaman; Layout: urutan kualitas lalu komoditas, label tipe, tombol "Pilih" pada baris kualitas di mode pilih manual; Do's tidak berubah kecuali satu butir ringkas). `.memory/PRODUCT.md` Capabilities: ganti kalimat "Hasil yang cocok di kualitas digabung ke komoditas induknya; tap membuka variasi kualitas dan tombol Salin kode." dengan deskripsi baru (kandidat kualitas dan komoditas, kualitas di atas, tap komoditas membuka variasi kualitas dan Salin kode). Jangan menyentuh bagian lain.

- [ ] **Step 8: Verifikasi.** `node --test tests/*.test.js` exit 0 (laporkan jumlah sebenarnya); tiga skenario `webcheck run` satu per satu exit 0 (`pwa_scenario` minimal 3 run berturut-turut); `git diff --cached --check` exit 0; tepat sembilan path di atas ter-stage (sepuluh bila `pwa_scenario.mjs` ikut berubah), tanpa commit; tanpa `innerHTML`.

- [ ] **Step 9: Handoff ke Reviewer** (`.agents/inbox/reviewer.md`, Putaran 0) dengan Bukti lengkap. Mutasi sementara untuk Reviewer: hapus `tipe-label` pada baris komoditas (`M2` merah); urutan kualitas dan komoditas dibalik (`M2` merah); `pick-hasil` dimasukkan di dalam tombol utama atau dihapus (`S5b` merah); label memakai `badge-ghost` (`M1`/`M2` merah).
