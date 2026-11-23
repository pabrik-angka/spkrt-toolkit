# Hasil Recon Pola Layout & Halaman Kuesioner SPKRT 2027 (VPKRT27-LK dan VPKRT27-S)

**Task**: T-001  
**Dokumen Dianalisis**:
1. `doc/02. Kuesioner/2026.10.21 Kuesioner VPKRT27-LK.pdf` (99 halaman)
2. `doc/02. Kuesioner/2026.10.21 Kuesioner VPKRT27-S.pdf` (84 halaman)
3. `doc/04. Masterkode/Buku 5 Master Komoditas Kualitas SPKRT 2027_revisi Innas_16102026_3571_oke.xlsx` (40.998 baris, 3.213 komoditas unik)

---

## 1. Ringkasan Eksekutif Temuan

1. **Format Kode Komoditas**:
   - Seluruh kode komoditas di Kuesioner LK dan S dicetak dalam format **7 digit angka**:
     $$\text{KK} + \text{S} + \text{C} + \text{KKK}$$
     - `KK` (2 digit): Kode Kelompok (01 s.d. 12)
     - `S` (1 digit): Kode Subkelompok
     - `C` (1 digit): Kode Kelas
     - `KKK` (3 digit): Kode Komoditas
   - Format ini **100% konsisten** dengan master kode di Excel (`doc/04. Masterkode/`).

2. **Pembagian Dokumen Kuesioner**:
   - **Kuesioner VPKRT27-LK (Lembar Kerja Konsumsi Seminggu)**:
     - Berisi komoditas **Kelompok 01** (Makanan, Minuman, Rokok & Tembakau) dan **Kelompok 10** (Makanan/Minuman Jadi dari Restoran/Warung/Jasa).
     - Total komoditas unik di Master: 983 (Kelompok 01) + 93 (Kelompok 10).
   - **Kuesioner VPKRT27-S (Pengeluaran Non-Makanan Dua Bulan & Setahun)**:
     - Berisi komoditas **Kelompok 02 sampai 12** (Pakaian, Perumahan, Transportasi, Kesehatan, Rekreasi, Pendidikan, dsb.).
     - Total komoditas unik di Master: 2.230 komoditas.

---

## 2. Pola Penomoran Halaman Fisik vs PDF

### A. Kuesioner VPKRT27-LK (99 Halaman)
- **Layout Spreading 2 Halaman**:
  - Halaman **Genap** ($2, 4, 6, 8, \dots, 98$): Memuat nomor kode, nama komoditas, kualitas/merek, cara perolehan, jenis pasar (Kolom 1 s.d. 14).
  - Halaman **Ganjil** ($3, 5, 7, 9, \dots, 99$): Memuat isian kuantitas konsumsi harian hari ke-1 s.d. 7 dan nilai rupiah (Kolom 15 s.d. 23).
- **Hasil Deteksi**:
  - Seluruh kode komoditas tercetak pada **halaman genap** (49 halaman genap memuat kode).
  - Nomor halaman PDF berkorespondensi langsung dengan nomor halaman cetak kuesioner. Letak halaman yang dirujuk adalah halaman tempat kode & nama komoditas tersebut tercetak (misal `2` untuk Beras, atau spread `2-3`).

### B. Kuesioner VPKRT27-S (84 Halaman)
- **Layout Halaman Tunggal**:
  - Halaman 1-4: Keterangan pengenalan tempat, rumah tangga, ringkasan.
  - Halaman 5 s.d. 81: Tabel rincian pengeluaran komoditas.
  - Halaman 82-84: Catatan & rekapitulasi pendapatan.
- **Hasil Deteksi**:
  - Di baris paling atas setiap halaman ($5, 6, 7, \dots, 81$) tercetak jelas **angka nomor halaman**.
  - Nomor halaman cetak **identik 1:1** dengan nomor halaman PDF (Halaman 5 PDF = Halaman 5 cetak).
  - Total 77 halaman di kuesioner S memuat kode komoditas.

---

## 3. Analisis Coverage & Strategi Pemetaan untuk T-002

Dari 3.213 komoditas unik di Master Excel:
1. **Pre-Printed Commodities (Exact Match)**:
   - Di LK: **735 komoditas** tercetak persis dengan kode 7-digit.
   - Di S: **1.455 komoditas** tercetak persis dengan kode 7-digit.
   - Total **2.190 komoditas** dapat dipetakan secara **otomatis 100% presisi** ke nomor halaman tunggal via regex teks PDF.

2. **Unprinted Commodities (Hierarchical Fallback)**:
   - Sebanyak ~1.023 komoditas (misal varian langka seperti `Daging Kasuari`, `Daging Tikus`, `Dodol Mentah`, `Komoditas Lainnya`) tidak dicetak satu per satu di kuesioner kertas untuk menghemat tempat cetak, melainkan dicatat pada baris terbuka/komoditas lainnya dalam subblok/kelas terkait.
   - Karena setiap komoditas memiliki hierarki `Kelompok` $\to$ `Subkelompok` $\to$ `Kelas`, komoditas yang tidak pre-printed **dapat dipetakan ke halaman di mana Kelas/Subkelompok tersebut berada**!
   - Contoh: Semua komoditas dalam Kelas `0111` (Sereal & Produk Sereal) berada di rentang halaman LK 2–6. Jika sebuah varian sereal tidak pre-printed, aplikasi tetap dapat memberikan rujukan halaman: *"LK Hal 2-6 (Blok Sereal)"*.

---

## 4. Rekomendasi Teknis untuk Parser T-002

1. **Formula Regex Deteksi Kode**:
   ```python
   re.compile(r'\b(0[1-9]|1[0-2])(\d)(\d)(\d{3})\b')
   ```
2. **Pipeline Ekstraksi di T-002**:
   - Step 1: Scan setiap halaman PDF (LK dan S) menggunakan `pypdf`.
   - Step 2: Ambil semua match 7 digit yang valid di masterkode.
   - Step 3: Catat `hal_lk` (halaman genap) dan `hal_s`.
   - Step 4: Untuk komoditas yang tidak pre-printed, tentukan `hal_lk` / `hal_s` berbasis rentang halaman `Kelas` (`KKSC`) induknya.
   - Step 5: Ekspor hasil ke file `data/mapping_halaman.json` sebagai input untuk konversi database SQLite di T-003.
