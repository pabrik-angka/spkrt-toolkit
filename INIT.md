# INIT - Inisialisasi Project dari Template

Dibaca oleh agent saat user meminta: "Inisialisasi project dari template".
Jalankan langkah berurutan, satu perintah per balasan. Jangan melewati konfirmasi user.

## Langkah

1. **Cek workspace.** Jalankan `get_workspace_info` dan `list_tree`. Abaikan file template yang baru disalin (`INIT.md`, `README.md`, `START.md`, `VERSION`, `.gitignore`, `.agents/`, `.memory/`, `.rules/`). Jika ada file project lain di luar itu, beri tahu user dan pastikan apakah ini *existing project* atau folder kotor yang tidak sengaja tercampur sebelum melanjutkan.
2. **Tanyakan ke user (satu pesan, semua sekaligus):**
   - Nama project
   - Tujuan project (1-2 kalimat)
   - Stack (mis. R, Laravel, Node, lainnya)
   - Model AI yang dipakai per role (opsional)
3. **Rapikan stack.** Template sudah disalin user ke root project (lihat README), jadi JANGAN menyalin apa pun. Hapus `.rules/stack-*.md` yang TIDAK sesuai stack dengan `delete_file`, satu file per panggilan. Jika tidak ada yang sesuai, hapus semuanya. Jangan menghapus file lain.
4. **Isi placeholder** di `START.md`: `{{PROJECT_NAME}}`, `{{PROJECT_GOAL}}`, `{{STACK}}`, `{{STATUS}}`, `{{STACK_RULES}}` (nama file `stack-*.md` yang dipertahankan pada langkah 3, mis. `.rules/stack-r.md`; tulis "tidak ada" jika tidak ada). Isi juga `.memory/project.md`, termasuk `{{AI_MODELS}}` (tulis "belum ditentukan" jika user tidak menjawab).
5. **Catat versi template** di `START.md` (komentar di bagian atas) dari file `VERSION`.
6. **Safety.** Git wajib: tanpa repo Git tidak ada rollback. Jika belum repo Git, minta persetujuan user untuk `git init`; jika user menolak, hentikan inisialisasi dan jelaskan alasannya. Pastikan `.gitignore` memuat minimal: `.agents/inbox/`, `.env`, `.env.*`, `!.env.example`. Jika project sudah punya `.gitignore` sendiri (template tidak menimpanya), tambahkan hanya baris yang belum ada dengan `apply_patch`; jangan menimpa. `.memory/` JANGAN di-ignore. Lalu commit awal; `.agents/inbox/` tidak ikut ter-commit karena di-gitignore.
7. **Verifikasi.** Jalankan `list_tree`, pastikan tidak ada `{{` tersisa dengan `vscode/search_files` pada `START.md` dan `.memory/` saja. Jangan cari di `INIT.md` dan `README.md`, karena keduanya memang memuat teks itu. Pastikan juga marker `TASKS_INSERT`, `ARSIP_INSERT`, `DECISIONS_INSERT`, dan `INDEX_INSERT` masih ada di `.memory/` (cari per nama, hasilnya harus tepat satu per marker).
8. **Laporan** ke user: file yang dibuat, stack yang dipilih, langkah berikutnya.

## Catatan

- `.memory/decisions.md` dan `.memory/tasks.md` project baru tidak boleh berisi entri dari project lain (hanya header, tabel, dan marker). `.memory/index.md` tetap memuat baris bawaan; tambah baris hanya untuk file yang benar-benar dibuat. JANGAN menghapus marker `*_INSERT` di file mana pun.
- Jika ada keraguan tentang stack atau tujuan, tanya user; jangan mengasumsikan.
