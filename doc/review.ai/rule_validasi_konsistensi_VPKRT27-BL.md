# Rule Validasi dan Konsistensi Data VPKRT27-BL
**Diturunkan dari Kuesioner VPKRT27-BL dan Buku 2 (tata cara) · SPKRT 2027**

Dokumen ini melengkapi `rangkuman_VPKRT27-BL.md` (Bagian 7 diperluas dan dirinci di sini). Dokumen sumber tidak memuat daftar validasi; seluruh rule di bawah **diturunkan** dari aturan, definisi, kode, dan contoh di dokumen sumber.

---

## 0. Cara Membaca

**Asal rule (kolom "Asal")**

| Tanda | Arti |
|---|---|
| **T** | **Tersurat**: ditulis eksplisit di dokumen ("harus", "tidak boleh", "wajib", "disalin dari", dll.) |
| **K** | **Konsekuensi** logis langsung dari definisi, kode, atau aturan alur di dokumen |
| **P** | **Kewajaran (plausibility)**: pemeriksaan wajar turunan dari definisi; membutuhkan parameter yang ditetapkan tim (lihat 8) |

**Tingkat (kolom "Tk")**

| Tanda | Arti |
|---|---|
| **E** | Error: isian harus diperbaiki |
| **W** | Warning: boleh lolos bila ada penjelasan (Blok III atau kolom [10]) |
| **C** | Cek manual: dokumen mengatur sebagian saja atau butuh konfirmasi responden |

**Lingkup rule**

| Kode | Lingkup |
|---|---|
| SP | Sampul |
| I, II, III | Blok I, II, III |
| A, L, N | Blok IV.1 (ARTE), IV.2 (ARTL), IV.3 (Bukan ART) |
| V | Blok V (dalam satu baris dan antar baris) |
| B | Antar blok dalam satu BL |
| M | Antar bulan dalam satu triwulan |
| P | BLp ↔ BL |
| X | Lintas instrumen (DSRTU/DSRTP, HR) |

---

## 1. Peta Ketergantungan Antar Rincian

Ringkasan hubungan yang mendasari rule di bagian berikutnya.

| Rincian asal | Menentukan / dibatasi oleh | Dasar |
|---|---|---|
| Sampul: Bulan, Triwulan | Tanggal baris Blok V [1]; Blok I BLp; perlakuan makanan BLp (bulan ke-1/2/3) | Konsep akuisisi; 6.3 |
| Blok I rincian 1–9 | DSRTU (atau DSRTP) | Tata cara Blok I |
| Blok I "Hasil Pemutakhiran" | Sumber salinan Blok I (DSRTU vs DSRTP) | Tata cara Blok I |
| Blok I rincian 8 (Nama KRT) | IV.1 baris 1; BLp halaman I rincian 7 | Tata cara IV.1, BLp |
| Blok I rincian 11 | Jumlah baris Blok V terisi | Tata cara Blok I |
| IV.1 [3] | Baris 1 = KRT; urutan [1] | Tata cara IV.1 |
| IV.1 [5] umur | Keharusan BLp (≥13 tahun) | Tata cara BLp |
| IV.1 [6] | [7] dan [8] | Tata cara IV.1 |
| IV.1 [7] | Batas atas [8] | Definisi ijazah |
| IV.1 [2] (ARTE ≥13) | BLp halaman I rincian 8–9 | Tata cara BLp |
| IV.2 | Nomor urut lanjutan IV.1; upah di Blok V | Tata cara IV.2 |
| IV.3 | Upah pekerja di Blok V | Tata cara IV.3 |
| V [5] × [6] | V [7] | Tata cara kolom (7) |
| V [3] (kode, diisi PML) | Klasifikasi konsumsi/bukan konsumsi; lingkup non-makanan | Cakupan BL; ketentuan 7, 12 |
| V [8] | V [3] (kode 5), [9], [10], [6] | Tata cara kolom (3), (6), (9), (10) |
| V [8] = 2 (kredit) | Baris uang muka/cicilan bulan berikutnya | Contoh Dwi |
| BLp (1)–(6) | BL V (1), (4), (5), (7), (8), (9) | Pemetaan penyalinan |
| BLp isian makanan | Dicoret (bulan 1–2) atau dipindah ke HR (bulan 3) | Tata cara BLp |

---

## 2. Rule per Rincian (domain, format, kelengkapan)

### 2.1 Sampul

| ID | Rule | Asal | Tk |
|---|---|---|---|
| SP-01 | Triwulan ∈ {1, 2, 3, 4} | T | E |
| SP-02 | Bulan ∈ {01–12} | T | E |
| SP-03 | Bulan termasuk triwulan: T1 = 01–03, T2 = 04–06, T3 = 07–09, T4 = 10–12 | K | E |
| SP-04 | Triwulan dan bulan terisi dan **sama** pada BL dan BLp pasangannya | K | E |

### 2.2 Blok I

| ID | Rincian | Rule | Asal | Tk |
|---|---|---|---|---|
| I-01 | 1–6 | Sama persis dengan VPKRT27-DSRTU Blok I rincian 1–6 | T | E |
| I-02 | 7, 8, 9 | Sama dengan DSRTU Blok IV kolom (1), (5), (6) | T | E |
| I-03 | Hasil Pemutakhiran | **Tepat satu** terisi (Sampel Utama atau Sampel Pengganti) | T | E |
| I-04 | Hasil Pemutakhiran → 1–9 | Jika Sampel Pengganti: seluruh Blok I bersumber dari **DSRTP**, bukan DSRTU | T | E |
| I-05 | 2, 4 | Opsi pada *) dicoret tepat satu (Kab/Kota; Desa/Kelurahan) | T | E |
| I-06 | 10 | Terisi dari pertanyaan langsung ke RT sampel (bukan salinan) | T | C |
| I-07 | 11 | Terisi hanya setelah kuesioner diambil dan selesai diperiksa | T | E |
| I-08 | 11 | = jumlah baris Blok V yang terisi (lihat B-08) | K | E |
| I-09 | 6, 7 | Kombinasi NKS dan No. urut RT unik dan sesuai DSRTU/DSRTP | K | E |

### 2.3 Blok II

| ID | Rincian | Rule | Asal | Tk |
|---|---|---|---|---|
| II-01 | 1–5 | Nama, kode, status, tanggal, tanda tangan PPL dan PML semuanya terisi | T | E |
| II-02 | 3 Status | ∈ {1 Organik BPS, 2 Mitra BPS} | T | E |
| II-03 | 4 Tanggal | Tanggal valid; tanggal pemeriksaan PML ≥ tanggal pendataan PPL | K | W |
| II-04 | 2 Kode | Kode petugas dan nama konsisten antar bulan dan antar BL/BLp | K | W |
| II-05 | 5 | Tanda tangan PML dibubuhkan setelah pemeriksaan selesai (setelah I-07/I-08 terpenuhi) | K | C |

### 2.4 Blok III

| ID | Rule | Asal | Tk |
|---|---|---|---|
| III-01 | Kondisi pengecualian yang diatur dokumen dijelaskan di Blok III: KRT absen ≥1 tahun (baris 1 diisi istri/ART lain), perubahan ART antar bulan, hal lain terkait hasil pendataan | K | W |

### 2.5 Blok IV.1 (ARTE)

| ID | Kolom | Rule | Asal | Tk |
|---|---|---|---|---|
| A-01 | [1] | Berurutan 01..n, rata kanan, tanpa lompat/duplikat | T | E |
| A-02 | [2] | Nama terisi pada setiap baris bernomor | K | E |
| A-03 | [3] | ∈ {1–7}; baris 1 **selalu** kode 1 | T | E |
| A-04 | [3] | Kode 1 **tepat satu** baris (hanya baris 1) | K | E |
| A-05 | [3], [1] | Jika ada kode 2 (pasangan), berada pada baris 2 (urutan: KRT lalu pasangan) | K | W |
| A-06 | [3], [1] | Urutan blok: anak belum menikah (tua→muda) → anak menikah + pasangan + anaknya → anak pernah menikah + anaknya → ART lain bukan anak + pasangan + anaknya → ART lain tanpa pasangan/anak. Pemeriksaan penuh butuh status perkawinan (tidak ada kolomnya); cek parsial: kode 3 belum menikah menurun umurnya | T | W |
| A-07 | [4] | ∈ {1, 2}; **tidak ditentukan dari nama** (jika ARTE tidak ditemui, ditanyakan ke responden) | T | E |
| A-08 | [5] | Angka 00–98; bayi <1 tahun = 00; ≥98 tahun = 98 | T | E |
| A-09 | [6] | ∈ {1, 2, 3} | T | E |
| A-10 | [6]→[7] | [6]=1 ⇒ [7] **dilewati** (kosong) | T | E |
| A-11 | [6]→[8] | [6]=1 ⇒ [8] = 08 (tidak punya ijazah) | K | E |
| A-12 | [6]→[7] | [6] ∈ {2, 3} ⇒ [7] terisi (1–7) | K | E |
| A-13 | [7] | ∈ {1–7}; bila aktif di jenjang berbeda = kode terbesar | T | E |
| A-14 | [8] | ∈ {01–08}; 01–07 mengikuti jenjang [7]; 08 = tidak punya ijazah | T | E |
| A-15 | [7],[8] | [8] ≤ [7] kecuali [8]=08 (ijazah tertinggi tidak melebihi jenjang yang diikuti) | K | E |
| A-16 | [6],[7],[8] | [6]=2 dan [8]=[7]: hanya sah bila sudah lulus ujian jenjang tersebut lebih awal (ketentuan ijazah) → perlu penjelasan | T | W |
| A-17 | [6] | Mahasiswa cuti dan anak prasekolah dikode 2 (masih bersekolah) | T | C |
| A-18 | [2],[3] | ART yang kuliah/kerja di luar rumah/SLS, bepergian ≥1 tahun, atau KRT absen ≥1 tahun **tidak dicatat** sebagai ARTE | T | C |
| A-19 | [5],[3],[8] | Kewajaran umur terhadap hubungan, jenjang yang sedang diikuti [6]=2/[7], dan ijazah [8] (parameter di 8) | P | W |

### 2.6 Blok IV.2 (ARTL) dan IV.3 (Bukan ART)

| ID | Rincian | Rule | Asal | Tk |
|---|---|---|---|---|
| L-01 | [1] | Melanjutkan nomor ARTE (mis. 5 ARTE → ARTL mulai 06), rata kanan | T | E |
| L-02 | [2] | Nama terisi tiap baris ARTL | K | E |
| L-03 | [3] | ∈ {1–5} | T | E |
| L-04 | [2] vs IV.1 | Nama ARTL tidak sama dengan ARTE (ARTL tidak punya hubungan keluarga dengan KRT) | P | W |
| L-05 | [3] | Kode 5 "Lainnya": orang tanpa hubungan keluarga, mencakup orang mondok/indekos dengan makan <10 orang | T | C |
| L-06 | [3] | Anak asisten RT: kode 1 bila diperlakukan sebagai asisten RT; bila tidak, kode 5 | T | C |
| N-01 | IV.3 pertanyaan | ∈ {1 Ada, 2 Tidak} | T | E |
| N-02 | IV.3 | Jawaban 1 ⇒ minimal satu jenis dengan jumlah ≥1 | K | E |
| N-03 | IV.3 | Jawaban 2 ⇒ jumlah semua jenis kosong/0 | K | E |
| N-04 | IV.3 | Jumlah berupa bilangan bulat ≥0 | K | E |
| N-05 | IV.2 vs IV.3 | Orang yang menginap (ARTL) tidak dihitung lagi di Bukan ART | K | W |
| N-06 | IV.3 | Anggota keluarga yang bekerja, digaji, tidak menginap, tetap dicatat Bukan ART | T | C |

### 2.7 Blok V: per baris

| ID | Kolom | Rule | Asal | Tk |
|---|---|---|---|---|
| V-01 | [1] | Tanggal valid dan berada **dalam bulan referensi** (Sampul). Februari 2027 maks. tgl 28 | K | E |
| V-02 | [1] | Tanggal = tanggal diperoleh/dikuasai/digunakan (bukan tanggal bayar) | T | C |
| V-03 | [2] | Mulai 1, berurutan +1, tanpa duplikat; baris BLp melanjutkan nomor sebelumnya | T | E |
| V-04 | [3] | Terisi oleh PML; kode ada di master (Buku 5) | T/K | E |
| V-05 | [3] | Kode bukan kelompok bahan makanan, makanan jadi, minuman, rokok, tembakau (kecuali biaya pengiriman/layanan makanan) | T | E |
| V-06 | [4] | Terisi; uraian sampai kualitas/merek/spesifikasi; istilah nasional | T | E |
| V-07 | [4] | Satu baris = satu kualitas/merek (penggabungan hanya bila kode kualitas sama) | T | W |
| V-08 | [5] | Jumlah > 0; satuan ∈ standar (gram, kg, liter, buah, pasang, unit, meter, dll.) | T | E |
| V-09 | [5] | Satuan **bukan** kemasan: karton, kotak, kardus, lusin, pack, renteng | T | E |
| V-10 | [6] | Terisi; untuk pemberian/hadiah/bonus = estimasi harga umum setempat | T | E |
| V-11 | [7] | Bilangan bulat > 0 | T | E |
| V-12 | [7] | Umumnya = [5] × [6]; selisih hanya bila ada diskon/voucher langsung, paket, atau transaksi multi-kualitas (pakai satu harga satuan) | T | W |
| V-13 | [7] vs [10] | Jika [7] ≠ [5]×[6] maka [10] menjelaskan sebabnya | K | W |
| V-14 | [7] | Diskon/voucher/cashback **langsung** ⇒ nilai yang dibayar; cashback setelah transaksi (saldo/poin) **tidak** mengurangi nilai | T | W |
| V-15 | [8] | ∈ {1–6} | T | E |
| V-16 | [9] | ∈ {1–5} | T | E |
| V-17 | [8]→[9] | [8] ∈ {1, 2} (pembelian) ⇒ [9] terisi | K | E |
| V-18 | [8]→[9] | [8] ∈ {3, 4, 5, 6}: dokumen tidak mengatur pengisian [9] | – | C |
| V-19 | [8]→[3] | [8]=5 ⇒ [3] = **1211020001** | T | E |
| V-20 | [3]→[8] | [3] = 1211020001 ⇒ [8] = 5 | K | E |
| V-21 | [8]→[10] | [8] ∈ {5, 6} ⇒ [10] terisi (konsumsi sendiri/diberikan/produksi sendiri, dll.) | T | E |
| V-22 | [8]→[6],[7] | [8] ∈ {3, 4, 5, 6} ⇒ [6] dan [7] adalah estimasi harga umum | T | W |
| V-23 | [8] | Upah ART, sewa/kontrak rumah, dan pembayaran sejenis (ada jasa diterima) **bukan** kode 5 | T | E |
| V-24 | [8] | Barang kredit = kode 2; uang muka dan cicilan = kode 1 (dibayar tunai) | T | E |
| V-25 | [4],[7] | Ongkir bernilai Rp0 (karena potongan) tidak dicatat | T | E |
| V-26 | [4] | Bonus dalam pembelian dicatat sebagai baris tersendiri dengan nilai estimasi | T | W |
| V-27 | [4],[7] | Tukar tambah: [7] = harga penuh barang baru (bukan selisih yang dibayar) | T | W |
| V-28 | [4] | Top up e-wallet/uang elektronik **tidak** dicatat; yang dicatat adalah barang/jasa yang dibeli, biaya admin top up, dan pembelian kartu | T | E |
| V-29 | [4],[3] | Top up ke fitur tabungan khusus (GoPay Tabungan, DANA Goals) dicatat sebagai tabungan (bukan konsumsi) | T | C |
| V-30 | [4] | Deposit/uang jaminan yang masih dapat dikembalikan tidak dicatat; hangus/dipotong dicatat sesuai jenisnya | T | W |
| V-31 | [4] | Refund jasa tidak dicatat sebagai konsumsi; bagian tidak dikembalikan dicatat bukan konsumsi (denda) | T | W |
| V-32 | [4],[3] | Emas: perhiasan = konsumsi; batangan/logam mulia/investasi (termasuk emas digital, tabungan emas, cicilan emas) = bukan konsumsi; tujuan tidak jelas ⇒ ikuti pengakuan responden | T | C |
| V-33 | [3] | BPJS (PNS: sesuai potongan gaji; mandiri: sesuai tagihan) = bukan konsumsi (kode 12); yang dibayar langsung perusahaan tidak dicatat | T | E |
| V-34 | [4] | Bantuan pemerintah (KIP Kuliah, BOS, CKG, dsb.) tidak dicatat | T | E |
| V-35 | [4],[3] | Pajak kendaraan dicatat rinci (PKB dan SWDKLLJ); jika rincian tak diketahui catat total | T | W |
| V-36 | [4] | Biaya transfer bank = konsumsi; biaya admin pembayaran/top up/pembelian kartu dicatat | T | W |
| V-37 | [4],[3] | Biaya pengiriman, layanan, dan sejenis dari pembelian **makanan** ada di BL sebagai bukan makanan | T | W |
| V-38 | [1],[4] | Jasa yang pelaksanaannya di luar bulan referensi (tiket masa depan, jasa belum digunakan) **tidak** dicatat | T | E |
| V-39 | [1],[4] | Barang preorder belum diterima tidak dicatat; dicatat pada bulan diterima | T | E |
| V-40 | [1],[4] | Jasa dibeli sebelum periode tetapi dinikmati dalam periode dicatat pada tanggal dinikmati | T | E |
| V-41 | [1],[7] | Jasa dibayar tetapi tidak digunakan (mis. hotel 1 dari 2 malam) tetap dicatat **penuh** sebagai konsumsi pada periode berlakunya hak | T | W |
| V-42 | [1],[4] | SPP dicatat tiap bulan sesuai masa pakai (walau dibayar sekaligus); biaya tidak rutin (kuliah, uang gedung, komite, pajak kendaraan, PBB) dicatat **di bulan dibayar** | T | W |
| V-43 | [4],[7] | Langganan digital dicatat saat digunakan/ditagih, tidak ganda dengan pembayaran sekaligus | T | W |
| V-44 | [7],[5],[6] | Harga satuan [6] dan nilai [7] wajar dibanding kisaran/median kode yang sama (parameter di 8) | P | W |
| V-45 | [1],[4],[7] | Dugaan duplikat: tanggal, uraian, dan nilai sama pada ≥2 baris | P | W |

---

## 3. Konsistensi Antar Rincian dalam Satu BL

| ID | Rincian terkait | Rule | Asal | Tk |
|---|---|---|---|---|
| B-01 | I.8 ↔ IV.1 [2] baris 1 | Nama KRT sama dengan nama baris 1; **kecuali** KRT absen ≥1 tahun (baris 1 = istri/ART yang ditunjuk), dengan catatan di Blok III | K | W |
| B-02 | IV.1 [5] ↔ BLp | Setiap ARTE umur ≥13 yang pengeluaran pribadinya belum tercatat di BL memiliki BLp; BLp tidak dibuat untuk ARTE <13 | T | E |
| B-03 | IV.1 [2] ↔ BLp hal. I rincian 8–9 | Nama pemegang BLp berasal dari IV.1 [2] (ARTE ≥13) | T | E |
| B-04 | IV.2 / IV.3 ↔ V | Ada ARTL atau Bukan ART yang digaji ⇒ upah/gaji dicatat sebagai pengeluaran RT (jasa; upah asisten RT dan babysitter di kelompok 3) | T | W |
| B-05 | V ↔ IV.2 / IV.3 | Baris upah ART/babysitter/sopir/satpam ada tetapi IV.2 kosong dan IV.3 = 2 | K | W |
| B-06 | V ↔ IV.2 | Pembelian pribadi ARTL **tidak** dicatat sebagai konsumsi RT | T | W |
| B-07 | V [8]=5 ↔ IV.1 | Pemberian kepada ARTE (mis. hadiah untuk istri/anak yang tinggal serumah) **bukan** kode 5; tetap konsumsi RT | T | W |
| B-08 | I.11 ↔ V | I.11 = jumlah baris terisi (termasuk baris salinan BLp; tidak termasuk baris dicoret) | K | E |
| B-09 | Sampul ↔ V [1] | Seluruh tanggal Blok V berada pada bulan sampul | K | E |
| B-10 | V [1] ↔ V [2] | Urutan perolehan sejalan dengan nomor urut (kecuali baris salinan BLp yang melanjutkan nomor) | K | W |
| B-11 | V ↔ ketentuan 5 | Setiap bulan ada baris perumahan (sewa/kontrak/imputasi rumah milik sendiri/rumah dinas/bebas sewa), listrik, dan PDAM (nilai perkiraan rata-rata) | T | W |
| B-12 | V ↔ ketentuan 3 | SPP ada ⇒ dicatat setiap bulan; tidak ada SPP ⇒ tidak ada imputasi SPP | T | W |
| B-13 | V ↔ IV.1 [6] | Ada pengeluaran pendidikan atas nama anggota tertentu ⇒ anggota tersebut ARTE dengan [6]=2 (masih bersekolah) | K | W |
| B-14 | BL ↔ BLp | Satu pengeluaran tidak tercatat ganda di BL dan BLp (BLp hanya untuk yang **belum** tercatat di BL) | T | W |

---

## 4. Konsistensi Antar Bulan (satu triwulan)

| ID | Rule | Asal | Tk |
|---|---|---|---|
| M-01 | Blok I rincian 1–9 identik di semua BL satu triwulan (kecuali koreksi yang diberi catatan) | K | E |
| M-02 | Daftar ART (IV.1, IV.2) diperiksa tiap kunjungan; perubahan (masuk/keluar) tercermin pada bulan berikutnya dan dicatat di Blok III | T | W |
| M-03 | Pembelian kredit bulan t ⇒ uang muka (bulan t) dan cicilan (bulan t+1, dst., **selama masih menjadi responden**) tercatat sebagai bukan konsumsi; cicilan melewati akhir triwulan tidak dicatat | T | W |
| M-04 | Pengeluaran rutin (sewa/imputasi, listrik, PDAM, SPP, BPJS, langganan, upah ART, internet) muncul setiap bulan dengan nilai perkiraan rata-rata yang konsisten | T | W |
| M-05 | Pengeluaran tidak rutin (UKT/biaya kuliah, uang gedung, komite, pajak kendaraan, PBB) hanya muncul pada bulan dibayar | T | W |
| M-06 | Jasa yang dinikmati pada bulan t hanya dicatat di bulan t (tidak di bulan pembelian) | T | E |
| M-07 | Deposit dicatat hanya pada bulan hangus/dipotong; tidak ada baris deposit yang dikembalikan | T | W |
| M-08 | Perlakuan makanan BLp mengikuti bulan ke-N: bulan 1–2 dicoret, bulan 3 dipindah ke HR | T | E |
| M-09 | Tidak ada pencatatan ganda antara tagihan bulanan (SPP/langganan) dan pembayaran sekaligus | T | W |

---

## 5. BLp ↔ BL

| ID | Rule | Asal | Tk |
|---|---|---|---|
| P-01 | BLp hal. I: rincian 1–6 sama dengan BL Blok I rincian 1–6; rincian 7 = BL Blok I rincian 8 (Nama KRT); rincian 8–9 = nama dari BL IV.1 [2] | T | E |
| P-02 | Kode bulan dan triwulan BLp = BL | K | E |
| P-03 | Setiap baris BLp **non-makanan** tersalin ke BL Blok V tepat sekali | T | E |
| P-04 | Pemetaan kolom: BLp (1)→BL (1); (2)→(4); (3)→(5); (4)→(7); (5)→(8); (6)→(9); isian identik | T | E |
| P-05 | BL kolom (2) pada baris salinan melanjutkan nomor urut di atasnya | T | E |
| P-06 | Kolom BL [3] pada baris salinan diisi PML; BL [6] dan [10] tidak berasal dari pemetaan BLp | K | C |
| P-07 | Pada BLp, kolom (5) memakai kode cara perolehan yang sama (1–6) dan (6) kode jenis pasar yang sama (1–5) dengan BL | K | E |
| P-08 | Isian makanan BLp bulan ke-1 dan ke-2: dicoret + catatan singkat "komoditas makanan"; tidak ada di BL | T | E |
| P-09 | Isian makanan BLp bulan ke-3: tidak ada di BL; ada di VPKRT27-HR pada tanggal transaksi | T | E |
| P-10 | Total baris dan nilai baris salinan BL = isian BLp non-makanan (rekonsiliasi) | K | E |

---

## 6. Lintas Instrumen

| ID | Rule | Asal | Tk |
|---|---|---|---|
| X-01 | Blok I BL (dan BLp) sesuai DSRTU/DSRTP | T | E |
| X-02 | Makanan BLp bulan ke-3 muncul di HR pada tanggal transaksi yang sama | T | E |
| X-03 | Biaya pengiriman/layanan dari pembelian makanan di BL berpasangan dengan pembelian makanan di instrumen makanan (tanpa duplikasi nilai) | T | W |
| X-04 | KRT dan daftar ART BL tidak bertentangan dengan DSRTU/instrumen lain untuk RT yang sama | K | W |

---

## 7. Tabel Keputusan Klasifikasi (untuk pemeriksaan [3] dan [8])

| Situasi | Klasifikasi | Kode [8] | Dasar |
|---|---|---|---|
| Pembelian lunas (tunai, transfer, debit, VA, e-wallet, QRIS saldo) | Konsumsi (sesuai jenis) | 1 | Kode 1 |
| Pembelian kredit (kartu kredit, paylater, cicilan toko, leasing, QRIS kredit) | Konsumsi barang/jasa | 2 | Kode 2 |
| Uang muka dan cicilan atas pembelian kredit | Bukan konsumsi | 1 | Kode 2; contoh Dwi |
| Hadiah dari/untuk anggota RT sendiri | Konsumsi RT | sesuai perolehan | Contoh Frenky |
| Diterima dari RT lain | Konsumsi (estimasi harga) | 3 | Kode 3 |
| Diterima dari institusi/organisasi/perusahaan/sekolah | Konsumsi (estimasi harga) | 4 | Kode 4 |
| Diberikan/disumbangkan ke pihak lain tanpa balas jasa | Bukan konsumsi, kode [3] = 1211020001 | 5 | Kode 5 |
| Produksi sendiri, ditemukan, barter | Konsumsi (estimasi harga) | 6 | Kode 6 |
| Asuransi pengiriman, premi asuransi, dana pensiun, tabungan, investasi, pembelian rumah/tanah, usaha | Bukan konsumsi | – | Bagian 2.3 rangkuman |
| Biaya admin asuransi, biaya transfer, admin ATM/pegadaian/tabungan | Konsumsi (kelompok 6) | – | Kelompok 6 |
| BPJS PNS (potongan gaji) / BPJS mandiri (tagihan) | Bukan konsumsi (kode 12) | – | Ketentuan 7 |
| BPJS dibayar langsung perusahaan | Tidak dicatat | – | Ketentuan 6 |
| Bantuan pemerintah (KIP Kuliah, BOS, CKG) | Tidak dicatat | – | Ketentuan 8 |
| Top up e-wallet biasa | Tidak dicatat | – | Ketentuan 9, 20 |
| Top up ke tabungan khusus e-wallet | Bukan konsumsi (tabungan) | – | Ketentuan 20 |
| Emas perhiasan | Konsumsi | – | Ketentuan 12 |
| Emas batangan/logam mulia/digital/tabungan/cicilan emas (investasi) | Bukan konsumsi | – | Ketentuan 12 |
| Refund penuh | Tidak dicatat | – | Ketentuan 16 |
| Bagian tidak dikembalikan saat refund | Bukan konsumsi (denda) | – | Ketentuan 16 |
| Deposit yang dapat dikembalikan | Tidak dicatat | – | Ketentuan 17 |
| Deposit hangus/dipotong | Sesuai jenis pengeluaran | – | Ketentuan 17 |
| Jasa dibayar tetapi tidak digunakan (hak berlaku di periode) | Konsumsi penuh | – | Contoh Gea |
| Tukar tambah | Konsumsi, harga penuh barang baru | – | Ketentuan 18 |

---

## 8. Parameter yang Perlu Ditetapkan (rule bertanda P)

Dokumen sumber tidak memuat angka ambang. Parameter berikut perlu ditetapkan tim sebelum rule P dijalankan; nilai awal di kolom kanan hanyalah **usulan pengisian awal**, bukan dari dokumen.

| Parameter | Dipakai pada | Usulan nilai awal |
|---|---|---|
| Umur minimum KRT dan pasangan | A-19 | 15 tahun |
| Selisih umur minimum KRT–anak | A-19 | 12 tahun |
| Selisih umur minimum KRT–cucu | A-19 | 30 tahun |
| Selisih umur minimum orang tua/mertua–KRT | A-19 | 10 tahun |
| Umur minimum pemilik ijazah (SD / SMP / SMA / D1-2 / D3 / D4-S1 / S2-S3) | A-19 | 10 / 12 / 15 / 17 / 19 / 20 / 22 tahun |
| Rentang umur "masih bersekolah" per jenjang (PAUD / SD / SMP / SMA / PT) | A-19 | ≤7 / ≥5 / ≥9 / ≥12 / ≥15 tahun |
| Toleransi selisih [7] vs [5]×[6] | V-12 | ±5% |
| Batas rasio harga satuan terhadap median kode | V-44 | >3× atau <1/3× |
| Batas nilai besar untuk cek klasifikasi investasi/usaha | V-44 | Ditetapkan per kelompok kode |
| Toleransi fluktuasi pengeluaran rutin antar bulan | M-04 | Ditetapkan per komoditas |

---

## 9. Ringkasan Jumlah Rule

| Lingkup | Jumlah |
|---|---|
| Sampul (SP) | 4 |
| Blok I, II, III | 9 + 5 + 1 |
| Blok IV.1 (A) | 19 |
| Blok IV.2 / IV.3 (L, N) | 6 + 6 |
| Blok V (V) | 45 |
| Antar blok (B) | 14 |
| Antar bulan (M) | 9 |
| BLp ↔ BL (P) | 10 |
| Lintas instrumen (X) | 4 |
| **Total** | **132** |
