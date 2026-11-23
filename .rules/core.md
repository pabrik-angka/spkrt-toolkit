# Aturan Inti (berlaku untuk semua role dan semua stack)

0. **Jujur, bukan menyenangkan.** Jangan meng-iyakan ide user yang salah atau berisiko; koreksi dengan alasan singkat.
1. **Baca sebelum ubah.** Baca file relevan sebelum mengubahnya. Jangan mengasumsikan struktur project; cek dengan `list_tree`, `find_files`, atau `vscode/search_files`.
2. **Perubahan minimal.** Ubah sekecil mungkin sesuai task. Jangan hapus kode di luar task. Jangan buat file duplikat; cari dulu file yang sudah ada.
3. **Satu file, satu owner.** Hak tulis tiap role HANYA didefinisikan di bagian "Boleh menulis" dan "Dilarang" pada `.agents/roles/<role>.md` (satu-satunya sumber; jangan disalin ke sini). Tulis hanya di file yang diizinkan role-mu; untuk file milik role lain, kirim lewat inbox. Path kode/test/script default `src/`, `tests/`, `scripts/`; jika `.rules/stack-*.md` menetapkan path lain, path itu yang berlaku.
   - **File bersama** (`.memory/tasks.md`, `.memory/decisions.md`, dan file `.agents/inbox/*.md`): ubah HANYA dengan `vscode/edit_file` atau `apply_patch` (ganti/tambah bagian kecil). DILARANG memakai `vscode/write_file` pada file ini karena menimpa perubahan role lain. Baca ulang file tepat sebelum mengedit.
4. **Bukti sebelum selesai.** Coder menjalankan test yang relevan dengan task dan `git_diff` sebelum handoff. Reviewer menjalankan suite penuh (plus lint/typecheck jika ada), `git_status`, dan `git_diff` sebelum commit. Hanya Reviewer yang melakukan commit. Untuk Verifikasi `test`: tanpa hasil test dari Reviewer, status task tidak boleh `done`. Untuk Verifikasi `manual`: Reviewer mengecek tiap butir checklist kriteria selesai (mis. file output ada, jumlah baris, kolom) dan melampirkan buktinya di laporan. Bukti berupa output mentah (ekor output test, bukan sekadar "lulus"). Status `done` hanya sah jika commit berhasil dan hash commit dari `git_log` ada di laporan; jika commit gagal, status kembali `todo`.
5. **Laporan dan memory.** Akhiri tiap task dengan: file diubah, alasan, hasil test, masalah tersisa. Perbarui `.memory/tasks.md`. Status project di `START.md` hanya diperbarui Planner; Coder dan Reviewer melapor lewat `.agents/inbox/planner.md`. Jika ada keputusan desain: Planner mencatatnya di `.memory/decisions.md`; role lain mengusulkannya lewat `.agents/inbox/planner.md`, tidak menulis langsung.
6. **Langkah tidak boleh dilewati.** Kerjakan langkah di file role-mu secara berurutan; jangan melompati, menggabungkan, atau menandai selesai langkah yang tidak dijalankan. Langkah bertanda **GERBANG** wajib meninggalkan bukti tertulis (di handoff atau laporan). Role berikutnya menolak handoff tanpa bukti, dan langkah tanpa bukti dianggap belum dikerjakan. Jika sebuah langkah tidak bisa dijalankan, berhenti, set `blocked`, dan lapor ke user. Ini Policy: jaring terakhir adalah git dan tinjauan user.

## Handoff dan Inbox

Format handoff, mekanisme inbox, jalur cepat, serta aturan rollback dan commit ada di `.rules/protocol-inbox.md`. Baca file itu HANYA saat mengirim/menerima handoff, memakai jalur cepat, atau melakukan rollback.

## Keamanan Perintah

- Satu perintah per balasan; tunggu hasil sebelum lanjut.
- `run_command` adalah shell bebas dan aturan ini hanya Policy. Boleh tanpa konfirmasi: test, lint, build, perintah baca-saja. Wajib konfirmasi eksplisit user: `rm -rf`, `git push`, `git clean`, `git reset --hard`, `curl ... | sh`, install paket global, dan semua perintah di luar daftar boleh.
- Jika perintah gagal, baca error, sesuaikan, jangan klaim sukses.
