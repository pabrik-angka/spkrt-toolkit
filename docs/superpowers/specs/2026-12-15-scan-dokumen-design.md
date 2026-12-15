# Rancangan: Scan Dokumen (tabel komoditas ke kode 10 digit)

Dasar: D-031, D-032, dan persetujuan user atas rancangan ini. Tanda **(Planner)** = keputusan Planner yang boleh dikoreksi.

## Tujuan

Petugas memotret lembar daftar komoditas tulisan tangan (contoh VPKRT27-HR), lalu mendapat tabel berisi kode 10 digit, halaman LK, dan halaman S, yang bisa diperiksa dan dikoreksi. Hasilnya menjadi bahan rekap pengisian dokumen S (fitur berikutnya).

## Sasaran

- Membaca kolom: [1] Nomor Urut, [2] Jenis Barang, [3] Kualitas/Merek, [7] Jumlah dan Satuan, [8] Nilai, [9] Cara Perolehan, [10] Jenis Pasar (nomor mengikuti tabel hasil).
- Mengisi [4] Kode, [5] Hal LK, [6] Hal S dari database lokal. Kode tidak pernah dikarang AI.
- Semua isian bisa dikoreksi.

## Bukan sasaran

Rekap per responden, label responden, validasi konsistensi, mode scan offline, login, kamus istilah (mis. ES DEGAN ke KELAPA MUDA, ROKOK ke SIGARET).

## Gagal walau "jalan"

- Identitas wilayah atau responden ikut terkirim.
- Kode terisi otomatis padahal ragu.
- API key masuk repo atau cache service worker.

## Batasan

- Zero build, ES module, tanpa paket npm; di-deploy ke GitHub Pages.
- Tanpa backend. API key diketik di tiap HP (D-032).
- DaisyUI tema corporate terang, hanya token warna (DESIGN.md). Target sentuh minimal 44 px.
- Scan butuh internet; Cari Kode tetap offline.

## Alur

1. Ketuk ikon kamera di Cari Kode (menggantikan status "segera hadir", D-022).
2. Ambil foto atau pilih dari galeri.
3. Crop persegi pada area tabel saja, bisa diputar, lalu **pratinjau**. Hanya hasil crop yang dikirim.
4. API key diminta bila belum ada. Gemini membaca tabel.
5. Tiap baris dicocokkan ke database. Terisi otomatis hanya bila tepat satu calon cocok persis.
6. Petugas memeriksa, memilih kode, dan mengoreksi.

## Tampilan

- Kolom paling kiri: tombol (+) yang membuka kolom [7]-[10]. Tanda ⚠ bila kode belum ada atau isian wajib kosong.
- Layar >= 768 px **(Planner)**: [+] No, Jenis, Kualitas, Kode, Hal LK, Hal S. Lebih sempit: Jenis/Kualitas digabung dan LK/S digabung.
- Ketuk kode: panel dari bawah berisi maksimal 5 calon dan "Pilih manual".
- "Pilih manual": popup berisi layar Cari Kode dalam mode pilih (tombol "Pilih" pada variasi kualitas).

## Pendekatan yang dipertimbangkan

| Hal | Pilihan | Dipilih | Alasan |
|---|---|---|---|
| Mesin baca | Gemini; TrOCR di HP | Gemini | Satu foto: 43/44 lawan 18/44 |
| API key | Firebase AI Logic; key diketik di HP | Key di HP | Pilihan user (lebih sederhana) |
| Cari manual | Popup pakai ulang Cari Kode; pindah tab; buat baru | Popup pakai ulang | Satu komponen, posisi tabel tidak hilang |
| Detail pilihan | Panel bawah; baris melebar | Panel bawah | Pilihan user |
| Tabel | Geser samping; kartu; tabel dengan (+) | Tabel dengan (+) | Usulan user |

## Keputusan teknis (Planner)

- Model `gemini-3.8-flash`, cadangan `gemini-3.5-flash-lite` bila 404, 429, atau 503. Format permintaan `generationConfig.responseFormat.text` sudah diuji ke API asli dengan gambar buatan; CORS mengizinkan asal `*.github.io`.
- "Noise": cukup crop, perkecil sisi terpanjang ke 2000 px, JPEG 0,9. Tanpa filter gambar. Penyandian ulang lewat canvas juga membuang metadata foto (mis. lokasi GPS).
- Draf baris disimpan di `localStorage`; gambar hanya di memori.

## Hasil uji pencocokan pada database asli

22 baris lembar contoh: 5 terisi otomatis (ALPUKAT, GARAM, KECAP, CABAI RAWIT, NANAS). Sisanya dipilih petugas. Calon yang benar tidak selalu muncul: ES DEGAN dan ROKOK perlu "Pilih manual". Waktu pencocokan sekitar 1 detik di PC; di HP belum diukur.

## Risiko

- Key dapat diambil dari HP. `localStorage` di `<akun>.github.io` juga terbaca oleh halaman lain pada akun GitHub yang sama. Batasi key hanya untuk Gemini dan cabut bila bocor.
- Isi tabel dikirim ke Google; pada tier gratis dapat dipakai dan dibaca peninjau.
- Akurasi kolom [7]-[10] belum diverifikasi. Salah baca bisa tanpa tanda.
- Nama model dapat dipensiunkan; daftar model ada di satu konstanta.

## Diserahkan ke Coder

Kelas Tailwind/DaisyUI, susunan DOM di dalam tiap modul (dengan `data-role` yang ditetapkan plan), dan teks bantuan kecil.
