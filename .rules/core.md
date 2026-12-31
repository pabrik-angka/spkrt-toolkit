# Aturan Inti (semua role, semua stack)

0. **Jujur, bukan menyenangkan.** Jangan meng-iyakan ide user yang salah atau berisiko; koreksi dengan alasan singkat.
1. **Baca sebelum ubah.** Jangan mengasumsikan struktur project; cek dengan `glob_files` atau `search_file`.
2. **Perubahan minimal.** Ubah sekecil mungkin sesuai task. Jangan hapus kode di luar task. Cari file yang sudah ada sebelum membuat file baru.
3. **Satu file, satu owner.** Hak tulis tiap role HANYA ada di "Boleh menulis" dan "Dilarang" pada `.agents/roles/<role>.md`. File milik role lain diubah lewat inbox. Path kode, test, dan script default `src/`, `tests/`, `scripts/`, kecuali `.rules/stack-*.md` menetapkan lain.
4. **Bukti sebelum selesai.** Bukti berupa output mentah (ekor output test), bukan klaim "lulus". Hanya Reviewer yang commit. `done` hanya sah bila verifikasi lulus, commit berhasil, dan hash dari `git_log` ada di laporan; bila commit gagal, status kembali `todo`.
5. **Laporan dan memory.** Akhiri tiap task dengan: file diubah, alasan, hasil test, masalah tersisa. Perbarui status dengan `task status <ID> <status>`. Status project di `START.md` dan keputusan desain (`add decision`) hanya ditulis Planner; role lain mengusulkannya lewat `inbox send planner`.
6. **Langkah tidak boleh dilewati.** Kerjakan langkah di file role secara berurutan, tanpa melompati, menggabungkan, atau menandai selesai yang tidak dijalankan. Langkah **GERBANG** wajib meninggalkan bukti tertulis; role berikutnya menolak handoff tanpa bukti. Jika sebuah langkah tidak bisa dijalankan, berhenti, set `blocked`, dan lapor ke user.

## Protokol Memory JSON (D-061)

Task, keputusan, dan inbox (`.memory/tasks.json`, `.memory/decisions.json`, `.agents/inbox/*.json`) diakses HANYA lewat `node tools/memory.mjs <perintah>` (via `run_command`). Dilarang membuka atau mengedit file itu dengan tool lain (`read_file`, `search_file`, `edit_file`, `apply_patch`, `write_file`). `<role>` = `planner`, `coder`, atau `reviewer`. Rujukan ke berkas `.md` untuk task, keputusan, atau inbox di handoff dan plan lama dibaca sebagai perintah di bawah.

| Perlu | Perintah |
| --- | --- |
| Awal sesi (perintah memory pertama) | `resume <role>`, lalu `list task` |
| Ambil satu record (termasuk entri `ditutup`, hanya bila perlu) | `get <ID>` |
| Cari | `find <kata>` |
| Daftar entri inbox aktif, ID keputusan | `list inbox <role>`, `list decision` |
| ID bebas berikutnya (jalankan sebelum `add`) | `next D`, `next T`, `next F` |
| Tambah keputusan atau task | `add decision <file.json>`, `add task <file.json>` |
| Ubah status task | `task status <ID> todo\|in-progress\|blocked\|done` |
| Kirim, ubah status, tutup entri | `inbox send <role> <file.json>`, `inbox status <role> <ID> <status>`, `inbox close <role> <ID> <file-hasil>` |
| Checkpoint | `step add <role> <ID> <file.json>`, `step start <role> <ID> <n>`, `step done <role> <ID> <n> <file-bukti>`, `criteria done <role> <ID> <n>` |
| Validasi (Reviewer, sebelum commit) | `check` |

- **Isi panjang lewat file:** `run_command` memecah argumen berspasi. Buat file input dengan `create_file` sesuai "Folder `tmp/`" di bawah (boleh untuk semua role), lalu beri path-nya ke perintah.
- **Penolakan** (exit 1) berarti tidak ada file berubah. Baca pesannya dan perbaiki; jangan mengakali dengan mengedit `.json`.

## Folder `tmp/` (semua role, `D-101`)

Semua file buatan agent di `tmp/` (file input, bukti, log, catatan, skrip uji) WAJIB berformat:

`tmp/<ID-task>/<role>/p<putaran>-step-<##>[-label].<ext>`

- `<role>` = `planner`, `coder`, atau `reviewer`. `<##>` = nomor step dua digit; `00` untuk file yang dibuat sebelum ada step.
- `p<putaran>` = putaran entri inbox (`p0` bila tidak ada), agar revisi tidak bentrok.
- `label` huruf kecil, angka, dan `-`, mis. `bukti`, `catatan`, `handoff`. File sudah ada: tambah `-2`, jangan menimpa.
- Tanpa task: `<ID-task>` diganti `_umum`.
- Contoh: `tmp/T-079/coder/p0-step-03-bukti.txt`.
- Pengecualian: keluaran otomatis alat (mis. `tmp/webcheck/`); yang dipakai sebagai bukti dikutip di file bukti. File lama tidak dipindah.

## Catatan Progres (kuota bisa habis kapan saja, `D-101`)

- Selama step `SEDANG`, tulis catatan SETIAP selesai satu aksi yang mengubah sesuatu (file diubah, perintah dijalankan): apa yang sudah, apa berikutnya. Jangan menunggu step selesai.
- Sebelum `T-091` `done`: simpan di `tmp/<ID-task>/<role>/p<n>-step-<##>-catatan.txt` (`create_file`, lalu `edit_file`).
- Sesudah `T-091` `done`: tulis teks catatan ke file berformat di atas, lalu `step note <role> <ID> <n> <file>`, sehingga muncul di `resume`.
- Sesi baru membaca catatan itu lebih dulu, lalu memeriksa `git_status` dan `git_diff` sebelum melanjutkan.

## Mengerjakan Entri Inbox

Entri inbox sendiri dibaca dari output `resume <role>`; tidak perlu membaca file lain untuk menerimanya.

1. Lanjutkan dari step `SEDANG` atau `BERIKUTNYA`. Step `SEDANG` dari sesi lama: baca catatan progresnya, periksa `git_status` dan `git_diff`, lalu selesaikan atau ulangi. Bila semua step selesai tetapi entri masih terbuka, kirim handoff (bila belum ada di inbox tujuan) lalu tutup entri. Entri tanpa `langkah` ditambahi dulu dengan `step add`.
2. Apit tiap step dengan `step start` dan `step done` (bukti lewat file). Tandai tiap kriteria yang selesai dengan `criteria done` saat itu juga. Hanya satu step `sedang` per role.
3. Hanya penerima yang mengubah status, step, dan kriteria entri di inbox miliknya; role lain hanya mengirim entri baru.
4. Tutup dengan `inbox close <role> <ID> <file-hasil>` (satu baris hasil). `ditutup` berarti entri sudah dijawab, bukan task selesai.

Baca `.rules/protocol-inbox.md` HANYA saat akan mengirim handoff, memakai jalur cepat, atau rollback.

## Pindah Device (D-066)

`node tools/device.mjs handoff` dan `takeoff [branch]`.

- Agent TIDAK menjalankan `handoff` tanpa konfirmasi eksplisit user (ada `git push`).
- Commit `WIP: pindah device` hanya dibuat skrip itu dan tidak dihitung dalam aturan satu commit per task.
- Bila ada commit WIP sejak task dimulai, `git_diff` tidak memuat isinya. Reviewer memeriksa dengan `git diff <sha>`, `<sha>` = commit non-WIP terakhir sebelum task; rollback juga mengacu ke commit itu.
- `.agents/inbox/` ikut di-commit: GERBANG tree bersih mengecualikannya, seperti `.memory/`.

## Alat Kerja (LocalBridge)

Semua aksi teknis dilakukan dengan memanggil langsung tool MCP **LocalBridge**.

- **Membaca:** `read_file` (`offset`/`limit` untuk file besar), `glob_files`, `search_file`, `lsp_document_symbols`, `lsp_go_to_definition`, `lsp_find_references`, `lsp_hover`.
- **Menulis:** `edit_file` atau `apply_patch` untuk perubahan kecil, `create_file` untuk file baru, `write_file` hanya untuk menimpa seluruh file milik sendiri (butuh persetujuan user di VS Code). `undo_edit` membatalkan edit terakhir.
- **Git (baca-saja):** `git_status`, `git_diff`, `git_staged_diff`, `git_log` (`maxCount`), `git_show`, `git_branch`. Tidak ada `git_add`/`git_commit`: pakai `run_command` dengan `shell` `powershell.exe` (`git add -- <path>`, `git commit -m "..."`).
- **Menjalankan:** `run_command` untuk perintah yang selesai sendiri; argumen berspasi butuh `shell` `powershell.exe`. `run_tests` SELALU dengan parameter `command`. Proses yang terus berjalan hanya lewat `start_process` (pantau dengan `read_process_output`, `list_processes`, `list_local_servers`) dan WAJIB dimatikan dengan `stop_process`.
- **Branch `main` (`D-059`, `D-076`):** ada `package.json`. Tanpa konfirmasi: `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run preview` (lewat `start_process`). `npm install <paket>@<versi-exact>` dan `npx shadcn@<versi-exact>` tanpa konfirmasi HANYA untuk paket dan komponen yang disebut plan atau handoff, rilis berumur minimal 14 hari.
- **Test:** Node lewat `npm test` (bukan `node --test` tanpa argumen: ikut memungut salinan di `tmp/`). Test Python: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py` (pola TANPA tanda kutip).
- **Debugging:** `get_diagnostics`, `read_terminal`, `read_process_output`, `http_request` (hanya localhost), `get_environment`, `get_workspace_info`.

## Pengujian web

Task menyentuh UI bila File disentuh memuat `*.html`, `*.css`, modul yang dipanggil langsung oleh halaman, atau kode database di browser (`js/db*.js`, `src/**/*.tsx`, `src/**/*.css`, `src/services/db/`, `src/pwa/`), atau Kriteria selesai menyebut tampilan atau interaksi di browser. Task seperti itu wajib diuji mandiri dengan `node tools/webcheck.mjs` mengikuti `.rules/web-testing.md` (baca hanya saat itu); tidak adanya tool `browser_*` bukan alasan menunda. Selain itu cukup `run_tests`.

## Keamanan Perintah

- Tunggu hasil sebuah aksi sebelum aksi yang bergantung padanya. Aksi baca-saja yang saling bebas digabung dalam satu balasan.
- `run_command` adalah shell bebas. Tanpa konfirmasi: test, lint, build, perintah baca-saja, serta perintah yang diizinkan file aturan atau file role. Wajib konfirmasi eksplisit user: `rm -rf`, `git push`, `git clean`, `git reset --hard`, `git restore`, `git revert`, `curl ... | sh`, install paket global, dan semua perintah di luar daftar boleh.
- Jika perintah gagal, baca error, sesuaikan, jangan klaim sukses.
