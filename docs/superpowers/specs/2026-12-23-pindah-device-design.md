# Desain: pindah device lewat git (`tools/device.mjs`)

Status: disetujui user (keputusan `D-066`).

## Tujuan
User bekerja di 2 device. Sinkronisasi memakai GitHub, bukan Google Drive, termasuk pekerjaan setengah jadi dan inbox.

## Pendekatan
- **A (dipilih user):** commit WIP otomatis lalu push. Bisa pindah di tengah task; riwayat berisi commit WIP.
- B: hanya inbox dan memory. Riwayat bersih, tetapi tidak bisa pindah di tengah task.

## Perilaku
Satu skrip Node tanpa dependensi.

`node tools/device.mjs handoff`
1. `git fetch`. Berhenti bila remote punya commit yang belum ada di lokal (termasuk bercabang).
2. Berhenti dan tampilkan daftar bila ada file untracked (tidak di-ignore) di luar `.agents/inbox/` dan `.memory/`. User menambahkannya sendiri dengan `git add` bila memang mau dikirim.
3. Berhenti bila branch `main` dan ada perubahan di luar `.agents/inbox/` dan `.memory/` (WIP tidak boleh masuk `main`).
4. `git add -u`, lalu `git add` `.agents/inbox/` dan `.memory/`. Bila ada yang ter-stage, commit `WIP: pindah device`.
5. `git push -u origin <branch>`, lalu cetak perintah `takeoff <branch>` untuk device lain.

`node tools/device.mjs takeoff [branch]`
1. Berhenti bila ada perubahan lokal (file tracked atau untracked).
2. `git fetch`, pindah ke `branch` bila diberikan, lalu `git pull --ff-only`. Bila bercabang, berhenti tanpa mengubah file.
3. `npm ci` bila `package-lock.json` berubah oleh pindah atau pull, atau `node_modules/` belum ada. Tanpa `package-lock.json`, langkah ini dilewati.

Semua penolakan: exit 1, pesan jelas, tidak ada commit, push, atau file yang ditimpa.

## Perubahan lain
- `.gitignore`: hapus baris `.agents/inbox/`.
- Keputusan baru menggantikan `D-065`.
- `.rules/` (Planner): commit WIP hanya dibuat oleh skrip ini. Reviewer membandingkan diff dan rollback terhadap commit terakhir sebelum task, bukan hanya perubahan yang belum di-commit. Agent tidak menjalankan `handoff` tanpa konfirmasi user (ada `git push`).

## Migrasi sekali di device kedua
Berlaku hanya bila device kedua sudah punya salinan repo dengan `.agents/inbox/` yang masih di-ignore. Git boleh menimpa file yang di-ignore tanpa peringatan, dan `takeoff` belum ada di sana sebelum pull pertama.
1. Salin `.agents/inbox/` ke folder di luar repo.
2. Jalankan `git pull --ff-only` (sesudah device asal selesai `handoff`).
3. Bandingkan salinan dengan inbox hasil pull. Entri yang hanya ada di salinan dikirim ulang lewat `tools/memory.mjs`; jangan menimpa file `.json`.

## Sebelum `handoff` pertama
`handoff` menolak selama ada file untracked di luar `.agents/inbox/` dan `.memory/`. File baru di `doc/` di-ignore dan `tools/docling-convert.py` di-commit (`D-067`). File yang di-ignore tidak ikut pindah device. Repo GitHub tetap publik.

## Batasan
- Folder kerja di tiap device berada di luar Google Drive.
- Satu device aktif pada satu waktu: `handoff` sebelum pindah, `takeoff` sebelum mulai.
- Dikerjakan di `main` sebelum branch `migrasi-vite` dibuat, supaya branch itu ikut memilikinya.
- Tes: `tests/test_device.test.js` memakai repo sementara dengan remote bare lokal.
