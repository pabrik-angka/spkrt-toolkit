# Tasks

Status: `todo` | `in-progress` | `blocked` | `done`
Hak ubah status dan aturan jalur cepat (ID `F-`): lihat `.agents/roles/<role>.md` dan `.rules/protocol-inbox.md`. Task biasa memakai ID `T-nnn` dari Planner.
Tambah baris task baru tepat sebelum marker TASKS_INSERT (komentar HTML di akhir tabel Aktif); pertahankan marker. Task `done` lama dipindahkan ke tabel Arsip dengan cara sama (marker ARSIP_INSERT). Ubah file ini hanya dengan `vscode/edit_file` atau `apply_patch`, jangan `write_file`.

## Aktif

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
| T-001 | Recon layout PDF kuesioner VPKRT27-LK & VPKRT27-S (analisis pola kode vs halaman) | Coder | done | - |
| T-002 | Script parser otomatis ekstraksi pemetaan kode komoditas ke halaman kuesioner | Coder | done | mapping_halaman.json tergenerate (3213 kode, D-006) |
| T-003 | Script pipeline konversi Master Excel + Mapping JSON -> SQLite DB dengan FTS5 | Coder | done | Verifikasi Reviewer: 12/12 test lulus, build ulang cocok; kode di commit 229fbc7 (ikut memuat file di luar scope) |
| T-004 | Verifikasi coverage dan integrity data master SQLite | Coder | done | Verifikasi Reviewer (self-review): 20/20 test lulus, audit data nyata 0 kegagalan, 60/60 sampel manual OK (dicek user). Spesifikasi D-012 + D-013. Temuan diketahui (D-011, bukan kegagalan): `1191031` ganda di `Lengkap`. Hash commit ada di laporan Reviewer |
| T-005 | Test negatif `tests/test_audit_master.py`: buktikan cek hierarchy, meta, integrity/FTS, kode hierarki ganda, dan arah mapping-ke-DB bisa gagal (D-014 butir 4 + koreksi D-015) | Coder | done | Verifikasi Reviewer: suite penuh 30/30 lulus (file audit 18/18); 5 mutasi D-014 Step 3 direproduksi independen di salinan temp, tiap mutasi memerahkan tepat test yang ditentukan (kontrol tanpa mutasi hijau); `tools/audit_master.py` tidak berubah. Spesifikasi D-014 + koreksi D-015. Hash commit ada di laporan Reviewer |
<!-- TASKS_INSERT -->

## Arsip

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
<!-- ARSIP_INSERT -->

