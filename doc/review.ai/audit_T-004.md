# Audit T-004: coverage dan integrity data master

Hasil otomatis: **LULUS** (0 kegagalan). Sampel halaman manual belum termasuk.

## Kegagalan

- Tidak ada

## Temuan diketahui dan peringatan

- DIKETAHUI (D-011): kode 1191031 punya nama/level lain di Excel (baris, nama, level): [(41112, 'KOMODITAS LAINNYA', 'KOMODITAS')]. Kualitas yang menempel: [('1191031', '1', 'CAMPURAN'), ('1191031', '1', '…')]

## Coverage halaman

| Kuesioner | exact | fallback_kelas | none |
| --------- | ----- | -------------- | ---- |
| LK        | 735   | 337            | 2141 |
| S         | 1455  | 679            | 1079 |

### Tanpa halaman di kedua kuesioner: 7

- `0139001` ARAK
- `0139002` BREM BALI
- `0139003` KOMBUCHA BERALKOHOL
- `0139004` KOMODITAS LAINNYA
- `0514001` REPARASI KACAMATA
- `0514002` SEWA KURSI RODA
- `0514003` KOMODITAS LAINNYA

## Lebar rentang fallback_kelas LK

Minimum 0, median 12, maksimum 22.

| Lebar | Jumlah |
| ----- | ------ |
| 0     | 28     |
| 2     | 31     |
| 4     | 6      |
| 6     | 38     |
| 8     | 37     |
| 10    | 11     |
| 12    | 84     |
| 22    | 102    |

10 rentang terlebar:

- `0113333` lebar 22: [10, 32]
- `0113332` lebar 22: [10, 32]
- `0113331` lebar 22: [10, 32]
- `0113330` lebar 22: [10, 32]
- `0113324` lebar 22: [10, 32]
- `0113323` lebar 22: [10, 32]
- `0113318` lebar 22: [10, 32]
- `0113317` lebar 22: [10, 32]
- `0113304` lebar 22: [10, 32]
- `0113303` lebar 22: [10, 32]

### Halaman exact LK yang tidak terwakili min/max: 0

## Lebar rentang fallback_kelas S

Minimum 0, median 1, maksimum 3.

| Lebar | Jumlah |
| ----- | ------ |
| 0     | 259    |
| 1     | 268    |
| 2     | 70     |
| 3     | 82     |

10 rentang terlebar:

- `0321119` lebar 3: [13, 16]
- `0321112` lebar 3: [13, 16]
- `0321106` lebar 3: [13, 16]
- `0321104` lebar 3: [13, 16]
- `0321103` lebar 3: [13, 16]
- `0321100` lebar 3: [13, 16]
- `0321099` lebar 3: [13, 16]
- `0321098` lebar 3: [13, 16]
- `0321096` lebar 3: [13, 16]
- `0321095` lebar 3: [13, 16]

### Halaman exact S yang tidak terwakili min/max: 0

## Uji pencarian

Jumlah istilah diuji: {'komoditas': 30, 'kualitas': 20, 'kualitas_pendek': 10}.
Hanya membuktikan index menemukan data, bukan mutu hasil kata kunci pengguna.

## Sampel halaman (cek manual)

Nomor halaman = nomor halaman PDF (sama dengan cetak). LK: kode dicetak di halaman genap (spread genap-ganjil). S: 1 halaman per nomor.
`E` (exact): lulus jika kode ada di SEMUA halaman dalam daftar. `F` (fallback_kelas): lulus jika bagian kelasnya ada dalam rentang.
Isi kolom terakhir dengan `OK` atau `SALAH` beserta catatan.

| ID      | Kode    | Nama                           | Halaman (daftar mapping) | DB min-max | Lebar | Hasil cek |
| ------- | ------- | ------------------------------ | ------------------------ | ---------- | ----- | --------- |
| LK-E-01 | 0111036 | BROWNIES                       | [4]                      | 4-4        | 0     | OK        |
| LK-E-02 | 0111044 | OATMEAL                        | [6]                      | 6-6        | 0     | OK        |
| LK-E-03 | 0113049 | IKAN TEMBANG                   | [14]                     | 14-14      | 0     | OK        |
| LK-E-04 | 0113060 | IKAN KERISI                    | [16]                     | 16-16      | 0     | OK        |
| LK-E-05 | 0113215 | IKAN BLEBERAN / KRESEK         | [24]                     | 24-24      | 0     | OK        |
| LK-E-06 | 0113223 | IKAN ASIN BULU AYAM            | [24]                     | 24-24      | 0     | OK        |
| LK-E-07 | 0113224 | IKAN ASIN GABUS                | [24]                     | 24-24      | 0     | OK        |
| LK-E-08 | 0113244 | IKAN SALE / SALAI              | [26]                     | 26-26      | 0     | OK        |
| LK-E-09 | 0113257 | IKAN ASIN BAMBANGAN            | [28]                     | 28-28      | 0     | OK        |
| LK-E-10 | 0116006 | PEPAYA                         | [40]                     | 40-40      | 0     | OK        |
| LK-E-11 | 0116010 | DURIAN                         | [40]                     | 40-40      | 0     | OK        |
| LK-E-12 | 0116014 | RAMBUTAN                       | [40]                     | 40-40      | 0     | OK        |
| LK-E-13 | 0116071 | KELAPA                         | [42]                     | 42-42      | 0     | OK        |
| LK-E-14 | 0117126 | JAMUR                          | [52]                     | 52-52      | 0     | OK        |
| LK-E-15 | 0117137 | SAYUR BUNGA MENTAH             | [54]                     | 54-54      | 0     | OK        |
| LK-E-16 | 0119062 | KECAP INGGRIS                  | [66]                     | 66-66      | 0     | OK        |
| LK-E-17 | 0119064 | SAUS BARBEQUE                  | [66]                     | 66-66      | 0     | OK        |
| LK-E-18 | 0119071 | SANTAN SEGAR                   | [66]                     | 66-66      | 0     | OK        |
| LK-E-19 | 1011003 | MIE                            | [90]                     | 90-90      | 0     | OK        |
| LK-E-20 | 1011074 | HOT DOG                        | [96]                     | 96-96      | 0     | OK        |
| LK-F-01 | 0113210 | IKAN KURAU                     | [10, 32]                 | 10-32      | 22    | OK        |
| LK-F-02 | 0117036 | TEBU TELUR                     | [46, 58]                 | 46-58      | 12    | OK        |
| LK-F-03 | 0117075 | DAUN GINSENG                   | [46, 58]                 | 46-58      | 12    | OK        |
| LK-F-04 | 0117148 | KEMBANG LABU                   | [46, 58]                 | 46-58      | 12    | OK        |
| LK-F-05 | 0117188 | AMPAS KECAP                    | [46, 58]                 | 46-58      | 12    | OK        |
| LK-F-06 | 0118022 | ERYTHRITOL / GULA KETO         | [58, 60]                 | 58-60      | 2     | OK        |
| LK-F-07 | 0119016 | CENIL                          | [62, 70]                 | 62-70      | 8     | OK        |
| LK-F-08 | 0122005 | KOPI KAPSUL                    | [74]                     | 74-74      | 0     | OK        |
| LK-F-09 | 0132004 | ANGGUR MERAH                   | [84]                     | 84-84      | 0     | OK        |
| LK-F-10 | 1011091 | MAKANAN KHAS THAILAND          | [88, 98]                 | 88-98      | 10    | OK        |
| S-E-01  | 0212101 | JAKET PRIA                     | [7]                      | 7-7        | 0     | OK        |
| S-E-02  | 0221008 | SEPATU BAYI                    | [10]                     | 10-10      | 0     | OK        |
| S-E-03  | 0315004 | SEWA VILLA                     | [13]                     | 13-13      | 0     | OK        |
| S-E-04  | 0321013 | KAYU BALOKAN                   | [13]                     | 13-13      | 0     | OK        |
| S-E-05  | 0411028 | RAK GANTUNG PLASTIK            | [20]                     | 20-20      | 0     | OK        |
| S-E-06  | 0411056 | KURSI GOYANG                   | [20]                     | 20-20      | 0     | OK        |
| S-E-07  | 0441014 | PANCI                          | [25]                     | 25-25      | 0     | OK        |
| S-E-08  | 0452041 | BATERAI JAM TANGAN             | [29]                     | 29-29      | 0     | OK        |
| S-E-09  | 0512024 | KOYO                           | [34]                     | 34-34      | 0     | OK        |
| S-E-10  | 0624003 | JASA PENITIPAN MOBIL           | [43]                     | 43-43      | 0     | OK        |
| S-E-11  | 0632006 | TARIF KENDARAAN RODA 2 ONLINE  | [44]                     | 44-44      | 0     | OK        |
| S-E-12  | 0714001 | ANTENA TV                      | [48]                     | 48-48      | 0     | OK        |
| S-E-13  | 0714010 | REMOTE TV                      | [48]                     | 48-48      | 0     | OK        |
| S-E-14  | 0715001 | FLASH DISK                     | [49]                     | 49-49      | 0     | OK        |
| S-E-15  | 0821008 | MAINAN ANAK                    | [55]                     | 55-55      | 0     | OK        |
| S-E-16  | 0836012 | KURSUS KEPRIBADIAN             | [61]                     | 61-61      | 0     | OK        |
| S-E-17  | 1113040 | JASA MAKE UP ARTIST            | [73]                     | 73-73      | 0     | OK        |
| S-E-18  | 1129049 | PERALATAN ROKOK ELEKTRIK       | [76]                     | 76-76      | 0     | OK        |
| S-E-19  | 1191003 | BIAYA PEMBUATAN PASPOR         | [77]                     | 77-77      | 0     | OK        |
| S-E-20  | 1211011 | PEMBAYARAN PREMI ASURANSI JIWA | [78]                     | 78-78      | 0     | OK        |
| S-F-01  | 0332002 | KOMODITAS LAINNYA              | [17]                     | 17-17      | 0     | OK        |
| S-F-02  | 0431007 | SARINGAN KOMPOR                | [22, 23]                 | 22-23      | 1     | OK        |
| S-F-03  | 0433004 | SERVICE MESIN JAHIT            | [24, 25]                 | 24-25      | 1     | OK        |
| S-F-04  | 0621014 | KAWAT REM                      | [40, 41]                 | 40-41      | 1     | OK        |
| S-F-05  | 0722004 | KOMODITAS LAINNYA              | [50]                     | 50-50      | 0     | OK        |
| S-F-06  | 0821031 | BALON KARET                    | [55, 56]                 | 55-56      | 1     | OK        |
| S-F-07  | 0864067 | BINDER CLIPS                   | [66, 67]                 | 66-67      | 1     | OK        |
| S-F-08  | 1112052 | BULU MATA                      | [70, 72]                 | 70-72      | 2     | OK        |
| S-F-09  | 1113008 | JASA KEPANG RAMBUT             | [72, 73]                 | 72-73      | 1     | OK        |
| S-F-10  | 1113028 | WAXING / CABUT BULU            | [72, 73]                 | 72-73      | 1     | OK        |
