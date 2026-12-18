# Protokol Inbox dan Handoff

Dibaca HANYA saat mengirim atau menerima handoff, atau saat memakai jalur cepat. Aturan inti ada di `.rules/core.md`.

## Format Handoff (inbox)

Tulis ringkas dan jelas agar mudah dibaca maupun diedit:

```
## Handoff <ID-task> dari <role> ke <role> (Putaran <n>)
- Status: todo | in-progress | ditutup | blocked (status ENTRI inbox, bukan status task)
- Tujuan:
- File disentuh: (path saja, jangan salin isi file; tiap path diberi `(baru)` atau `(ubah)`)
- Kriteria selesai: (tulis sebagai checklist `[ ] ...` yang bisa dicek; semua role — Planner, Coder, Reviewer — wajib langsung mengubah `[ ]` menjadi `[x]` per item begitu item tersebut selesai dikerjakan tanpa menunggu seluruh item selesai, agar progres mudah dipantau)
- Verifikasi: test | manual
- Progres: (Coder memperbarui tiap selesai satu langkah; `-` jika belum mulai)
- Berikutnya: (satu langkah berikutnya, agar sesi baru bisa melanjutkan jika chat mati)
- Bukti: (diisi Coder sebelum handoff ke Reviewer: hasil `git_status` sebelum mulai, perintah test beserta ekor output mentah, ringkasan diff; handoff tanpa Bukti lengkap ditolak Reviewer; `-` pada handoff dari Planner)
- Batasan / catatan:
```

## Mekanisme Inbox

Agent tidak bisa saling memanggil. Inbox hanya catatan di file; user yang menggerakkan giliran agent.

1. **Kirim:** Baca inbox penerima, lalu sisipkan entri handoff baru tepat sebelum `<!-- INBOX_INSERT -->` (terbaru di atas) memakai `edit_file` atau `apply_patch`, dengan tetap menyertakan `<!-- INBOX_INSERT -->` di akhir `new_string`. Jangan pakai `write_file`. Jangan menaruh marker `<!-- INBOX_INSERT -->` di dalam isi handoff.
2. **Beri tahu user:** Tutup balasan dengan singkat: `Handoff <ID-task> dikirim ke <role>; buka chat <role> dan kirim kalimat bootstrap.`
3. **Terima:** Di awal sesi, baca inbox sendiri (hanya bagian di atas `## Arsip`, lihat `.rules/core.md`). Lanjutkan dulu entri `in-progress` mulai dari field `Berikutnya`, lalu kerjakan entri `todo` dari atas ke bawah. Saat mulai mengerjakan sebuah entri, ubah statusnya menjadi `in-progress`. Selama mengerjakan, setiap kali satu item pada `Kriteria selesai:` selesai dikerjakan, semua role (Planner, Coder, Reviewer) wajib langsung menandainya dari `[ ]` menjadi `[x]` tanpa menunggu semua item selesai.
4. **Kepemilikan:** Hanya penerima yang mengubah status entri dan menandai checklist `Kriteria selesai:` di inbox miliknya. Role lain hanya boleh menambahkan entri baru.
5. **Tutup:** Saat entri sudah dijawab (diselesaikan atau ditolak), penerima mengubah statusnya menjadi `ditutup`, menambah satu baris hasil singkat, lalu memindahkannya ke bagian `## Arsip` (tanpa menghapus riwayat). `ditutup` hanya berarti entri sudah dijawab, bukan task selesai: status task ada di `.memory/tasks.md`, dan `done` hanya sah setelah commit berhasil. Pembersihan arsip dilakukan oleh user atau Planner.
6. **ID task:** Samakan ID handoff dengan ID di `.memory/tasks.md` (`T-nnn` dari Planner, atau `F-nnn` untuk jalur cepat). Cek nomor tertinggi yang ada di `tasks.md` agar tidak duplikat.
7. **Putaran:** `n` = jumlah revisi yang sudah diminta Reviewer. Planner (atau Coder pada jalur cepat) menulis `Putaran 0` pada handoff pertama; Coder menyalin nilai `n` yang sama ke handoff berikutnya. Saat menolak, Reviewer menulis entri baru ke inbox Coder dengan `n+1`. Maksimal 2 revisi: jika Reviewer menolak padahal `n` sudah 2, set status `blocked` dan eskalasikan ke user.

## Jalur Cepat

Untuk perubahan kecil dan berisiko rendah tanpa Planner:

1. Coder menambah satu baris task baru di `.memory/tasks.md` dengan ID `F-nnn`, owner `Coder`, status `in-progress`, lalu menetapkan `Verifikasi: test` atau `manual` (beserta checklist jika `manual`).
2. Coder mengerjakan perubahan dengan langkah dan bukti yang sama seperti di `.agents/roles/coder.md` (tree bersih, Progres, Bukti), lalu mengirim handoff ke `.agents/inbox/reviewer.md`.
3. Reviewer tetap melakukan verifikasi penuh dan commit (`git commit` lewat `run_command`) sebelum task ditandai `done`.

## Rollback dan Commit

Git wajib: tanpa repo Git tidak ada rollback.

1. **Tree bersih:** diperiksa Coder pada GERBANG langkah 2 di `.agents/roles/coder.md`, sebelum mengubah apa pun (`.memory/` dikecualikan).
2. **Satu commit per task:** Reviewer meng-commit setelah lulus, dengan pesan diawali ID task (`T-012: ringkasan`), supaya titik aman mudah dicari di `git_log`.
3. **Task gagal, belum ter-commit:** dari daftar File disentuh, `(ubah)` dikembalikan dengan `git restore <path>` dan `(baru)` dihapus dengan `delete_file`. Reviewer menulis daftar perintahnya di laporan; eksekusi hanya setelah konfirmasi eksplisit user.
4. **Task sudah ter-commit tapi rusak:** `git revert <sha>` (sha dari `git_log`), bukan `git reset --hard`. Wajib konfirmasi eksplisit user.
