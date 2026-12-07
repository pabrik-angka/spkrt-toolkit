# Tasks

Status: `todo` | `in-progress` | `blocked` | `done`
Hak ubah status dan aturan jalur cepat (ID `F-`): lihat `.agents/roles/<role>.md` dan `.rules/protocol-inbox.md`. Task biasa memakai ID `T-nnn` dari Planner.
Tambah baris task baru tepat sebelum marker TASKS_INSERT (komentar HTML di akhir tabel Aktif); pertahankan marker. Task `done` lama dipindahkan ke tabel Arsip dengan cara sama (marker ARSIP_INSERT). Ubah file ini hanya dengan `edit_file` atau `apply_patch`, jangan `write_file`.

## Aktif

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
| T-001 | Recon layout PDF kuesioner VPKRT27-LK & VPKRT27-S (analisis pola kode vs halaman) | Coder | done | - |
| T-002 | Script parser otomatis ekstraksi pemetaan kode komoditas ke halaman kuesioner | Coder | done | mapping_halaman.json tergenerate (3213 kode, D-006) |
| T-003 | Script pipeline konversi Master Excel + Mapping JSON -> SQLite DB dengan FTS5 | Coder | done | Verifikasi Reviewer: 12/12 test lulus, build ulang cocok; kode di commit 229fbc7 (ikut memuat file di luar scope) |
| T-004 | Verifikasi coverage dan integrity data master SQLite | Coder | done | Verifikasi Reviewer (self-review): 20/20 test lulus, audit data nyata 0 kegagalan, 60/60 sampel manual OK (dicek user). Spesifikasi D-012 + D-013. Temuan diketahui (D-011, bukan kegagalan): `1191031` ganda di `Lengkap`. Hash commit ada di laporan Reviewer |
| T-005 | Test negatif `tests/test_audit_master.py`: buktikan cek hierarchy, meta, integrity/FTS, kode hierarki ganda, dan arah mapping-ke-DB bisa gagal (D-014 butir 4 + koreksi D-015) | Coder | done | Verifikasi Reviewer: suite penuh 30/30 lulus (file audit 18/18); 5 mutasi D-014 Step 3 direproduksi independen di salinan temp, tiap mutasi memerahkan tepat test yang ditentukan (kontrol tanpa mutasi hijau); `tools/audit_master.py` tidak berubah. Spesifikasi D-014 + koreksi D-015. Hash commit ada di laporan Reviewer |
| T-006 | Jalur A (1/5): DB Query builder (`js/db-queries.js`), SQLite WASM Worker `opfs-sahpool` + fallback (`js/db-worker.js`, `js/db.js`), unit test `node --test`, dan spike browser GitHub-Pages-like (`D-016`) | Coder | done | Verifikasi Reviewer (Putaran 2 diterima): `node --test` 22/22 (suite JS penuh 55/55), Python 30/30, spike `webcheck` 68 cek 0 gagal (meta `excel_sha256` berubah dan persisten, `providerCalls=0` di sesi baru), jalur gagal Important 1/1b diuji independen dengan salinan worker berinjeksi kegagalan (20/20; mutan tanpa `assertIntegrity` merah). Hash commit ada di laporan Reviewer. Lihat plan `docs/superpowers/plans/2026-12-04-jalur-a-pencarian-komoditas.md` Task 1 & `D-016` |
| T-007 | Jalur A (2/5): Sync Manager (`js/sync.js`) dengan cek `excel_sha256`, progress unduh, single-copy storage rule, & offline fallback (`D-016`) | Coder | done | Verifikasi Reviewer (Putaran 0 diterima): `node --test` 76/76 (21 test sync identik dengan plan), Python 30/30, `webcheck run tests/browser/sync_scenario.mjs` 32/32 exit 0 (dijalankan sendiri); 12 mutasi pada salinan temp: 10 mati, 2 selamat (celah test yang ditetapkan plan, bukan cacat kode); Ruling 1-4 diterima (Ruling 1 dan 2 dibuktikan independen). Plan `docs/superpowers/plans/2026-12-07-sync-manager.md`, rancangan `D-018`. Hash commit ada di laporan Reviewer. Temuan Minor dikirim ke Planner |
| T-008 | Jalur A (3/5): Formatter badge halaman (`pages/search/format.js`) & navigator tree `hierarchy.json` (`pages/search/drilldown.js`) (`D-016`) | Coder | todo | Bisa paralel setelah `D-016` atau setelah `T-007`; lihat plan Task 3 |
| T-009 | Jalur A (4/5): Controller & UI Search-first Opsi A (`pages/search/search.js`) dengan DaisyUI 5, penggabungan kualitas ke induk, modal kualitas, & salin kode (`D-016`) | Coder | todo | Menunggu `T-007`, `T-008`; pakai API Sync Manager per `D-018` (panggil `openDatabase` dulu, `syncDatabase` di latar belakang, progress dari `subscribe`/`getStatus()`); baca `.agents/skills/daisyui/SKILL.md` |
| T-010 | Jalur A (5/5): PWA Shell (`index.html`, `css/app.css`, `js/app.js`, `manifest.json`, `sw.js`, `assets/icon.svg`), path test, & uji offline browser (`D-016`) | Coder | todo | Menunggu `T-009`; `sw.js` tidak boleh men-cache `./data/master-komoditas.sqlite` dan harus meneruskan permintaan data apa adanya (`no-store`), lihat `D-018` butir 8; baca `.agents/skills/daisyui/SKILL.md` |
<!-- TASKS_INSERT -->

## Arsip

| ID | Task | Owner | Status | Handoff |
| --- | --- | --- | --- | --- |
<!-- ARSIP_INSERT -->

