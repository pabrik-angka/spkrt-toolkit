# Protokol Inbox dan Handoff

Dibaca HANYA saat akan mengirim handoff, memakai jalur cepat, atau rollback. Cara mengerjakan entri yang diterima ada di `.rules/core.md`.

## Format Handoff

Buat file input di `tmp/` (format di `.rules/core.md`, Folder `tmp/`), lalu `inbox send <role-penerima> <file.json>`. Satu objek JSON; field lain ditolak:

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
- `berkas`: path saja (jangan salin isi file), tiap path diberi `(baru)`, `(ubah)`, atau `(hapus)`.
- `kriteria`: butir yang bisa dicek. `verifikasi`: `test` jika ada test otomatis, `manual` (checklist) jika tidak.
- `langkah`: WAJIB; langkah terakhir adalah langkah kirim atau tutup. Entri tanpa langkah tidak bisa ditutup.
- `bukti`: `-` pada handoff dari Planner. Handoff Coder ke Reviewer WAJIB berisi: hasil `git_status` sebelum mulai, perintah test beserta ekor output mentah, hasil uji web (bila wajib), ringkasan `git_diff`, alasan perubahan, dan masalah tersisa. Tanpa itu Reviewer menolak.
- Progres tidak ditulis; `resume` menghitungnya dari `langkah`.

## Mengirim

1. Skrip menolak bila entri kerja pengirim masih punya step belum selesai (kecuali hanya step terakhir yang sedang, atau entrinya `blocked`).
2. Agent tidak bisa saling memanggil; user yang menggerakkan giliran. Tutup balasan dengan: `Handoff <ID-task> dikirim ke <role>; buka chat <role> dan kirim kalimat bootstrap.`
3. **ID:** ID handoff = ID task (`T-nnn` dari Planner, `F-nnn` jalur cepat). `add task` menolak ID yang sudah dipakai. Jangan mengirim ID yang sama ke inbox yang entri lamanya masih aktif.
4. **Putaran:** `n` = jumlah revisi yang sudah diminta Reviewer. Handoff pertama memakai `0`; Coder menyalin `n` yang diterima. Saat menolak, Reviewer mengirim entri baru ke inbox Coder dengan `n+1`. Maksimal 2 revisi: bila ditolak padahal `n` sudah 2, set `blocked` dan eskalasikan ke user.

## Jalur Cepat

Untuk perubahan kecil dan berisiko rendah tanpa Planner:

1. Coder menjalankan `add task` (ID `F-nnn`, owner `Coder`, status `in-progress`), lalu `inbox send coder` ke inbox sendiri (`dari`: `coder`) berisi `verifikasi` (beserta `kriteria`) dan `langkah`.
2. Coder mengerjakan dengan langkah dan bukti yang sama seperti di `.agents/roles/coder.md`, lalu `inbox send reviewer`.
3. Reviewer tetap melakukan verifikasi penuh dan commit sebelum task ditandai `done`.

## Rollback dan Commit

Git wajib: tanpa repo Git tidak ada rollback. Semua perintah rollback butuh konfirmasi eksplisit user.

1. **Satu commit per task:** Reviewer commit setelah lulus dan `check` lulus, dengan pesan diawali ID task (`T-012: ringkasan`).
2. **Task gagal, belum ter-commit:** dari daftar `berkas`, `(ubah)` dan `(hapus)` dikembalikan dengan `git restore <path>`, `(baru)` dihapus dengan `delete_file`. Reviewer menulis daftar perintahnya di laporan.
3. **Task sudah ter-commit tapi rusak:** `git revert <sha>` (sha dari `git_log`), bukan `git reset --hard`.
