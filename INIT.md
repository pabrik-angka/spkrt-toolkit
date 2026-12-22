# INIT - Inisialisasi Project dari Template

Dibaca oleh agent saat user meminta: "Inisialisasi project dari template".
Jalankan langkah berurutan; tunggu hasil tiap aksi sebelum aksi yang bergantung padanya. Semua aksi teknis lewat tool MCP LocalBridge (lihat "Alat Kerja" di `.rules/core.md`). Jangan melewati konfirmasi user.

## Langkah

1. **Cek workspace.** Jalankan `get_workspace_info` dan `glob_files`. Abaikan file template yang baru disalin (`INIT.md`, `README.md`, `START.md`, `VERSION`, `.gitignore`, `.agents/`, `.memory/`, `.rules/`). Jika ada file project lain di luar itu, beri tahu user dan pastikan apakah ini *existing project* atau folder kotor yang tidak sengaja tercampur sebelum melanjutkan.
2. **Tanyakan ke user (satu pesan, semua sekaligus):**
   - Nama project
   - Tujuan project (1-2 kalimat)
   - Stack (mis. R, Laravel, Node, lainnya)
   - Model AI yang dipakai per role (opsional)
3. **Rapikan stack.** Template sudah disalin user ke root project (lihat README), jadi JANGAN menyalin apa pun. Hapus `.rules/stack-*.md` yang TIDAK sesuai stack dengan `delete_file`, satu file per panggilan. Jika tidak ada yang sesuai, hapus semuanya. Jangan menghapus file lain.
4. **Isi placeholder** di `START.md`: `{{PROJECT_NAME}}`, `{{PROJECT_GOAL}}`, `{{STACK}}`, `{{STATUS}}`, `{{STACK_RULES}}` (nama file `stack-*.md` yang dipertahankan pada langkah 3, mis. `.rules/stack-r.md`; tulis "tidak ada" jika tidak ada). Isi juga `.memory/project.md`, termasuk `{{AI_MODELS}}` (tulis "belum ditentukan" jika user tidak menjawab).
5. **Catat versi template** di `START.md` (komentar di bagian atas) dari file `VERSION`.
6. **Safety.** Git wajib: tanpa repo Git tidak ada rollback. LocalBridge tidak punya tool git untuk menulis, jadi `git init`, `git add`, dan `git commit` dijalankan lewat `run_command`. Jika belum repo Git, minta persetujuan user untuk `git init`; jika user menolak, hentikan inisialisasi dan jelaskan alasannya. Pastikan `.gitignore` memuat minimal: `.agents/inbox/`, `.env`, `.env.*`, `!.env.example`. Jika project sudah punya `.gitignore` sendiri (template tidak menimpanya), tambahkan hanya baris yang belum ada dengan `apply_patch`; jangan menimpa. `.memory/` JANGAN di-ignore. Lalu commit awal; `.agents/inbox/` tidak ikut ter-commit karena di-gitignore.
7. **Verifikasi.** Jalankan `glob_files`, pastikan tidak ada `{{` tersisa dengan `search_file` pada `START.md` dan `.memory/` saja. Jangan cari di `INIT.md` dan `README.md`, karena keduanya memang memuat teks itu. Pastikan juga marker `INDEX_INSERT` masih ada di `.memory/index.md` (hasilnya tepat satu) dan `node tools/memory.mjs check` lulus.
8. **Laporan** ke user: file yang dibuat, stack yang dipilih, langkah berikutnya.

## Catatan

- `.memory/decisions.json` dan `.memory/tasks.json` project baru tidak boleh berisi entri dari project lain. Keduanya tidak perlu dibuat manual: `tools/memory.mjs` (wajib ada di project) membuatnya saat record pertama ditambahkan, dan JSON tidak memakai marker. `.memory/index.md` tetap memuat baris bawaan; tambah baris hanya untuk file yang benar-benar dibuat. JANGAN menghapus marker `INDEX_INSERT`.
- Jika ada keraguan tentang stack atau tujuan, tanya user; jangan mengasumsikan.
