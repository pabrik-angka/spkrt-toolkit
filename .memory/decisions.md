# Decisions

Append-only. Satu entri per keputusan final, terbaru di paling bawah. Jangan mengedit entri lama; jika keputusan berubah, tambahkan entri baru yang menggantikannya.
Ringkas entri lama secara berkala agar file tetap pendek.
Tambah entri baru tepat sebelum marker DECISIONS_INSERT (komentar HTML di akhir file) dengan `vscode/edit_file` atau `apply_patch`; pertahankan marker. Jangan pakai `write_file`.

Format: `D-nnn | Keputusan | Alasan | Menggantikan (opsional, isi ID D- lama)`
Tanpa tanggal: agent tidak tahu tanggal dan akan mengarangnya. Waktu keputusan dapat dilihat dari riwayat Git. ID baru = nomor `D-` tertinggi di file ini + 1.

---
| D-001 | Tidak memakai CapacitorJS; tetap Pure PWA + Zero Build | CapacitorJS membutuhkan build step native (Android Studio/Xcode) dan tidak bisa dipakai via CDN tanpa native wrapper. Akses kamera cukup via `getUserMedia` + ZXing-js/Barcode Detection API di Chrome Android. Deploy tetap di GitHub Pages sebagai static site. | — |
| D-002 | Menggunakan SQLite (sql.js) + FTS5 untuk Database Client-Side | Data master (~41k baris hierarki/kualitas) murni pencarian/lookup, bukan analitik. Ukuran bundle sql.js ~1.5MB cocok untuk browser/PWA, mendukung FTS5 untuk fuzzy/full-text search, dan mudah disimpan di IndexedDB/Cache API. | — |
| D-003 | Strategi Pemetaan Kode ke Halaman Menggunakan Script Parser Otomatis | Mapping manual 41k entri tidak realistis. Pemetaan hal_lk dan hal_s diekstrak secara otomatis dari PDF kuesioner (VPKRT27-LK dan VPKRT27-S) menggunakan script parser (Python), lalu digabungkan dengan master Excel menjadi file SQLite offline. | — |

| D-004 | Migrasi DB engine dari `sql.js` ke `@sqlite.org/sqlite-wasm` (official SQLite WASM build) + strategi hybrid loading | `sql.js` memuat seluruh DB ke WASM heap setiap sesi; `sqlite-wasm` mendukung OPFS sehingga DB persisten di filesystem virtual browser tanpa re-download. Hybrid loading: `hierarchy.json` (KELOMPOK/SUBKELOMPOK/KELAS saja, ~50–200 KB) dimuat instan saat app buka untuk drill-down awal; SQLite dimuat lazy di background untuk FTS5 search dan query KOMODITAS penuh. FTS5 juga diindeks pada kolom `kode_kom` (selain `nama`) dan ditambahkan composite index untuk drill-down query bertingkat. | D-002 |

<!-- DECISIONS_INSERT -->
