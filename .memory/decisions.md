# Decisions

Append-only. Satu entri per keputusan final, terbaru di paling bawah. Jangan mengedit entri lama; jika keputusan berubah, tambahkan entri baru yang menggantikannya.
Ringkas entri lama secara berkala agar file tetap pendek.
Tambah entri baru tepat sebelum marker DECISIONS_INSERT (komentar HTML di akhir file) dengan `vscode/edit_file` atau `apply_patch`; pertahankan marker. Jangan pakai `write_file`.

Format: `D-nnn | Keputusan | Alasan | Menggantikan (opsional, isi ID D- lama)`
Tanpa tanggal: agent tidak tahu tanggal dan akan mengarangnya. Waktu keputusan dapat dilihat dari riwayat Git. ID baru = nomor `D-` tertinggi di file ini + 1.

---
| D-001 | Tidak memakai CapacitorJS; tetap Pure PWA + Zero Build | CapacitorJS membutuhkan build step native (Android Studio/Xcode) dan tidak bisa dipakai via CDN tanpa native wrapper. Akses kamera cukup via `getUserMedia` + ZXing-js/Barcode Detection API di Chrome Android. Deploy tetap di GitHub Pages sebagai static site. | — |

<!-- DECISIONS_INSERT -->
