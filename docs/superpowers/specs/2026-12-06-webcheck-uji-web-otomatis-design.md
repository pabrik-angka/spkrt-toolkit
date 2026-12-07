# Uji Web Otomatis (`webcheck`) Design

Status: DRAF, menunggu persetujuan user. Hasil brainstorming 2026-12-06 (user memilih runner satu perintah) dan diperbarui 2026-12-07 (user memilih **Pendekatan 1**: memperluas `webcheck` menjadi runner serbaguna untuk setup VS Code + LocalBridge).

## Tujuan dan alasan

Awalnya uji web untuk harness `tests/browser/spike_db.html` berjalan manual: siapkan DB B dan B', nyalakan server, buka tiga URL berurutan (`?s=opfs`, `?s=resume`, `?s=memory`), lalu salin isi `<pre>` ke chat agar agent tahu hasilnya. Di sisi lain, pada setup kerja **VS Code + LocalBridge + MCP Playwright**, server MCP Playwright di `.vscode/mcp.json` (meskipun dalam posisi `start`) tidak diteruskan lewat LocalBridge ke chat AI; agent hanya dapat mengeksekusi kode/perintah lewat `run_command` (plus `start_process`, `http_request`, dan alat file/git/LSP).

User ingin agent bisa melakukan pengecekan web (`http`/`https` maupun halaman lokal) secara mandiri di akhir task maupun saat diagnosis—termasuk untuk halaman UI/PWA berikutnya (`T-007` s/d `T-010`)—sehingga saat ada bug agent langsung mengetahuinya dan memperbaikinya tanpa user menjadi perantara salin-tempel.

## Temuan di repo & lingkungan (menentukan desain)

- Harness `tests/browser/spike_db.html` sudah menilai dirinya sendiri: tiap `check` mencetak `PASS`/`FAIL`, baris akhir `RESULT s=<skenario> checks=N pass=N fail=N`, dan `window.__spike = { scenario, pass, fail }` terisi saat selesai.
- Implementasi awal `webcheck` sudah ada di repo (`tools/webcheck.mjs`, `tools/webcheck-server.mjs`, `tools/webcheck-report.mjs`, `tools/webcheck-data.mjs`, `tools/build_spike_dbs.py`), tetapi baru melayani `tests/browser/spike_db.html` dan masih mengarahkan halaman lain ke tool `browser_*` MCP Playwright di `.rules/web-testing.md`.
- Tool `browser_*` dari MCP `playwright` tidak tersedia di chat agent lewat LocalBridge; mengandalkan `browser_*` untuk halaman `T-007`..`T-010` akan kembali membuat agent terblokir.
- Playwright `1.52.0` dan Chromium 136 tidak bisa dipasang ke `P:\My Drive\...` (Google Drive gagal `EBADF`/`EPERM`) dan tidak tersinkron antar mesin: mesin lain memakai `C:\Users\wirjoAdmodjo\spike-runner`, sedangkan di mesin aktif (`C:\Users\wirjo`) belum terpasang dan harus dipasang lokal per mesin di `WEBCHECK_PW_DIR` (default `<home>\spike-runner`).

## Tujuan, bukan-tujuan, anti-tujuan

Tujuan:
- Satu perintah CLI `node tools/webcheck.mjs` dengan 3 mode agar agent dapat menguji dan mendiagnosis web sepenuhnya via `run_command`:
  1. **`spike` (default / kompatibel mundur):** `node tools/webcheck.mjs [spike] [opfs,resume,memory]` — menyiapkan DB spike bila perlu, menyalakan server lokal port `0`, menjalankan harness `tests/browser/spike_db.html`, mematikan semuanya, mencetak ringkasan pendek, dan keluar dengan kode `0`/`1`/`2`.
  2. **`check <path-atau-url>` (inspeksi ad-hoc):** membuka path lokal repo (server statis port `0`) atau URL `http://`/`https://` langsung, mendukung aksi berurutan (`--click`, `--fill`, `--wait-for`, `--wait-text`, `--reload-offline`, `--timeout`), menangkap `pageerror`, `console.error`, `requestfailed`, dan status HTTP `>= 400`, lalu mencetak ringkasan status/DOM dan menyimpan `.log`, `.dom.txt`, serta `.png` ke `tmp/webcheck/`.
  3. **`run <skenario.mjs>` (skenario E2E):** menjalankan modul skenario terstruktur (untuk UI/PWA `T-007`..`T-010`) dengan server statis, profil sementara, listener sinyal browser, dan pelaporan `PASS`/`FAIL`.
- Memperbarui `.rules/web-testing.md` dan `.rules/core.md` agar `webcheck` menjadi jalur utama seluruh uji web; `browser_*` MCP hanya bersifat opsional bila tersedia.

Bukan-tujuan:
- Pemicu otomatis saat file disimpan, CI, uji lintas browser (hanya Chromium), uji kamera atau izin perangkat fisik, `package.json` di repo.
- Daemon browser interaktif persisten yang disetir klik satu-satu oleh LLM.

Anti-tujuan (dianggap gagal walau "berjalan"):
- Melapor lulus padahal tidak ada yang dijalankan (`0 check`, Playwright hilang, halaman tidak selesai, atau pada mode `check` ada `console.error`, `pageerror`, `requestfailed`, atau status HTTP `>= 400`).
- Menjalankan `ensureSpikeData`/Python pada mode `check` atau `run` (menyebabkan `check https://...` gagal bila `master-komoditas.sqlite` atau Python belum ada).
- Mengizinkan skema berbahaya (`file://`, `javascript:`, `ftp://`) pada mode `check` atau path traversal keluar root pada server statis.
- Meninggalkan proses server atau browser hidup sesudah selesai atau gagal.
- Mengubah `data/master-komoditas.sqlite` atau `.vscode/mcp.json`.

## Batasan

- Zero Build (`D-001`): tanpa `package.json`, tanpa `npm install` ke repo. Kode runner hanya memakai modul bawaan Node; Playwright dimuat dari luar repo (`WEBCHECK_PW_DIR`, default `<folder home>\spike-runner`).
- Playwright `1.52.0` dipin, Chromium lewat `channel: "chromium"`, `headless: true`.
- Server statis hanya `127.0.0.1`, port dipilih sistem (port `0`); pada mode `check` dengan target URL `http://` atau `https://`, server statis tidak dinyalakan.
- Nama file di `tools/` berawalan `webcheck-` dan TIDAK boleh berakhiran `-test.mjs` atau berpola `*.test.*` (agar tidak dijalankan otomatis oleh `node --test`); berkas skenario di `tests/browser/` juga tidak memakai pola `*.test.*`.
- Kode keluar: `0` lulus; `1` uji/check gagal atau ada error browser/HTTP; `2` lingkungan atau argumen bermasalah (`EnvError`).

## Pendekatan yang dipertimbangkan

**Putaran 1 (2026-12-06 — memilih runner CLI):**
1. Tetap Playwright MCP, prosedur dipadatkan. Ditolak: tidak seragam, boros token, dan tool `browser_*` tidak tersedia lewat LocalBridge.
2. Skrip runner satu perintah (`webcheck`). DIPILIH: deterministik, hampir tanpa token, aman untuk urutan `opfs` → `resume` → `memory`.
3. Pemicu otomatis saat file disimpan/commit. Ditunda.

**Putaran 2 (2026-12-07 — memperluas cakupan untuk UI/PWA dan URL `http`/`https` via LocalBridge):**
1. **Perluas `webcheck` menjadi runner serbaguna (`spike` + `check` + `run`). DIPILIH user:** tetap satu proses bersih per pemanggilan `run_command` (tanpa daemon tertinggal), hemat token, kompatibel mundur dengan `spike_db.html`, sekaligus memberi agent kemampuan inspeksi URL `http`/`https`, uji UI, dan uji offline PWA (`--reload-offline`) secara mandiri.
2. **CLI interaktif berbasis daemon (`pw-cli open/click/snapshot`). Ditolak:** boros token karena bolak-balik `run_command`, hasil kurang konsisten, dan rawan meninggalkan proses browser/daemon menggantung di Windows.
3. **Hanya skenario tetap tanpa mode `check` ad-hoc. Ditolak:** saat mendiagnosis halaman baru atau URL `http`/`https` yang belum punya skenario, agent tetap butuh alat cepat untuk membaca isi layar, error konsol, dan network.

## Keputusan user

- 2026-12-07: runner memasang timer pengawas yang tidak menahan proses (`unref`). Bila sekitar 10 detik setelah laporan dicetak proses belum selesai, runner mencetak peringatan "handle bocor" dan keluar paksa dengan kode 2. Alasan: proses yang menggantung memblokir agent sampai timeout `run_command`, sedangkan kebocoran tetap harus terlihat.
- 2026-12-07: memilih Pendekatan 1 untuk memperluas `webcheck` (mode `spike`, `check`, dan `run`) menggantikan ketergantungan pada MCP Playwright `browser_*` di LocalBridge.

## Keputusan yang kuambil sendiri (silakan koreksi)

- Runner menyalakan servernya sendiri (server statis Node `127.0.0.1`, port `0`) untuk `spike`, `run`, dan `check` path lokal; tidak memakai `start_process`/`stop_process` maupun port `8765`.
- `ensureSpikeData` dan `tools/build_spike_dbs.py` hanya dipanggil pada mode `spike` (membangun ulang `.spike-data/` otomatis jika manifest hilang/basi).
- Pada mode `check`:
  - Hanya URL `http://` dan `https://` yang diizinkan untuk target eksternal/URL penuh; skema lain ditolak dengan `EnvError` (kode `2`).
  - Flag `--fill <selector>=<value>` membelah hanya pada `=` pertama (agar nilai berisi `=` tetap aman); format tanpa `=` atau selector kosong ditolak `EnvError`.
  - Respons HTTP `404` khusus `/favicon.ico` diabaikan agar halaman statis sederhana tidak gagal palsu; status `>= 400` lainnya tetap menggagalkan `check`.
  - Artefak `.log`, `.dom.txt`, dan `.png` di `tmp/webcheck/` selalu ditulis pada mode `check` (baik lulus maupun gagal) dan teks DOM di stdout dipotong agar hemat konteks chat.
- Lokasi Playwright: env `WEBCHECK_PW_DIR`, default `<folder home>\spike-runner`. Jika belum ada atau Chromium belum terpasang, berhenti dengan kode `2` (`ENV ERROR`) dan petunjuk pemasangan (`npm install playwright@1.52.0`, `npx playwright install chromium`); runner tidak memasang paket sendiri tanpa persetujuan user.
- Waktu: batas 90 detik per skenario/check (bisa ditimpa `WEBCHECK_TIMEOUT_MS` atau `--timeout`) dan 330 detik total, supaya runner selesai sebelum timeout `run_command` 400 detik.
- Profil Chromium memakai folder sementara baru per run dan dihapus di `finally` (`force: true`).
- Prosedur perbaikan agent: baca laporan/`tmp/webcheck/`, perbaiki, ulangi runner; maksimal dua percobaan per gejala, lalu `blocked`. Aturan `.rules/web-testing.md` tidak lagi mewajibkan `browser_*` MCP.

## Diserahkan ke pelaksana

Penamaan slug artefak mode `check`, detail batas pemotongan pratinjau DOM selain yang dipatok di plan, dan struktur internal helper di `tools/webcheck.mjs`.

## Berkas prototipe lama

`.spike-data/run_spike.mjs` dan `.spike-data/build_spike_dbs.py` digantikan setelah runner baru lulus. Penghapusan hanya dengan persetujuan user.
