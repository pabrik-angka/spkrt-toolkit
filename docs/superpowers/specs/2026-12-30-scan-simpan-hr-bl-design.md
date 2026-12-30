# Spec: Simpan Hasil Scan Dokumen ke Dokumen HR dan Dokumen BL

Status: rancangan disetujui user (Pendekatan 1, Cara 1 + guard sumber HR/BL). Mengintegrasikan fitur Scan Dokumen (`src/features/scan/`) dengan penyimpanan bertingkat `LembarProvider` (`src/features/lembar/`).

## 1. Tujuan dan Latar Belakang

Petugas lapangan memotret tabel komoditas lewat **Cari Kode -> Scan Dokumen** (`ScanDialog`) untuk mendapatkan kode 10 digit serta halaman kuesioner LK dan S. Saat ini hasil scan hanya tersimpan sebagai draf sementara di `ScanDialog` (`spkrt-scan-draft`).

Fitur ini menambahkan tahap **Simpan hasil scan** di akhir alur Scan Dokumen melalui panel `Sheet` bawah (`SaveScanSheet`), sehingga petugas dapat langsung menyimpan baris yang sudah diperiksa ke **Dokumen HR** (VPKRT27-HR, hari 1–7) atau **Dokumen BL** (VPKRT27-BL Blok V, bulan 1–2) pada periode triwulan aktif dan nomor RUTA `01`–`10`, termasuk mendukung lebih dari satu lembar dokumen per hari/bulan.

## 2. Tujuan, Batasan Lingkup, dan Anti-Tujuan

### Tujuan
- Mempertahankan alur utama: foto/crop -> baca Gemini -> periksa/koreksi/pilih kode 10 digit -> buka **Sheet Simpan**.
- Mendukung pembacaan kolom **HR** maupun **BL** dalam satu alur scan (skema gabungan + deteksi otomatis `sumber`), sambil menjaga `KOMODITAS_SPEC` dan tes lama tetap utuh.
- Menyediakan **guard** pada pemilihan sumber **Dokumen HR** vs **Dokumen BL** (pencegahan salah sumber berdasarkan kelompok kode dan hasil deteksi serta validasi isian sebelum simpan).
- Membaca periode aktif (`triwulan` 1–4, tahun `2027`) dari `LembarProvider`, memilih nomor RUTA `01`–`10` (otomatis membuat RUTA jika belum ada), dan memilih **Hari 1–7** (HR) atau **Bulan 1–2** (BL).
- Mendukung dokumen lebih dari 1 lembar lewat opsi **Tambah sebagai lembar lanjutan** vs **Timpa data sebelumnya**, serta aksi **Simpan & Scan Lagi** yang menjaga konteks target terakhir.
- Menyimpan ke `RtDoc.lk` dan `RtDoc.bl` lewat penyimpanan bertingkat `LembarProvider` (`IndexedDB` + cadangan `localStorage` + deteksi bentrok), serta menaikkan format cadangan ke `versi: 2` (tetap menerima impor `versi: 1`).
- Menggunakan komponen `shadcn/ui` yang sudah terpasang (`Sheet`, `NativeSelect`, `Button`, `Alert`, `Badge`) sesuai prinsip SRP, DRY, KISS.

### Bukan Tujuan (Non-Goals)
- Tidak membangun layar penuh rekap Dokumen LK (`T-084`) atau rekap Blok VI (`T-047`); fitur ini membangun fondasi penyimpanan `lk` dan `bl` serta alur simpan dari `ScanDialog`.
- Tidak menambah paket npm, font eksternal, atau komponen UI registry baru.
- Tidak membaca atau menyimpan kolom `[10] Keterangan` pada Dokumen BL, maupun nama dan alamat responden.

### Anti-Tujuan
- Fitur `scan` dilarang mengimpor langsung fitur `lembar` (`tests/test_architecture.test.ts` mensyaratkan penyambungan antarfitur lewat `src/app/`).
- Data hari/bulan yang sudah tersimpan tidak boleh tertimpa diam-diam oleh lembar lanjutan.
- Perubahan pada `gemini.ts` dan `rows.ts` tidak boleh merusak snapshot `KOMODITAS_SPEC` dan tes unit/E2E yang sudah ada.

## 3. Kendala Teknis & Aturan UI/UX

- **Arsitektur (`D-060`):** `app` -> `features` -> `components`/`services` -> `lib`; lapisan `domain/`, `data/`, `services/`, `lib/` bebas React dan berimpor relatif `.ts`; tanpa `any`, `@ts-ignore`, `innerHTML`, atau `space-x-*`/`space-y-*`.
- **UI/UX (`.rules/ui.md`, `.memory/DESIGN.md`):** target sentuh minimal `44 px` (`min-h-11`), kontras teks minimal `4,5:1` pada mode terang dan gelap, status tidak pernah hanya lewat warna (selalu ada teks), label eksplisit pada semua kontrol, dan `overscroll-behavior: contain` di area scroll Sheet.
- **Privasi:** hanya gambar hasil crop tabel tanpa kepala identitas responden yang dikirim ke Gemini; kolom `Keterangan` BL diabaikan pada prompt dan normalisasi.
- **Aturan domain (`D-056`, `D-086`):**
  - **Dokumen HR / LK** hanya menampung kelompok `011`, `012`, `013`, `014`, `015`, dan `101`; `cara` bernilai `1` atau `2`.
  - **Dokumen BL** hanya menampung kelompok S (`02`–`09`, `11`, `12`); kode kelompok `01` dan `10` dilarang di BL; `cara` bernilai `1`–`6`.

## 4. Pendekatan yang Dipilih

- **Pendekatan 1 (Dipilih) — Fondasi `RtDoc` bersama (`lk` + `bl`) & `SaveScanSheet` terpisah:**
  - `src/services/gemini/gemini.ts` menambah `SCAN_DOC_SPEC` di samping `KOMODITAS_SPEC`.
  - `src/features/lembar/` menambah `hr-model.ts` (`LkData`), `bl-model.ts` (`BlData`), memperluas `RtDoc` (`versi: 2`), dan menyediakan `saveScanToRt` di `LembarProvider`.
  - `src/features/scan/` memperluas `ScanRow` (menjaga kompatibilitas `loadDraft`), menambah modul murni `save-guard.ts`, dan mengekstrak `SaveScanSheet.tsx` sebagai komponen khusus tahap simpan (**SRP**).
  - `src/app/App.tsx` menyambungkan `ScanDialog` dengan `LembarProvider` lewat komponen jembatan lazy dan props opsional `saveContext` sehingga `ScanDialog` tetap bisa dirender mandiri di harness tes dan `LembarProvider` tidak diaktifkan sebelum Scan dibuka.
- **Pendekatan 2 (Ditolak) — Penyimpanan sementara terpisah di luar `RtDoc`:**
  - Melanggar DRY karena menggandakan penyimpanan lokal dan membuat hasil scan terlepas dari ekspor/impor Dashboard serta deteksi bentrok RT.

## 5. Rincian Desain

### 5.1 Pembacaan Gemini & Model Baris Scan (`gemini.ts`, `rows.ts`, `match.ts`)

1. **`SCAN_DOC_SPEC`** (ekspor baru di `src/services/gemini/gemini.ts`; `FIELDS` dan `KOMODITAS_SPEC` tidak diubah):
   - `fields`: `["sumber", "tgl", "no", "kode", "jenis", "kualitas", "jumlah", "harga", "nilai", "cara", "pasar"]`.
   - Prompt menginstruksikan Gemini mengenali dua jenis tabel tulisan tangan:
     - **HR**: kolom `no`, `jenis`, `kualitas`, `jumlah`, `nilai`, `cara` (1–2), `pasar` (1–5); `sumber = "hr"`, `tgl/harga/kode = ""`.
     - **BL (Blok V)**: kolom `[1] tgl`, `[2] no`, `[3] kode` (10 digit jika ada), `[4] jenis` (Jenis Barang/Jasa), `[5] jumlah` (Jumlah dan Satuan), `[6] harga` (Harga per Satuan), `[7] nilai`, `[8] cara` (1–6), `[9] pasar` (1–5); **abaikan kolom `[10] Keterangan`**; `sumber = "bl"`, `kualitas = ""`.
     - Bila jenis formulir tidak jelas, isi `sumber` dengan `""`. Sel kosong diisi `""`. Jangan menebak atau menyalin identitas responden.
2. **`ScanRow` & `rows.ts`:**
   - `SCAN_TEXT_FIELDS`: `["no", "jenis", "kualitas", "jumlah", "nilai", "cara", "pasar", "tgl", "harga", "kodeTerbaca"]`.
   - `ScanRow` menambah field teks opsional (`tgl`, `harga`, `kodeTerbaca`: string, bawaan `""`), `masterNama` & `masterKual` (string, bawaan `""`; diisi oleh `chooseCode` dari `choice.nama` dan `choice.namaKual` agar `HrEntry` selalu menyimpan nama master sesuai spec LK tanpa perlu query ulang saat simpan — *keputusan builder*), serta `detectedSource: "hr" | "bl" | null` (bawaan `null`).
   - `createRow` dan `normalizeRow` menginisialisasi field baru tersebut secara konsisten sehingga draf lama maupun tes `test_scan_rows.test.ts` tetap lulus. Mengubah `jenis` atau `kualitas` lewat `editField` tetap mengosongkan `kode`, `lk`, `s`, `masterNama`, `masterKual`, dan `candidates`.
   - `ScanDialog` memanggil `readTable({ ..., spec: SCAN_DOC_SPEC })`. `detectedSource` kumpulan baris dihitung murni (`detectBatchSource`): bila seluruh baris non-kosong sepakat `"hr"` atau `"bl"`, gunakan nilai itu; jika ada `tgl` atau `harga` atau `kodeTerbaca` terisi tanpa label eksplisit, tebak `"bl"` hanya bila tidak bertentangan dengan `"hr"`; jika campur/kosong, `null`.
3. **Verifikasi `kodeTerbaca` pada `match.ts` & `ScanDialog` (*keputusan builder*):**
   - Jika baris hasil scan memiliki `kodeTerbaca` tepat 10 digit dan DB siap, `matchRows` memverifikasi kode tersebut terhadap DB (`verifyScannedCode(db, kodeTerbaca, jenis)`):
     - Bila 10 digit ditemukan di DB **dan** nama komoditas/kualitas cocok dengan kata pada `jenis` (atau `jenis` kosong), kode tersebut diisi otomatis (`chooseCode` dengan `kode`, `lk`, `s`, `nama`, `namaKual`), sambil tetap menyertakan kandidat hasil `findCandidates` agar petugas bisa mengubahnya lewat `CodeSheet`. (Bypass `pickAuto` yang mewajibkan `kualitas` non-kosong karena BL tidak punya kolom kualitas terpisah.)
     - Bila 10 digit ditemukan di DB tetapi `jenis` tidak cocok (risiko salah baca 1 digit OCR), kandidat tersebut tetap ditaruh di urutan teratas `candidates` tanpa pengisian otomatis.
     - Bila tidak ditemukan di DB, pencocokan nama `findCandidates` + `pickAuto` berjalan seperti biasa.
4. **`ResultTable` & Tata Letak Sticky `ScanDialog`:**
   - **Header tabel sticky (`ResultTable.tsx`):** header tabel dibuat `sticky top-0 z-10 bg-background border-b border-border` agar tetap terlihat saat daftar komoditas panjang digulir:
     - Layar `< 768 px` (ponsel): menampilkan 1 baris ringkas sesuai grid 3 kolom (`Detail` / `Komoditas` / `Kode`) dan tidak lagi membungkus header 7 kolom desktop ke multi-baris.
     - Layar `>= 768 px` (`md:`): menampilkan header 7 kolom (`""`, `No`, `Jenis`, `Kualitas`, `Kode`, `Hal LK`, `Hal S`).
   - **Panel detail `(+)`:** menambah input `Tanggal`, `Harga per satuan (Rp)`, dan `Kode terbaca` (memanggil `editField` untuk `"tgl"`, `"harga"`, `"kodeTerbaca"` tanpa membatalkan kode terpilih).
   - **Ringkasan baris:** jika `tgl` atau `harga` terisi, tampilkan badge/meta teks singkat agar petugas langsung melihat hasil baca BL tanpa harus membuka semua detail.
   - **Bilah aksi sticky (`ScanDialog.tsx`):** tombol `Hapus semua` dan `Simpan ke RUTA` ditempatkan dalam bar `sticky bottom-0 z-10 bg-background border-t border-border` agar selalu mudah dijangkau tanpa menggulir ke dasar tabel panjang. Hormati ruang fokus keyboard (`.rules/ui.md`).

### 5.2 Model Data `lk` dan `bl` pada `RtDoc` (`src/features/lembar/`)

1. **`src/features/lembar/domain/hr-model.ts` (selaras rencana `T-081`):**
   - `Hari = 1 | 2 | 3 | 4 | 5 | 6 | 7`
   - `HrEntry = { kode: string | null; nama: string; namaKual: string; jumlah: number | null; satuan: string; nilai: number | null; cara: 1 | 2 | null; pasar: 1 | 2 | 3 | 4 | 5 | null }`
   - `LkData = { hari: Partial<Record<Hari, HrEntry[]>>; konversi: Record<string, number>; pasar: Record<string, number> }`
   - Fungsi: `splitJumlah(text)` (`2,5 Kg.` -> `{ jumlah: 2.5, satuan: "kg" }`, `1/2 kg` -> `0.5`, `1.500 gr` -> `1500` `"g"`, tak terbaca -> `jumlah: null`), `parseRupiah(text)` (`Rp 15.000,-` -> `15000`, `?`/kosong -> `null`), `normalizeSatuan(text)`, `createEmptyLk()`, `normalizeLk(raw)`, dan `toHrEntries(rows)` (mengambil `nama` dari `masterNama || jenis` dan `namaKual` dari `masterKual || kualitas`).
2. **`src/features/lembar/domain/bl-model.ts` (selaras rencana `T-041`):**
   - `BulanBl = 1 | 2`
   - `BlRow = { tgl, no, kode, nama, jumlah, satuan, harga, nilai, cara, pasar }`
   - `BlLembar = { bulan: BulanBl; lembar: number; diubah: string; rows: BlRow[] }`
   - `BlData = Record<string, BlLembar>`
   - Fungsi: `blKey(bulan, lembar)`, `parseInteger`, `parseJumlah`, `parseKode`, `normalizeSatuan`, `normalizeBlRow`, `normalizeBlData`, `nextBlLembarNumber`, `setBlLembar`, `replaceBlBulan`, dan `toBlRows(rows)` (menggabungkan `jenis` + `kualitas` menjadi `nama` maks 120 karakter, memakai `row.kode` terpilih, memisahkan `jumlah`/`satuan`, mengurai `tgl` & `harga`, tanpa `keterangan`, maks 200 baris per lembar).
3. **`RtDoc` & `rt-store.ts`:**
   - `RtDoc` memuat `lk: LkData` dan `bl: BlData`.
   - `createRt` menginisialisasi `lk: createEmptyLk()` dan `bl: {}`.
   - `normalizeRt` menormalkan `lk` dan `bl` (dokumen lama tanpa kedua field ini mendapat nilai kosong tanpa error).
   - `sameContent` di `rt-store.ts` dan `LembarProvider.tsx` membandingkan `[art, dicek, lk, bl]` agar bentrok `lk` dan `bl` terdeteksi. `RtConflict.tsx` ikut menampilkan ringkasan hari HR dan lembar BL bila ada.
   - `EXPORT_VERSION` naik ke `2`; `parseImport` menerima `versi` `1` dan `2`.
4. **`LembarProvider.tsx`:**
   - Menyediakan `saveScanToRt(payload: SaveScanPayload)`:
     - Jika RUTA `nomorRt` (`01`–`10`) belum ada pada `triwulan` aktif, buat `RtDoc` baru sebelum menyimpan.
     - Bila RUTA sedang `isBlocked(id)`, kembalikan `{ ok: false, reason }` tanpa mengubah data.
     - Untuk **HR**: `"append"` menambahkan `entries` ke `lk.hari[hari]` yang ada; `"replace"` mengganti `lk.hari[hari] = entries`.
     - Untuk **BL**: `"append"` menyimpan di `bl["<bulan>-<lembarBerikutnya>"]`; `"replace"` menghapus semua lembar pada `bulan` tersebut lalu menyimpan di `bl["<bulan>-1"]`.
     - Menyimpan lewat antrean `store.save` dengan umpan balik toast `"Tersimpan"` dan menjaga mekanisme cadangan `localStorage`.

### 5.3 UI/UX Sheet Simpan (`SaveScanSheet.tsx`) & Guard

1. **Pemicu di `ScanDialog.tsx`:**
   - Tombol **`Simpan ke RUTA`** (`data-role="scan-save-open"`, `variant="default"`, `min-h-11`) berada di bilah aksi sticky bawah bersama tombol `Hapus semua` bila `rows.length > 0` dan `saveContext` tersedia.
2. **Struktur `SaveScanSheet` (`Sheet` `side="bottom"`, `data-role="save-scan-sheet"`):**
   - **Header:** Judul `Simpan Hasil Scan` + ringkasan `{rows.length} baris` + periode aktif `Periode aktif: 2027 · Triwulan {triwulan}` (`data-role="save-periode"`).
   - **1. Sumber Data Scan (`data-role="save-source-hr"`, `data-role="save-source-bl"`):**
     - Dua tombol sejajar (`min-h-11`, `aria-pressed`), pre-selected dari `detectedSource` bila terdeteksi; jika `null`, keduanya belum terpilih sehingga petugas wajib memilih.
     - Badge teks jika terdeteksi otomatis (mis. `Terdeteksi: Dokumen BL`).
   - **2. Guard Validasi (`Alert`, `data-role="save-guard"`):**
     - **Penahan keras (tombol Simpan nonaktif dengan alasan terlihat, *keputusan builder* selaras `D-056` & `D-086`):**
       - Sumber HR/BL belum dipilih (`"Pilih sumber dokumen (HR atau BL) terlebih dahulu."`).
       - Masih ada baris tanpa kode 10 digit (`"{N} baris belum punya kode 10 digit. Periksa tabel sebelum menyimpan."`).
       - Sumber = **Dokumen HR** dan ada baris berkode di luar kelompok HR (`011`–`015`, `101`) (`"{N} baris berkode di luar kelompok Dokumen HR (011–015, 101). Periksa pilihan HR/BL atau koreksi kode."`).
       - Sumber = **Dokumen BL** dan ada baris berkode di luar kelompok BL (`02`–`09`, `11`, `12`, yakni kelompok `01` atau `10`) (`"{N} baris berkode kelompok 01/10 yang tidak masuk Dokumen BL. Periksa pilihan HR/BL atau koreksi kode."`).
       - RUTA tujuan sedang dalam status terkunci atau bentrok versi (`"RUTA {nomor} sedang bentrok versi atau terkunci. Selesaikan di Lembar Bantu."`).
     - **Peringatan lunak (`Alert` warning, tetap boleh disimpan setelah petugas mengecek):**
       - Sumber pilihan berbeda dengan `detectedSource` Gemini (`"Hasil scan terbaca seperti Dokumen {X}. Pastikan pilihan Dokumen {Y} sudah benar."`).
       - Sumber = **Dokumen HR** dan ada baris dengan sel wajib HR tak lengkap/tak bisa diurai (`jenis` kosong, `splitJumlah` gagal/tanpa satuan, `parseRupiah` `null`, atau `cara` di luar `1..2`, *keputusan builder*).
       - Sumber = **Dokumen BL** dan ada baris dengan `tgl` kosong/tak sah, `harga` kosong/tak sah, atau `cara` di luar `1..6`.
   - **3. Nomor RUTA (`<NativeSelect data-role="save-ruta">`):**
     - Daftar opsi `01`–`10` pada triwulan aktif (`RUTA 01 · sudah ada` atau `RUTA 02 · baru`), mengingat pilihan terakhir dalam sesi `ScanDialog`.
   - **4. Sub-target sesuai sumber:**
     - **Dokumen HR:** grid tombol `Hari 1` s.d. `Hari 7` (`data-role="save-hari-1"` .. `save-hari-7`, `min-h-11`, `aria-pressed`), menampilkan jumlah baris yang sudah ada bila terisi.
     - **Dokumen BL:** 2 tombol `Bulan 1` dan `Bulan 2` (`data-role="save-bulan-1"`, `save-bulan-2`, `min-h-11`, `aria-pressed`), menampilkan jumlah lembar yang sudah ada bila terisi.
   - **5. Opsi Multi-Lembar (`data-role="save-mode-append"`, `data-role="save-mode-replace"`):**
     - Tampil hanya jika target `(RUTA, hari)` (HR) atau `(RUTA, bulan)` (BL) yang dipilih **sudah memiliki data**.
     - Default: **Tambah sebagai lembar lanjutan**; opsi kedua: **Timpa data sebelumnya**.
   - **6. Footer Aksi (`min-h-11`, `gap-2`):**
     - **`Simpan & Scan Lagi`** (`data-role="save-and-rescan"`, `variant="outline"`): menyimpan ke `RtDoc`, menghapus `rows` & draf `spkrt-scan-draft`, menutup `SaveScanSheet`, dan membiarkan `ScanDialog` terbuka dengan target `(sumber, RUTA, hari/bulan)` terakhir tetap aktif.
     - **`Simpan & Selesai`** (`data-role="save-and-close"`, `variant="default"`): menyimpan ke `RtDoc`, menghapus `rows` & draf `spkrt-scan-draft`, lalu menutup `SaveScanSheet` dan `ScanDialog`.

## 6. Yang Diserahkan ke Implementer (Builder)

- Tata letak responsif internal grid tombol `Hari 1–7` di layar 390 px (mis. 4 kolom x 2 baris dengan `gap-2`) selama semua tombol memiliki `min-h-11`, tanpa gulir horizontal, dan hanya daftar form di dalam `Sheet` yang menggulir jika layar pendek.
- Penulisan pesan rincian guard agar informatif bagi petugas lapangan di mode terang maupun gelap.
