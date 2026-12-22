# Lembar Bantu: Blok IV.1 (ART) dan Mesin Aturan: Desain

Status: menunggu persetujuan user (diperbarui sesudah masukan user). Dasar: sesi brainstorming Planner 2026-12-20, `D-054` dan `D-055`.

## Maksud

Petugas VPKRT27 mendata 10 rumah tangga (RT) per triwulan, 4 triwulan setahun (40 RT). Lembar Bantu membantu petugas menemukan isian janggal SEBELUM diperiksa PML. Fitur ini dikerjakan bertahap. Tahap pertama (dokumen ini) adalah fondasinya: menyimpan Keterangan ART (Blok IV.1 dokumen S) per RT per triwulan, membacanya dari foto, dan memeriksanya dengan aturan yang ditulis di file JSON.

Tahap berikutnya (di luar dokumen ini): ciri ART menentukan komoditas yang diharapkan ada di dokumen S dan LK (anak sekolah berarti ada biaya sekolah, uang saku, ongkos), dengan relasi ciri ke komoditas diambil dari master komoditas.

## Keputusan user (dengan kata user)

- Yang dipindai adalah kolom (3) sampai (15) Blok IV.1 dokumen S; nama (2) dan nomor urut (1) tidak ikut. Identitas RT harus dijaga.
- Satu RT didata satu triwulan penuh; Blok IV.1 dipakai sepanjang triwulan itu, memakai keadaan awal triwulan (Januari). Bila ART berubah di bulan berikutnya (mis. berhenti sekolah), pesan yang muncul hanya warning, bukan error.
- Kolom (13) sampai (15) sah kosong bila kolom (12) bernilai 2.
- Aturan terdiri dari warning dan error. Semua aturan ditulis di file JSON (pendekatan A), termasuk aturan struktur Blok IV.1.
- Relasi ciri ART ke komoditas dilihat belakangan dari master komoditas.
- Aturan ada di `rules/` (dikonfirmasi).
- Hasil scan diperiksa petugas terhadap dokumen lalu dikoreksi; karena itu menyimpan hasil scan memakai modal konfirmasi.
- Menghapus baris ART jarang terjadi (data dipakai satu triwulan), tetapi mekanismenya disiapkan.
- Bila simpan gagal harus ada cadangan dan alternatif lain.
- Setelah scan dan simpan Blok IV.1 muncul rekap keterangan RT: (1) jumlah ART, (2) ART laki-laki, (3) ART perempuan, (4) ART masih sekolah (untuk cek komoditas kebutuhan sekolah), (5) ART perempuan umur > 12 tahun (cek komoditas wanita dewasa), (6) ART umur < 5 tahun (cek komoditas balita).

## Tujuan, bukan tujuan, anti-tujuan

Tujuan: (1) simpan ART per RT per triwulan di perangkat, dengan cadangan bertingkat bila simpan gagal; (2) scan kolom (3)-(15) lewat Gemini seperti Scan Dokumen; (3) hasil scan diperiksa dan dikoreksi petugas, lalu disimpan lewat modal konfirmasi; (4) periksa dengan aturan JSON, tampilkan error dan warning; (5) rekap keterangan RT (enam angka) dari data tersimpan; (6) cadangan ekspor dan impor JSON.

Bukan tujuan (tahap ini): Blok IV.2 dan IV.3; rekap konsumsi dokumen S dan LK; aturan ART ke komoditas; panel "Dokumen LK" (tetap placeholder; ia kelak memakai penyimpanan RT yang sama); sinkron antar HP; backend.

Anti-tujuan (dianggap gagal walau fungsinya jalan): menyimpan atau mengirim nama atau alamat responden; data hilang tanpa petugas tahu; error palsu karena sel tidak terbaca; warning yang memblokir pekerjaan petugas; hasil scan yang tersimpan sebelum petugas mengonfirmasi.

## Kendala

- Zero build, ES module, DaisyUI 5 dengan token tema, target sentuh >= 44 px, tanpa scroll horizontal di 390 px, DOM tanpa `innerHTML`.
- Tanpa dependensi baru. Tanpa backend.
- Origin `<akun>.github.io` terbaca halaman lain di akun yang sama (`D-033` butir 7), berlaku juga untuk IndexedDB. Karena itu hanya kode angka yang disimpan.
- `sw.js` tidak mencegat `./data/**` (`D-018` butir 8), jadi aturan ditaruh di `./rules/` agar ikut precache dan jalan offline.

## Pendekatan

Penyimpanan data petugas (dipilih: IndexedDB):
- IndexedDB `spkrt-lembar`, store `rt`, satu dokumen per RT per triwulan. Dipilih karena persisten, tersedia di semua browser target, dan tidak punya jalur jatuh ke memori.
- SQLite kedua di OPFS: ditolak. Satu infrastruktur dengan DB master, dan bila OPFS terkunci worker jatuh ke memori (`D-018`), artinya data kerja setahun bisa hilang tanpa terasa. Keunggulan SQL baru terasa bila perlu agregasi lintas 40 RT, itu ringan di JS.
- localStorage sebagai penyimpanan utama: ditolak (kuota kecil sekitar 5 MB, mudah terhapus, sudah dipakai untuk API key dan draf scan). Sebagai cadangan bila IndexedDB gagal: dipakai.
- JSON: bukan penyimpanan utama; dipakai untuk aturan (baca-saja, ikut Release) dan untuk ekspor/impor cadangan.

Aturan (dipilih A oleh user): semua aturan di JSON dengan kosakata tetap yang diuji. Ditolak: B (semua aturan fungsi JS, bertentangan dengan tujuan proyek) dan C (aturan struktur di kode, user memilih A).

Simpan gagal ditangani bertingkat dan selalu terlihat petugas (diputuskan user): (1) IndexedDB; (2) bila IndexedDB tidak bisa dibuka atau gagal menulis, localStorage sebagai cadangan (data ART kecil, puluhan KB setahun, jauh di bawah batas 5 MB; kunci `spkrt-lembar-rt:<id>`); (3) bila keduanya gagal, data tetap di layar dan petugas diberi alternatif manual: unduh berkas JSON RT itu atau salin teksnya, lalu simpan ulang; halaman memperingatkan sebelum ditutup. Penulisan ke IndexedDB yang berhasil menghapus salinan cadangan RT yang sama, dan saat layar dibuka salinan cadangan yang lebih baru dipulihkan ke IndexedDB. Status penyimpanan (`utama`, `cadangan`, `gagal`) selalu tampil. Ini mengubah keputusan awal "tanpa jalur jatuh ke memori" (`D-055`): yang dilarang adalah gagal tanpa diketahui petugas, bukan adanya cadangan. Draf hasil scan yang belum dikonfirmasi hanya hidup di memori layar.

## Model data

Sel ART (`k3` sampai `k15`, mengikuti nomor kolom di formulir) bernilai salah satu: bilangan bulat >= 0 (kode atau umur), `null` (kosong), atau `"?"` (ada isi tetapi tidak terbaca atau tidak sah). Baris ART = objek 13 kunci itu. Nomor urut = posisi baris + 1, tidak disimpan.

RT: `{ id, tahun, triwulan, nomorRt, art: ArtRow[], dicek: string[], dibuat, diubah }`. `id` = `${tahun}-T${triwulan}-${nomorRt}` (mis. `2027-T1-03`); `triwulan` 1-4; `nomorRt` string 1-3 digit (Nomor Urut Rumah Tangga di Blok I, bukan identitas); `dicek` = kunci temuan warning yang ditandai "sudah dicek"; `dibuat`, `diubah` teks ISO.

Berkas ekspor: `{ app: "spkrt-toolkit", format: "lembar-bantu", versi: 1, diekspor, rts: Rt[] }`.

## Aturan

Berkas `rules/blok-iv1.json`: `{ versi: 1, domain: { k3: [min, max], ... }, rules: [...], rekap: [...] }`.

- `domain`: batas nilai sah tiap kolom bila terisi; pelanggaran = error `DOM-kN`.
- Aturan: `{ id, per: "art" | "rt", level: "error" | "warning", when?: Cond, expect: Cond, pesan }`. Temuan muncul bila `when` benar (atau tidak ada) dan `expect` salah. `pesan` boleh memuat `{no}` (nomor baris).
- `Cond`: `{ all: [Cond] }`, `{ any: [Cond] }`, `{ not: Cond }`, atau daun `{ k, op, value? , ref? }` dengan `op` salah satu `eq ne in notIn gt gte lt lte filled empty`; `ref` (nama kolom lain) menggantikan `value` pada op perbandingan. Khusus `per: "rt"`: `{ first: daun }` (daun diuji pada baris pertama; tanpa baris = tidak dapat ditentukan) dan `{ count: daun, op, value }` (jumlah baris yang cocok dibandingkan dengan `value`).
- Logika tiga nilai: daun yang menyentuh sel `"?"` bernilai tidak-dapat-ditentukan; `all`, `any`, `not` memakai aturan Kleene; temuan hanya bila `when` benar dan `expect` salah, jadi sel `"?"` tidak pernah memicu error palsu.
- Bawaan mesin (bukan aturan JSON): tiap sel `"?"` menghasilkan warning `TAK-TERBACA` ("kolom (n) baris x belum terbaca atau tidak sah, isi manual").
- Kunci temuan: `${ruleId}#${baris 0-based}`, atau `${ruleId}#-` untuk tingkat RT. Pengecualian `TAK-TERBACA` (satu temuan per sel, `D-057` butir 3): `TAK-TERBACA:${kolom}#${baris 0-based}` (mis. `TAK-TERBACA:k5#2`). Nomor baris selalu angka sesudah tanda `#` terakhir; kode yang menggeser atau membaca kunci (`removeArtRow`, tombol "Sudah dicek") memakai aturan itu. Hanya warning yang bisa ditandai "sudah dicek"; error tidak.

Daftar awal (ditulis oleh Planner dari kepala kolom dan teks formulir; user meninjau isinya sebelum Release). Domain (error): k3 1-7, k4 1-2, k5 0-110, k6 1-4, k7 1-3, k8 1-7, k9 1-8, k10 1-7, k11 1-3, k12 1-2, k13 1-2, k14 1-7, k15 1-3.

| id | per | level | when | expect |
| --- | --- | --- | --- | --- |
| S4-KRT-BARIS-1 | rt | error | - | first(k3 = 1) |
| S4-KRT-TEPAT-1 | rt | error | - | count(k3 = 1) = 1 |
| S4-WAJIB-3-6 | art | error | - | k3, k4, k5, k6 terisi |
| S4-SEKOLAH-ISI | art | error | k5 >= 3 | k7 terisi |
| S4-SEKOLAH-BALITA | art | error | k5 < 3 | k7, k8, k9 kosong |
| S4-JENJANG-IJAZAH-ISI | art | error | k7 in 2,3 | k8, k9 terisi |
| S4-SEKOLAH-SARANA | art | error | k7 = 2 | k10, k11 terisi |
| S4-SEKOLAH-SARANA-KOSONG | art | error | k7 in 1,3 | k10, k11 kosong |
| S4-IJAZAH-JENJANG | art | error | k9 in 1..7 dan k8 terisi | k9 <= k8 |
| S4-KERJA-ISI | art | error | k5 >= 10 | k12 terisi |
| S4-KERJA-ANAK | art | error | k5 < 10 | k12 sampai k15 kosong |
| S4-KERJA-2 | art | error | k12 = 2 | k13, k14, k15 kosong |
| S4-KERJA-1 | art | error | k12 = 1 | k13, k14, k15 terisi |
| S4-JENJANG-UMUR | art | warning | k8 in 4..7 | k5 >= 14 |
| S4-KAWIN-UMUR | art | warning | k5 < 10 | k6 = 1 |

Pertanyaan terbuka untuk user (tidak menghalangi tahap ini): apa yang diisi di kolom (8) dan (9) bila kolom (7) = 1 (tidak atau belum pernah sekolah)? Sampai dijawab, tidak ada aturan untuk kasus itu.

## Rekap keterangan RT

`rekap`: daftar `{ id, label, untuk?, where?: Cond }` (Cond hanya tingkat baris, tanpa `first` dan `count`). Jumlah = baris ART yang cocok `where` (tanpa `where` = semua baris). Baris yang hasilnya tak-dapat-ditentukan karena sel `"?"` tidak dihitung ke jumlah, melainkan dilaporkan terpisah sebagai `tidakPasti` dan tampil "N (+M belum pasti)". Rekap dihitung dari data RT yang sedang dibuka (tidak disimpan) dan tampil setelah hasil scan disimpan serta setiap RT dibuka.

| id | label | where | untuk |
| --- | --- | --- | --- |
| ART-TOTAL | Jumlah anggota rumah tangga | - | - |
| ART-LAKI | Jumlah ART laki-laki | k4 = 1 | - |
| ART-PEREMPUAN | Jumlah ART perempuan | k4 = 2 | - |
| ART-SEKOLAH | Jumlah ART masih sekolah | k7 = 2 | kebutuhan sekolah |
| ART-WANITA-DEWASA | Jumlah ART perempuan umur > 12 tahun | k4 = 2 dan k5 > 12 | wanita dewasa |
| ART-BALITA | Jumlah ART umur < 5 tahun | k5 < 5 | balita |

Kolom `untuk` menandai pemakaian di tahap berikutnya (cek konsistensi komoditas kebutuhan sekolah, wanita dewasa, balita); tahap ini hanya menampilkan angkanya. Catatan: Buku 4 menyebut kebutuhan wanita dewasa diperhatikan untuk perempuan umur 10 tahun ke atas, sedangkan user memilih > 12. Ambang ada di JSON dan mudah diubah.

## Alur layar (panel "Dokumen S")

Pilih tahun dan triwulan, daftar RT (tiap RT menampilkan jumlah error dan warning), tambah RT dengan nomor urut. Buka RT: status penyimpanan (`utama`, `cadangan`, atau `gagal`), tabel ART yang bisa diedit (satu baris per ART, 13 isian angka; suntingan manual tersimpan otomatis), rekap keterangan RT (enam angka), panel temuan (error di atas, warning di bawah dengan tombol "Sudah dicek"). Scan (kamera atau galeri, crop, kirim) tidak langsung menyimpan: hasilnya tampil sebagai draf di tabel (baris lama RT tetap utuh sampai disimpan). Petugas memeriksanya terhadap dokumen dan mengoreksi sel, lalu menekan "Simpan hasil scan"; modal konfirmasi menampilkan jumlah baris, sel belum terbaca, error, dan warning, dengan pilihan "Kembali periksa" dan "Sudah sesuai, simpan". Simpan menggantikan semua baris ART RT itu, mengosongkan tanda "sudah dicek", dan menampilkan rekap. Pindah RT atau triwulan saat draf belum disimpan memunculkan modal untuk membuang draf atau kembali. Bila simpan gagal: banner status dengan tombol unduh RT itu, salin teks JSON, dan simpan ulang; halaman memperingatkan sebelum ditutup. Ekspor dan impor cadangan seluruh RT. Menghapus baris ART jarang dibutuhkan tetapi tersedia; ia menggeser kunci `dicek` agar tidak menempel ke baris lain.

## Pembagian task

T-035 model sel, mesin aturan, dan rekap (murni). T-036 penyimpanan bertingkat RT, ekspor dan impor. T-037 pembaca Gemini untuk kolom (3)-(15). T-038 layar Dokumen S (RT, tabel ART, temuan, rekap, status dan kegagalan simpan) dan PWA. T-039 scan sebagai draf dengan modal konfirmasi simpan. T-040 ekspor dan impor seluruh RT. Urut, karena T-038 sampai T-040 menyentuh berkas yang sama.

## Diserahkan ke builder

Tata letak tabel ART di 390 px (kartu per baris yang bisa dibuka, atau grid), teks pesan aturan yang belum tertulis, dan nama kelas DaisyUI, selama kendala di atas dipenuhi.
