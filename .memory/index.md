# Index Memory

Satu baris per file di `.memory/` dan `.docs/`. HANYA deskripsi; jangan menyalin isi file. Maks ~40 baris, dan kelompokkan per folder jika lewat. Tanpa tanggal.

Pemilik: Planner (role lain mengusulkan lewat `inbox send planner`). Setelah menambah atau menghapus file di `.memory/` atau `.docs/`, tambah atau hapus barisnya tepat sebelum marker INDEX_INSERT (komentar HTML di akhir tabel), pertahankan marker, lalu cocokkan dengan `glob_files`. Jangan pakai `write_file`.

Cara pakai: baca tabel ini, lalu buka HANYA file yang kolom "Baca saat"-nya cocok dengan task. `.memory/tasks.json` dibaca tiap sesi lewat `START.md` (perintah `list task`). File `.docs/refs/<lib>.md` dibaca hanya jika disebut di handoff; Planner menambah satu baris per file saat membuatnya.

| File | Isi | Baca saat |
| --- | --- | --- |
| `.memory/project.md` | nama, tujuan, stack (D-059), batasan project | butuh detail tujuan atau stack |
| `.memory/architecture.md` | struktur sistem dan komponen, termasuk target migrasi | task menyentuh struktur sistem |
| `.memory/decisions.json` | keputusan desain final beserta alasan (baca lewat `tools/memory.mjs`: `get`, `find`) | sebelum mengusulkan perubahan desain |
| `.memory/PRODUCT.md` | pengguna, tujuan, kendala, dan prinsip produk SPKRT Toolkit | task UI atau perubahan fitur yang menyentuh kebutuhan petugas |
| `.memory/DESIGN.md` | arah visual final (`D-074`) `ui-ux-pro-max` (theme Sky, Montserrat heading lokal, token kontras) untuk `shadcn/ui`; dijaga `impeccable` | task UI, PWA, atau tampilan |
| `.docs/refs/migrasi-vite-catatan.md` | catatan review T-050 (worker literal, pindaian Tailwind, token focus, gerbang tree bersih) | menulis handoff T-051 atau T-053 |
<!-- INDEX_INSERT -->
