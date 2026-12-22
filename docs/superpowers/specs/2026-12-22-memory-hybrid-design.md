# Spec: Memory Konteks Agent Berbasis JSON dan Checkpoint Step

Status: disetujui user.

## Maksud
Konteks agent terstruktur, pemanggilan satu record tidak memuat seluruh berkas ke konteks, dan sesi yang
putus (chat mati atau kuota token habis) bisa dilanjutkan dari step yang tepat.

## Berkas
| Isi | Aktif | Arsip |
|---|---|---|
| Keputusan | `.memory/decisions.json` (semua keputusan) | tidak ada |
| Task | `.memory/tasks.json` | `.memory/tasks-archive.json` |
| Inbox tiap role | `.agents/inbox/<role>.json` | `.agents/inbox/<role>-archive.json` |

`<role>`: planner, coder, reviewer. `.md` lama dihapus sesudah konversi terbukti utuh.
Tiap berkas satu array JSON valid, satu record per baris.

Penghematan datang dari `tools/memory.mjs`, bukan dari format: skrip membaca berkas dan hanya mencetak record
yang diminta. **Agent dilarang membuka atau mengedit `.json` secara langsung.**

## Bentuk data
- Keputusan: `{"id","keputusan","alasan","menggantikan"}`
- Task: `{"id","task","owner","status","handoff"}`
- Baris keputusan lama yang kolomnya tidak baku disimpan sebagai `{"id","teks"}`.
- Inbox: `{"id","dari","ke","putaran","status","tujuan","berkas","kriteria","verifikasi","langkah","bukti","batasan","hasil"}`
- `langkah`: `[{"n","teks","status","bukti","awal","akhir"}]`; `status`: `todo` | `sedang` | `selesai`;
  `awal`/`akhir` = `git status --porcelain` (tanpa `.memory/`, `.agents/`, `tmp/`) saat mulai/selesai.
- Entri inbox lama disimpan utuh di field `teks`, tanpa mengarang field yang tidak ada.

`Progres` dan `Berikutnya` tidak disimpan; dihitung dari `langkah`.

## Perintah `tools/memory.mjs` (Node, tanpa dependensi)
Isi panjang dikirim lewat berkas input karena `run_command` memecah argumen berspasi.

| Kelompok | Perintah |
|---|---|
| Baca | `resume <role>`, `get <ID>`, `find <kata>`, `list task\|inbox <role>`, `list decision` (ID saja), `next <awalan>` (ID bebas berikutnya, termasuk arsip) |
| Tulis | `add decision\|task <berkas>`, `task status <ID> <status>`, `inbox send <role> <berkas>`, `inbox status <role> <ID> <status>` |
| Checkpoint | `step add <role> <ID> <berkas>`, `step start <role> <ID> <n>`, `step done <role> <ID> <n> <berkas-bukti>`, `criteria done <role> <ID> <n>` |
| Arsip | `inbox close <role> <ID> <berkas-hasil>` (task `done` terarsip otomatis) |
| Jaga | `check`, `migrate` |

## Mencegah checkpoint terlewat
Skrip menolak (exit bukan 0, berkas tidak berubah):
- `step start` bila role itu masih punya step `sedang`;
- `step done` bila step belum `sedang` atau bukti kosong;
- `inbox send` ke role lain dan `inbox close` bila entri kerja pengirim masih punya step belum `selesai`,
  kecuali entrinya berstatus `blocked`, atau yang tersisa hanya step terakhir berstatus `sedang`
  (step pengiriman itu sendiri);
- entri kerja tanpa `langkah`.

`resume <role>` wajib jadi perintah pertama tiap sesi: mencetak entri `in-progress`, step selesai, step
`sedang` atau berikutnya, dan memperingatkan berkas yang berubah padahal tidak ada step `sedang`.
`check` wajib dijalankan Reviewer sebelum commit dan gagal bila task `done` masih punya step belum selesai.
Step `sedang` yang ditemukan sesi baru diperiksa lewat `git status` dan diff, lalu diselesaikan atau diulang.

Batas: skrip tidak bisa memaksa agent memanggilnya sebelum bekerja. Pelanggaran baru tertangkap di `resume`,
saat handoff, atau di `check`.

## Migrasi
`migrate` konversi sekali jalan; berhenti tanpa mengubah apa pun bila jumlah record atau teksnya tidak sama
dengan sumber. Entri ganda yang sudah ada dipertahankan. Penulisan lewat berkas sementara lalu rename.

## Aturan yang diperbarui
`.rules/core.md`, `.rules/protocol-inbox.md`, `.agents/roles/{planner,coder,reviewer}.md`, `.memory/index.md`,
`START.md` (Peta File dan langkah 2 Protokol; bagian Protokol bertanda "jangan diubah", jadi persetujuan
spec ini sekaligus izinnya).

## Pendekatan yang dipertimbangkan
1. `.md` semua, arsip dipisah: paling murah, tetapi tidak terstruktur. Ditolak user.
2. `.jsonl`: tambah entri mudah, tetapi user menginginkan `.json`.
3. Task dan inbox aktif tetap `.md`: mudah dibaca manusia, tetapi dua cara baca dan checkpoint sulit dijaga.
4. Semua `.json`, hanya lewat alat. **Dipilih user.** Keterbacaan diganti perintah `list` dan `get`.

## Bukan tujuan
Database, pencarian semantik, meringkas atau menghapus riwayat, mengubah alur role.

## Urutan
Task T-060, selesai sebelum Coder memulai T-050. Dikerjakan di `main`, lalu dibawa ke `migrasi-vite`.

## Selesai bila
`node --test` lulus (termasuk `tests/test_memory.test.js`, yang menguji tiap penolakan di atas); `check`
lulus; jumlah record sama dengan jumlah entri sumber; aturan di atas sudah diperbarui.
