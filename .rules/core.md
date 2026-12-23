# Aturan Inti (berlaku untuk semua role dan semua stack)

0. **Jujur, bukan menyenangkan.** Jangan meng-iyakan ide user yang salah atau berisiko; koreksi dengan alasan singkat.
1. **Baca sebelum ubah.** Baca file relevan sebelum mengubahnya. Jangan mengasumsikan struktur project; cek dengan `glob_files` atau `search_file`.
2. **Perubahan minimal.** Ubah sekecil mungkin sesuai task. Jangan hapus kode di luar task. Jangan buat file duplikat; cari dulu file yang sudah ada.
3. **Satu file, satu owner.** Hak tulis tiap role HANYA didefinisikan di bagian "Boleh menulis" dan "Dilarang" pada `.agents/roles/<role>.md` (satu-satunya sumber; jangan disalin ke sini). Tulis hanya di file yang diizinkan role-mu; untuk file milik role lain, kirim lewat inbox. Path kode/test/script default `src/`, `tests/`, `scripts/`; jika `.rules/stack-*.md` menetapkan path lain, path itu yang berlaku. Di branch `migrasi-vite` (`D-059`), path tambahan untuk Coder ada di `.agents/roles/coder.md`.
   - **File bersama** (`.memory/tasks.json`, `.memory/decisions.json`, dan file `.agents/inbox/*.json`): akses HANYA lewat `node tools/memory.mjs` (lihat bagian Protokol Memory JSON). DILARANG membuka atau mengedit file `.json` ini langsung (`read_file`, `search_file`, `edit_file`, `apply_patch`, `write_file`).
4. **Bukti sebelum selesai.** Coder menjalankan test yang relevan dengan task dan `git_diff` sebelum handoff. Reviewer menjalankan suite penuh (plus lint/typecheck jika ada), `git_status`, dan `git_diff` sebelum commit. Hanya Reviewer yang melakukan commit. Untuk Verifikasi `test`: tanpa hasil test dari Reviewer, status task tidak boleh `done`. Untuk Verifikasi `manual`: Reviewer mengecek tiap butir checklist kriteria selesai (mis. file output ada, jumlah baris, kolom) dan melampirkan buktinya di laporan. Bukti berupa output mentah (ekor output test, bukan sekadar "lulus"). Status `done` hanya sah jika commit berhasil dan hash commit dari `git_log` ada di laporan; jika commit gagal, status kembali `todo`.
5. **Laporan dan memory.** Akhiri tiap task dengan: file diubah, alasan, hasil test, masalah tersisa. Perbarui status task dengan `task status <ID> <status>`. Status project di `START.md` hanya diperbarui Planner; Coder dan Reviewer melapor lewat `inbox send planner`. Jika ada keputusan desain: Planner mencatatnya dengan `add decision`; role lain mengusulkannya lewat `inbox send planner`, tidak menulis langsung.
6. **Langkah tidak boleh dilewati.** Kerjakan langkah di file role-mu secara berurutan; jangan melompati, menggabungkan, atau menandai selesai langkah yang tidak dijalankan. Langkah bertanda **GERBANG** wajib meninggalkan bukti tertulis (di handoff atau laporan). Role berikutnya menolak handoff tanpa bukti, dan langkah tanpa bukti dianggap belum dikerjakan. Jika sebuah langkah tidak bisa dijalankan, berhenti, set `blocked`, dan lapor ke user. Ini Policy: jaring terakhir adalah git dan tinjauan user.

## Protokol Memory JSON (D-061)

Semua task, keputusan, dan inbox diakses lewat `node tools/memory.mjs <perintah>` (via `run_command`). `<role>` = `planner`, `coder`, atau `reviewer`. Rujukan ke berkas `.md` untuk task, keputusan, atau inbox di handoff dan plan lama dibaca sebagai perintah di bawah.

| Perlu | Perintah |
| --- | --- |
| Awal sesi (WAJIB pertama) | `resume <role>`, lalu `list task` |
| Ambil satu record | `get <ID>` (mis. `get D-061`) |
| Cari | `find <kata>` |
| Daftar entri inbox aktif | `list inbox <role>` |
| Daftar ID keputusan | `list decision` |
| ID bebas berikutnya (termasuk yang `done`/`ditutup`) | `next D`, `next T`, `next F`; jalankan sebelum `add decision` atau `add task` |
| Tambah keputusan atau task | `add decision <file.json>`, `add task <file.json>` |
| Ubah status task | `task status <ID> todo\|in-progress\|blocked\|done` |
| Kirim, ubah status, tutup entri | `inbox send <role> <file.json>`, `inbox status <role> <ID> <status>`, `inbox close <role> <ID> <file-hasil>` |
| Checkpoint | `step add <role> <ID> <file.json>`, `step start <role> <ID> <n>`, `step done <role> <ID> <n> <file-bukti>`, `criteria done <role> <ID> <n>` |
| Validasi (Reviewer, sebelum commit) | `check` |

- **Isi panjang lewat file:** `run_command` memecah argumen berspasi. Buat file input di `tmp/` dengan `create_file` (nama unik tanpa spasi, boleh untuk semua role), lalu beri path-nya ke perintah.
- **Checkpoint:** `step start` sebelum mengerjakan step, `step done` beserta bukti sesudahnya.
- **Penolakan** (exit 1) berarti tidak ada file berubah. Baca pesannya dan perbaiki; jangan mengakali dengan mengedit `.json`.

## Pindah Device (D-066)

Berlaku sesudah T-063 done. `node tools/device.mjs handoff` dan `takeoff [branch]`.

- Agent TIDAK menjalankan `handoff` tanpa konfirmasi eksplisit user (ada `git push`).
- Commit `WIP: pindah device` hanya dibuat skrip itu dan tidak dihitung dalam aturan satu commit per task.
- Bila ada commit WIP sejak task dimulai, `git_diff` tidak memuat isinya. Reviewer memeriksa dengan `git diff <sha>`, `<sha>` = commit non-WIP terakhir sebelum task; rollback juga mengacu ke commit itu (tetap wajib konfirmasi user).
- `.agents/inbox/` ikut di-commit: GERBANG tree bersih mengecualikannya, seperti `.memory/`.

## Handoff dan Inbox

Format handoff, mekanisme inbox, jalur cepat, serta aturan rollback dan commit ada di `.rules/protocol-inbox.md`. Baca file itu HANYA saat mengirim/menerima handoff, memakai jalur cepat, atau melakukan rollback.

**Membaca inbox sendiri (hemat token):** jalankan `node tools/memory.mjs resume <role>`; ia hanya mencetak entri yang sedang atau akan dikerjakan. Entri `ditutup` dibaca HANYA jika benar-benar perlu, lewat `get <ID>` atau `find <kata>`.

## Alat Kerja (LocalBridge)

Semua aksi teknis dilakukan dengan memanggil langsung tool MCP **LocalBridge**. Tidak ada lagi blok perintah `snapgentV3`. Ini satu-satunya sumber pemetaan alat; role lain merujuk ke sini.

- **Membaca:** `read_file` (pakai `offset` dan `limit` untuk file besar), `glob_files` (daftar/cari file), `search_file` (cari isi), `lsp_document_symbols` (outline file besar), `lsp_go_to_definition`, `lsp_find_references`, `lsp_hover`.
- **Menulis:** `edit_file` atau `apply_patch` untuk perubahan kecil, `create_file` untuk file baru, `write_file` hanya untuk menimpa seluruh file milik sendiri (butuh persetujuan user di VS Code). `undo_edit` membatalkan edit terakhir LocalBridge.
- **Git (baca-saja):** `git_status`, `git_diff`, `git_staged_diff`, `git_log` (parameter `maxCount`), `git_show`, `git_branch`. LocalBridge TIDAK punya `git_add` atau `git_commit`: lakukan lewat `run_command` dengan `shell` `powershell.exe` (`git add -- <path>`, `git commit -m "..."`; shell itu wajib agar pesan commit berspasi tidak terpecah).
- **Branch `migrasi-vite` (`D-059`):** project punya `package.json`. Perintah baku tanpa konfirmasi: `npm ci`, `npm run typecheck` (sesudah Task 2b), `npm test`, `npm run build`, `npm run preview` (lewat `start_process`). `npm install <paket>@<versi-exact>` dan `npx shadcn@<versi-exact>` boleh tanpa konfirmasi HANYA untuk paket dan komponen yang disebut plan atau handoff, rilis berumur minimal 14 hari; selain itu minta konfirmasi user. Keterangan "tidak punya `package.json`" di bawah hanya berlaku untuk `main`.
- **Menjalankan:** `run_tests` untuk test, SELALU dengan parameter `command`. Tanpa itu ia menjalankan `npm test` dan gagal karena project ini tidak punya `package.json`. Perintah baku: Node `node --test` (tanpa argumen; `node --test tests/` gagal di Node 22 karena folder dianggap file) dan Python `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py` (pola TANPA tanda kutip). `run_command` untuk perintah yang selesai sendiri (lint, build, script proyek; tidak ada `run_project_script`). `run_command` memecah argumen berspasi walau dikutip, jadi untuk perintah dengan argumen berspasi (mis. pesan commit) set parameter `shell` ke `powershell.exe`. Proses yang terus berjalan (server lokal) hanya lewat `start_process`, dipantau dengan `read_process_output`, `list_processes`, `list_local_servers`, dan WAJIB dimatikan dengan `stop_process` sebelum selesai.
- **Debugging:** `get_diagnostics` (error/warning language service), `read_terminal`, `read_process_output`, `http_request` (hanya ke localhost), `get_environment`, `get_workspace_info`.
- **Pengujian web:** jalur utama (mandiri lewat `run_command`, tanpa butuh `browser_*` MCP) adalah runner `node tools/webcheck.mjs` dengan 3 mode: `spike` (harness `tests/browser/spike_db.html`), `check <path-atau-url>` (inspeksi cepat halaman lokal atau URL `http`/`https`, mendukung `--click`, `--fill`, `--wait-for`, `--wait-text`, `--reload-offline`), dan `run <skenario.mjs>` (skenario E2E UI/PWA). Runner menyalakan dan mematikan servernya sendiri, jadi `start_process` dan `list_local_servers` tidak diperlukan. Tool `browser_*` MCP hanya bersifat opsional jika tersedia di sesi. Prosedur baku ada di `.rules/web-testing.md`; baca file itu HANYA saat task menyentuh UI, PWA, halaman web, atau `http`/`https`. Task menyentuh UI jika File disentuh di handoff memuat `*.html`, `*.css`, modul JS yang dipanggil langsung oleh halaman (mis. `js/app.js`), atau `js/db*.js` (worker dan OPFS tidak bisa diuji di Node), atau Kriteria selesai menyebut tampilan atau interaksi di browser. Selain itu (logika murni, skrip data) cukup `run_tests`.

## Keamanan Perintah

- Tunggu hasil sebuah aksi sebelum aksi lain yang bergantung padanya. Aksi baca-saja yang saling bebas boleh digabung dalam satu balasan. Panggilan `browser_*` berurutan dalam satu sesi uji web boleh dirantai.
- `run_command` adalah shell bebas dan aturan ini hanya Policy. Boleh tanpa konfirmasi: test, lint, build, perintah baca-saja. Wajib konfirmasi eksplisit user: `rm -rf`, `git push`, `git clean`, `git reset --hard`, `curl ... | sh`, install paket global, dan semua perintah di luar daftar boleh.
- Jika perintah gagal, baca error, sesuaikan, jangan klaim sukses.
