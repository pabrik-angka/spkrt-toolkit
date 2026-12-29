# Spec: Navigasi RUTA, Dashboard, Bantuan, dan Dokumen LK

Status: rancangan disetujui user. Menggantikan bagian penempatan UI pada D-043/D-048 dan D-056; logika BL (T-041 s.d. T-045) tidak berubah.

## 1. Navigasi

- Menu: Dashboard, Pencarian Kode (layar awal), Lembar Bantu, Bantuan. Tetap memakai drawer `Sheet` yang ada (tanpa komponen `sidebar` baru); blok shadcn hanya referensi susunan menu.
- Lembar Bantu berisi RUTA periode aktif, urut nomor, ditambah tombol "Tambah RUTA". Hanya satu RUTA terbuka.
- Isi RUTA: Keterangan ART, Dokumen LK, Dokumen S, Ringkasan.
- Baris RUTA dan Ringkasan memuat badge jumlah error dan peringatan berlabel teks/ikon (tidak hanya warna). Temuan "sudah dicek" tidak dihitung. Nol tidak ditampilkan.
- Kelompok dipilih lewat `NativeSelect` di halaman, dengan jumlah isian per opsi.
- Dokumen S diisi alur BL (T-041 s.d. T-047); sebelum itu halaman menyatakan belum tersedia.
- Ringkasan: daftar temuan ART dan LK (BL menyusul), error lebih dulu.

## 2. Periode dan nomor ruta

- Tahun tetap 2027. Tombol TW1–TW4. Bawaan: sebelum 2027 = TW1, sesudah 2027 = TW4, selama 2027 = triwulan berjalan. Pilihan disimpan di `localStorage` kunci `spkrt-periode`.
- Nomor ruta: hanya angka; `1`, `01`, `001`, `0001` semuanya ruta 1, tampil dan disimpan `"01"`. Input baru dibatasi 1–10.
- Data lama dinormalkan tanpa membuang: nomor di atas 10 tetap terbaca. Bila dua dokumen bertabrakan sesudah dinormalkan, keduanya dibiarkan dan petugas diberi tahu.

## 3. Dashboard

Urutan: periode; "Ruta didata x/10" (ruta dengan minimal satu baris ART atau entri HR), total error, total peringatan; kalender bulanan + daftar acara (ReUI `c-calendar-22`); ekspor/impor cadangan.

- Menggeser bulan tidak mengubah periode aktif.
- Jadwal dari `public/data/jadwal.json` (`[{ "tanggal": "YYYY-MM-DD", "judul": "..." }]`), di-precache. Isi awal `[]`; acara diisi user, tidak dikarang.
- Ekspor/impor memakai aturan yang sudah ada (D-054, D-078, D-082).

## 4. Bantuan

- Tautan dari `public/data/tautan.json` (`[{ "judul": "...", "url": "https://..." }]`), isi awal `[]`.
- Panduan API Gemini berupa teks di aplikasi (terbaca offline): buka aistudio.google.com/apikey, masuk akun Google, buat API key, tempel di layar scan.

## 5. Dokumen LK

Sumber: scan dokumen HR (VPKRT27-HR), hari 1–7.

- Petugas memilih hari, memotret, memotong hanya tabel (kepala formulir memuat nama dan alamat: tidak boleh dikirim), lalu mengoreksi hasil dan kode 10 digit. Scan memakai pembaca tabel dan pencocokan kode yang sudah ada.
- Scan ulang hari yang sudah terisi mengganti isi hari itu sesudah konfirmasi.
- Satu baris LK = kode 10 digit + cara perolehan.

| Kolom | Isi |
|---|---|
| [1] | kode 10 digit (dari HR [2]+[3]) |
| [2], [3] | nama komoditas dan kualitas dari master |
| [4] | cara perolehan: 1 Pembelian, 2 Lainnya |
| [5] | jenis pasar 1–5 dengan kuantitas terbesar (seri: kode terkecil; satuan campur: nilai terbesar); bisa diganti |
| [6]–[12] | jumlah angka HR [4] per hari |
| [13] | total [6]–[12] |
| [14] | satuan standar: kosong sampai data tersedia |
| [15] | konversi, input manual, diingat per kode + satuan |
| [16] | [13] × [15] |
| [17]–[23] | jumlah HR [5] per hari, **hanya cara 1** |
| [24] | total HR [5], cara 1 dan cara 2 |

- Hari tanpa entri tampil kosong, bukan 0.
- Satu nilai tak terbaca membuat sel dan totalnya kosong, bukan total sebagian.
- Satuan berbeda pada baris yang sama = error; [6]–[13] dan [16] kosong sampai disamakan. Nilai rupiah tetap dihitung.
- Konversi kosong = peringatan; [16] kosong. [24] tetap tampil.
- Error lain: kode belum dipilih, cara perolehan kosong, jumlah/nilai tak terbaca, kode di luar kelompok 011–015 dan 101.

## 6. Data

- `RtDoc.lk = { hari: { "1".."7": HrEntry[] }, konversi: { "<kode>|<satuan>": number }, pasar: { "<kode>|<cara>": 1..5 } }`.
- Cadangan naik ke `versi: 2`; berkas versi 1 tetap bisa diimpor. Perbandingan bentrok wajib mencakup `lk`.
- Yang disimpan hanya data komoditas dan angka; tanpa nama orang atau alamat.

## 7. Di luar lingkup

Data konversi dan satuan standar; konsistensi ART terhadap komoditas; grafik; sinkronisasi antarperangkat; alur BL (spec `2026-12-20-lembar-bantu-bl-blok-vi-design.md`).
