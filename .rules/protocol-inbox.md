# Protokol Inbox dan Handoff

Dibaca HANYA saat mengirim atau menerima handoff, atau saat memakai jalur cepat. Aturan inti dan daftar perintah ada di `.rules/core.md` (termasuk Protokol Memory JSON).

## Format Handoff (inbox)

Buat file input di `tmp/` (nama unik tanpa spasi), lalu `inbox send <role-penerima> <file.json>`. Satu objek JSON; field lain ditolak:

```json
{
  "id": "T-012",
  "dari": "planner",
  "putaran": 0,
  "status": "todo",
  "tujuan": "...",
  "berkas": ["src/a.js (ubah)", "tests/a.test.js (baru)"],
  "kriteria": ["..."],
  "verifikasi": "test",
  "langkah": ["...", "kirim handoff dan tutup entri"],
  "bukti": "-",
  "batasan": "..."
}
```

- `status` saat kirim hanya `todo` atau `blocked`.
- `berkas`: path saja (jangan salin isi file), tiap path diberi `(baru)` atau `(ubah)`.
- `kriteria`: butir yang bisa dicek. `verifikasi`: `test` atau `manual`.
- `langkah`: WAJIB diisi; langkah terakhir adalah langkah kirim atau tutup. Entri tanpa langkah tidak bisa ditutup.
- `bukti`: diisi Coder sebelum handoff ke Reviewer (hasil `git_status` sebelum mulai, perintah test beserta ekor output mentah, ringkasan diff); handoff tanpa Bukti lengkap ditolak Reviewer. `-` pada handoff dari Planner.
- Progres dan langkah berikutnya tidak ditulis; `resume` menghitungnya dari `langkah`.

## Mekanisme Inbox

Agent tidak bisa saling memanggil. Inbox hanya catatan di file; user yang menggerakkan giliran agent.

1. **Kirim:** `inbox send <role-penerima> <file.json>`. Skrip menolak bila entri kerja pengirim masih punya step belum selesai (kecuali hanya step terakhir yang sedang, atau entrinya `blocked`).
2. **Beri tahu user:** Tutup balasan dengan singkat: `Handoff <ID-task> dikirim ke <role>; buka chat <role> dan kirim kalimat bootstrap.`
3. **Terima:** Awali sesi dengan `resume <role>`. Lanjutkan entri yang dicetak dari step `SEDANG` atau `BERIKUTNYA`. Step `SEDANG` dari sesi lama diperiksa dulu lewat `git_status` dan `git_diff`, lalu diselesaikan atau diulang. Entri tanpa `langkah` (mis. hasil migrasi) ditambahi dulu dengan `step add`.
4. **Checkpoint:** tiap step diapit `step start` dan `step done` (bukti lewat file). Tiap kriteria yang selesai langsung ditandai `criteria done`, tanpa menunggu butir lain. Hanya satu step `sedang` per role.
5. **Kepemilikan:** Hanya penerima yang mengubah status, step, dan kriteria entri di inbox miliknya. Role lain hanya boleh mengirim entri baru.
6. **Tutup:** `inbox close <role> <ID> <file-hasil>` (satu baris hasil singkat). Entri tetap di berkas yang sama, hanya statusnya yang berubah; tidak dihapus. `ditutup` hanya berarti entri sudah dijawab, bukan task selesai: status task diubah dengan `task status`, dan `done` hanya sah setelah commit berhasil.
7. **ID task:** Samakan ID handoff dengan ID task (`T-nnn` dari Planner, `F-nnn` untuk jalur cepat). `add task` menolak ID yang sudah dipakai. Jangan mengirim entri ber-ID sama ke inbox yang entri lamanya masih aktif.
8. **Putaran:** `n` = jumlah revisi yang sudah diminta Reviewer. Planner (atau Coder pada jalur cepat) memakai `0` pada handoff pertama; Coder menyalin nilai yang sama ke handoff berikutnya. Saat menolak, Reviewer mengirim entri baru ke inbox Coder dengan `n+1`. Maksimal 2 revisi: jika Reviewer menolak padahal `n` sudah 2, set status `blocked` dan eskalasikan ke user.

## Jalur Cepat

Untuk perubahan kecil dan berisiko rendah tanpa Planner:

1. Coder menambah task dengan `add task` (ID `F-nnn`, owner `Coder`, status `in-progress`), lalu `inbox send coder` ke inbox sendiri (`dari`: `coder`) berisi `verifikasi` (`test` atau `manual` beserta kriteria) dan `langkah`.
2. Coder mengerjakan dengan langkah dan bukti yang sama seperti di `.agents/roles/coder.md` (tree bersih, checkpoint, Bukti), lalu `inbox send reviewer`.
3. Reviewer tetap melakukan verifikasi penuh dan commit (`git commit` lewat `run_command`) sebelum task ditandai `done`.

## Rollback dan Commit

Git wajib: tanpa repo Git tidak ada rollback.

1. **Tree bersih:** diperiksa Coder pada GERBANG langkah 2 di `.agents/roles/coder.md`, sebelum mengubah apa pun (`.memory/` dikecualikan).
2. **Satu commit per task:** Reviewer meng-commit setelah lulus dan `check` lulus, dengan pesan diawali ID task (`T-012: ringkasan`), supaya titik aman mudah dicari di `git_log`.
3. **Task gagal, belum ter-commit:** dari daftar `berkas`, `(ubah)` dikembalikan dengan `git restore <path>` dan `(baru)` dihapus dengan `delete_file`. Reviewer menulis daftar perintahnya di laporan; eksekusi hanya setelah konfirmasi eksplisit user.
4. **Task sudah ter-commit tapi rusak:** `git revert <sha>` (sha dari `git_log`), bukan `git reset --hard`. Wajib konfirmasi eksplisit user.
