# Tasks

Status: `todo` | `in-progress` | `blocked` | `done`
Hak ubah status dan aturan jalur cepat (ID `F-`): lihat `.agents/roles/<role>.md` dan `.rules/protocol-inbox.md`. Task biasa memakai ID `T-nnn` dari Planner.
Tambah baris task baru tepat sebelum marker TASKS_INSERT (komentar HTML di akhir tabel Aktif); pertahankan marker. Task `done` lama dipindahkan ke tabel Arsip dengan cara sama (marker ARSIP_INSERT). Ubah file ini hanya dengan `vscode/edit_file` atau `apply_patch`, jangan `write_file`.

## Aktif

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
| T-001 | Recon layout PDF kuesioner VPKRT27-LK & VPKRT27-S (analisis pola kode vs halaman) | Coder | in-progress | - |
| T-002 | Script parser otomatis ekstraksi pemetaan kode komoditas ke halaman kuesioner | Coder | todo | - |
| T-003 | Script pipeline konversi Master Excel + Mapping JSON -> SQLite DB dengan FTS5 | Coder | todo | - |
| T-004 | Verifikasi coverage dan integrity data master SQLite | Coder | todo | - |
<!-- TASKS_INSERT -->

## Arsip

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
<!-- ARSIP_INSERT -->

