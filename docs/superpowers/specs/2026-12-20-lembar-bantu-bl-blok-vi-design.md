# Lembar Bantu Dokumen S Tahap 2: Scan BL (Blok V) dan Rekap Blok VI

Tanggal: 2026-12-20. Lanjutan `2026-12-20-lembar-bantu-blok-iv1-design.md` (D-054, D-055). Keputusan: `D-056`.

## Tujuan

Petugas memindai tiap lembar dokumen BL (Blok V, pengeluaran bukan makanan) untuk satu rumah tangga (RT), memeriksa dan mengoreksi hasil scan, lalu melihat rekap per kualitas selama bulan 1 dan 2 dalam satu triwulan, ditata seperti Blok VI dokumen S. Rekap ini yang disalin petugas ke dokumen S kertas, dan menjadi bahan cek konsistensi ART dan komoditas di tahap berikutnya.

## Alur

1. Petugas membuka RT (tahun, triwulan, nomor RT) di panel "Dokumen S".
2. Bila RT belum punya baris ART: tampil "Data ART belum ada" dengan tombol ke scan Blok IV.1 (T-039); tombol Scan BL nonaktif dengan alasan terlihat. Bila sudah ada, lanjut.
3. Petugas memilih Scan BL, mengisi bulan (1 atau 2) dan nomor halaman BL (angka, ada di lembar), memotret, memotong gambar (tanpa kepala lembar yang memuat identitas), dan mengirim.
4. Hasil muncul sebagai draf di memori (tidak tersimpan). Petugas mencocokkan dengan kertas dan mengoreksi sel. Temuan error dan warning tampil langsung.
5. "Simpan hasil scan" membuka modal konfirmasi: jumlah baris, sel belum terbaca, error, warning, dan lembar mana yang akan diganti. Hanya "Sudah sesuai, simpan" yang menulis. Error dan sel `?` tidak memblokir simpan.
6. Ulangi untuk lembar, bulan, dan RT lain. Scan ulang bulan dan halaman yang sama mengganti hanya lembar itu.

## Data

Disimpan di dokumen RT yang sama (penyimpanan bertingkat D-055), bidang baru `bl`:

```
rt.bl["<bulan>-<lembar>"] = { bulan: 1|2, lembar: 1..999, diubah: ISO, rows: BlRow[] }
BlRow = { tgl, no, kode, nama, jumlah, satuan, harga, nilai, cara, pasar }
```

- `tgl`, `no`, `harga`, `nilai`, `cara`, `pasar`: bilangan bulat >= 0, `null` (kosong), atau `"?"`.
- `jumlah`: bilangan >= 0 (boleh desimal), `null`, atau `"?"`. Gemini membaca jumlah dan satuan dari kolom (5) sebagai dua bidang.
- `kode`: teks 10 digit; `""` kosong; `"?"` tidak terbaca. `satuan`: teks huruf besar, maks 20 karakter. `nama`: teks maks 120 karakter (nama barang tercetak, bukan identitas).
- Kolom (10) Keterangan tidak dibaca dan tidak disimpan (teks bebas bisa memuat identitas).
- Maksimal 200 baris per lembar; sisanya dibuang saat normalisasi.
- Berkas ekspor naik ke `versi: 2`; impor menerima 1 dan 2 (versi 1 tanpa `bl` menjadi `bl: {}`).

Nilai Rp tidak diambil dari tulisan: `nilaiHitung = round(jumlah x harga)`. Nilai tertulis dipakai hanya sebagai pembanding.

## Aturan temuan BL (kode di `bl-rules.js`)

Satu temuan per aturan per baris; `key` = `BL<bulan>-<lembar>/<id>#<indeks baris>`. Hanya warning yang bisa ditandai "sudah dicek" (disimpan di `rt.dicek`). Sel `"?"` tidak memicu aturan lain, hanya `TAK-TERBACA`.

| id | Tingkat | Kondisi |
|---|---|---|
| TAK-TERBACA | warning | ada sel `"?"` |
| BL-KODE-KOSONG | error | `kode` kosong |
| BL-KODE-FORMAT | error | bukan 10 digit angka |
| BL-KODE-01 | error | diawali `01` (kelompok makanan tidak ada di BL maupun S) |
| BL-KODE-KELOMPOK | error | kelompok (2 digit pertama) bukan salah satu kelompok S (02-09, 11, 12); kelompok 10 tidak masuk BL maupun S |
| BL-KODE-KOMODITAS | error | 7 digit pertama tidak ada di database |
| BL-KODE-KUALITAS | error | komoditas ada, 3 digit terakhir tidak ada sebagai kualitasnya |
| BL-NAMA-BEDA | warning | tidak satu pun kata (>= 3 huruf atau angka) nama BL muncul di nama komoditas atau kualitas |
| BL-JUMLAH-KOSONG | error | `jumlah` kosong atau `satuan` kosong |
| BL-HARGA-KOSONG | error | `harga` kosong |
| BL-ANGKA-NOL | warning | `jumlah` 0 atau `harga` 0 |
| BL-NILAI-BEDA | warning | nilai tertulis ada dan selisih dengan `nilaiHitung` > 1 |
| BL-CARA | error | `cara` kosong atau di luar 1-6 (1 lunas, 2 kredit, 3 dari RT lain, 4 dari pihak lain selain RT, 5 diberikan kepada pihak lain, 6 lainnya) |
| BL-PASAR | error | `pasar` di luar 1-5 (1 pasar tradisional, 2 pasar modern, 3 outlet/toko khusus, 4 minimarket, 5 marketplace/online shop/aplikasi online lainnya); `pasar` kosong sah dan dihitung 1 |
| BL-TGL | warning | `tgl` kosong atau di luar 1-31 |
| BL-NO-GANDA | warning | nomor urut sama muncul lebih dari sekali dalam satu lembar |

Aturan yang butuh database dilewati bila pencarian kode belum bisa dilakukan (database belum siap); tidak ada error palsu.

## Rekap Blok VI

Dihitung setiap kali tampil dari semua lembar bulan 1 dan 2; tidak disimpan. Hanya baris dengan kode 10 digit yang ada di database dan berkelompok S yang masuk; sisanya dihitung sebagai "baris tidak masuk rekap".

- Kelompok yang tampil: kelompok dari database dengan halaman S (saat ini 02-09, 11, 12), urut kode. Judul: "Blok VI. Pengeluaran Konsumsi <nama kelompok>". Collapse tertutup, dengan jumlah kualitas dan jumlah "belum pasti".
- Satu baris per kode 10 digit (komoditas + kualitas), urut kode. Kolom: (1) no urut tampilan, (2) kode `0212004 001`, (3) nama komoditas, (4) nama kualitas, (5) cara perolehan, (6) jenis pasar, (7) jumlah, (8) nilai Rp, (9) halaman S dari `formatPageBadge(row, "s")` (komoditas tanpa halaman menampilkan "-").
- (5) dan (6): semua kode berbeda, urut naik, dipisah koma ("1, 6"). Jenis pasar kosong di BL dihitung sebagai 1 (Pasar Tradisional); sel tetap kosong di lembar yang tersimpan, nilai 1 diberikan saat aturan dan rekap dihitung (`pasarEfektif`). Jenis pasar `"?"` tetap tidak pasti.
- (7): dijumlah per satuan, ditampilkan "2 KG + 3 BUNGKUS" (urut abjad satuan); satuan berbeda tidak digabung sampai data konversi ada.
- (8): jumlah `nilaiHitung` semua baris kode itu.
- Baris yang jumlah, harga, cara, atau pasarnya `"?"` atau kosong tidak dihitung diam-diam: ditampilkan sebagai "+N belum pasti" pada baris itu.
- Blok IV.1 (tahap 1) menjadi collapse "Blok IV.1 Keterangan Anggota Keluarga Ekonomi" di atas kelompok-kelompok itu.

## Di luar tahap ini

Aturan konsistensi ART dan komoditas (daftar ART sudah tersimpan dan dipakai sebagai syarat scan BL; relasinya tahap berikutnya), Dokumen LK, Blok IV.2 dan IV.3, konversi satuan, BL bagian makanan.

## Terbuka (perlu keputusan user)

Tidak ada.

## Sudah diputuskan user

- Kode `01` di BL adalah error (`BL-KODE-01`). Kelompok 10 tidak masuk BL maupun S, jadi kode berawalan 10 juga error (`BL-KODE-KELOMPOK`).
- Kode cara perolehan (kolom [8]) 1-6 dan jenis pasar (kolom [9]) 1-5 sesuai tabel aturan di atas.
- Jenis pasar kosong berarti 1 (Pasar Tradisional).
- Kelompok 12 (Bukan Konsumsi) tampil di Dokumen S dengan judul yang sama seperti kelompok lain, karena dokumen S merekap kelompok 12.
