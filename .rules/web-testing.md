# Prosedur Uji Web (runner `webcheck` via `run_command`)

Baca file ini HANYA saat task menyentuh UI, halaman web, PWA, atau URL `http`/`https`. Berlaku untuk Coder (verifikasi perubahan terdampak) dan Reviewer (menjalankan ulang sendiri, tidak menyalin bukti Coder).

Pada setup **VS Code + LocalBridge**, tool `browser_*` dari MCP `playwright` (`.vscode/mcp.json`) umumnya tidak tersedia di chat AI. Karena itu, **seluruh uji web mandiri berjalan lewat `run_command` memakai runner `node tools/webcheck.mjs`** dengan tiga mode (`spike`, `check`, `run`). Ketiadaan `browser_*` BUKAN alasan `blocked` atau meminta user membuka URL manual.

## Build dan target (`main`, `D-059`)

- Uji hasil build, bukan sumber: `npm run build`, lalu jalankan runner dengan opsi `--root dist` (`D-081`), berlaku untuk mode `check` dan `run`, contoh `node tools/webcheck.mjs run <skenario.mjs> --root dist`. Jangan mengisi env lewat `$env:` di PowerShell: LocalBridge menolaknya (`COMMAND_BLOCKED`). `WEBCHECK_ROOT` tetap didukung; `--root` menang bila keduanya ada.
- Selama `T-068` belum `done`, opsi `--root` belum ada: pakai skrip Node pembungkus di `tmp/` yang mengisi `WEBCHECK_ROOT=dist` pada `env` proses anak.
- Kode database browser ada di `src/services/db/`; sumber halaman di `src/features/*/ui/`.

## Jalur utama: tiga mode `node tools/webcheck.mjs`

Runner menyalakan server statis `127.0.0.1` port acak (`0`) untuk path lokal (atau membuka URL `http://`/`https://` langsung pada mode `check`), menjalankan Chromium headless (Playwright di `WEBCHECK_PW_DIR`, default `<folder home>\spike-runner`), lalu mematikan server dan browser di akhir. Jangan memakai `start_process`/`stop_process` atau port 8765 untuk jalur runner ini.

1. **Mode `spike` (harness DB/worker/OPFS):**
   - Kapan: task menyentuh `src/services/db/`, `tests/browser/spike_db.html`, atau perilaku worker/OPFS.
   - Perintah: `node tools/webcheck.mjs` (atau `node tools/webcheck.mjs spike`, tanpa argumen skenario untuk bukti resmi; timeout 400000 ms).
   - Menyiapkan DB spike otomatis, lalu menjalankan `opfs` → `resume` → `memory` berurutan.
2. **Mode `check` (inspeksi cepat halaman lokal atau URL `http`/`https`):**
   - Kapan: mengecek halaman UI (`index.html` hasil build di `dist`), URL `http://`/`https://`, error konsol, HTTP `>= 400`, atau diagnosis bug cepat.
   - Perintah: `node tools/webcheck.mjs check <path-atau-url> [opsi]`
   - Opsi (dijalankan berurutan): `--click <selector>`, `--fill <selector>=<nilai>`, `--wait-for <selector>`, `--wait-text <teks>`, `--reload-offline` (reload dengan `setOffline(true)`; TIDAK membuktikan penyajian SW dari cache, lihat bagian "Uji offline service worker"), `--timeout <ms>`.
   - Output: status HTTP, title, jumlah `console.error`/`pageerror` dan HTTP `>= 400` (404 `/favicon.ico` diabaikan), pratinjau teks DOM, serta artefak lengkap `<slug>.log`, `<slug>.dom.txt`, dan `<slug>.png` di `tmp/webcheck/`.
3. **Mode `run` (skenario E2E terstruktur):**
   - Kapan: alur UI/PWA multi-langkah yang perlu diulang sebagai regresi (mis. `T-007` s/d `T-010`).
   - Perintah: `node tools/webcheck.mjs run <path-skenario.mjs>` (modul mengekspor `name` dan `async function run({ page, context, baseUrl, root, timeout })` → `{ pass, fail, logText }`; file skenario TIDAK boleh berpola `*.test.*`).

### Arti kode keluar `webcheck`

- **Kode keluar `0`:** lulus (untuk `spike`/`run` semua cek lulus; untuk `check` HTTP `< 400`, langkah selesai, tanpa `console.error`/`pageerror`/`requestfailed`/HTTP error). Tempel baris `webcheck:` / `webcheck-check:` sampai `RESULT:` beserta kode keluarnya sebagai bukti.
- **Kode keluar `1`:** ada yang gagal atau error browser/HTTP. Baca berkas di `tmp/webcheck/` (`.log`, `.dom.txt`, `.png`), perbaiki akar masalahnya, lalu jalankan ulang (maksimal dua percobaan per gejala; jika masih gagal ikuti bagian "Jika gagal").
- **Kode keluar `2`:** `ENV ERROR:` (mis. Playwright/Chromium belum terpasang di `WEBCHECK_PW_DIR`, argumen tidak valid, atau DB spike gagal dibangun). Jangan memasang paket apa pun sendiri tanpa persetujuan user; laporkan pesan `ENV ERROR` apa adanya ke user.

## Uji offline service worker (agar tidak lulus hampa)

`context.setOffline(true)` TIDAK memutus request yang dikirim service worker (SW). SW yang meneruskan semua request ke jaringan tetap lolos, jadi reload offline yang hijau belum membuktikan penyajian dari cache (`D-028`, mengoreksi `D-026` butir 8; header `no-store` server `webcheck` tidak mengubah ini). Mode `check --reload-offline` hanya memakai `setOffline(true)` dan karena itu TIDAK membuktikan penyajian dari cache; bukti offline SW yang sah hanya dari skenario `run` yang memakai teknik berikut (Playwright 1.52.0):

1. Di LEVEL MODUL skenario (di luar `run`), set `process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1"`. `tools/webcheck.mjs` meng-import modul skenario sebelum meluncurkan browser, jadi tidak perlu `set` di shell dan `tools/` tidak diubah.
2. Sebelum reload offline, pasang `context.route("**/*", handler)`: bila `route.request().serviceWorker()` benar, hitung lalu `route.abort("internetdisconnected")`; selain itu `route.fallback()`. Pertahankan `context.setOffline(true)` untuk request halaman.
3. Cek offline wajib mensyaratkan jumlah request SW yang digagalkan > 0 (contoh: C1 di `tests/browser/pwa_scenario.mjs`), dan semua cek "tersaji offline" dijalankan selagi route aktif.
4. Lepas route (`context.unroute`) sebelum fase online berikutnya.
5. Buktikan cek tidak hampa dengan mutasi sementara pada salinan di `tmp/`: SW tanpa cache atau tanpa satu aset harus memerahkan cek offline yang bersangkutan.

## Format bukti (field Bukti atau laporan)

Tulis bagian terpisah **"Uji web"**:
- **Mode `spike` / `run`:** tempel keluaran `webcheck:` sampai `RESULT:` beserta kode keluar (`0`).
- **Mode `check`:** sebutkan perintah yang dijalankan, tempel keluaran `webcheck-check:` sampai `RESULT:` (status, jumlah error konsol/HTTP, ringkasan DOM) beserta kode keluar (`0`) dan path artefak di `tmp/webcheck/` bila relevan.

## Batasan

- Alur yang butuh **kamera fisik** atau **izin perangkat keras** tidak bisa diuji dengan runner headless ini. Tandai sebagai **"butuh uji manual user"** di `Masalah tersisa`; jangan diklaim lulus.
- Hanya skema `http://`, `https://`, atau path lokal repo yang diizinkan pada mode `check`; skema `file://`/`javascript:` ditolak.
- Jangan mengubah `data/master-komoditas.sqlite` atau `.vscode/mcp.json`.
- Jangan mengklaim lulus untuk halaman/alur yang tidak dijalankan.

## Jika gagal

Diagnosis satu gejala sekali, maksimal dua percobaan per gejala:
- **Kode keluar `1` (`FAIL` / `console.error` / HTTP `>= 400`):** periksa `tmp/webcheck/<nama>.log`, `.dom.txt`, dan `.png`, perbaiki penyebabnya, lalu jalankan ulang.
- **Kode keluar `2` (`ENV ERROR` Playwright/Chromium belum terpasang):** berhenti dan minta persetujuan user untuk memasang Playwright `1.52.0` + Chromium di `<folder home>\spike-runner` (`npm install playwright@1.52.0`, `npx playwright install chromium`; jangan dipasang ke `P:\`).
- **Batas waktu tercapai:** periksa apakah halaman menunggu kondisi yang tidak muncul atau server eksternal tidak terjangkau; sesuaikan `--wait-text`/`--wait-for` atau `--timeout <ms>`.

Jika masih gagal sesudah 2 percobaan, berhenti dan jangan mengarang hasil. Tulis gejala, kode keluar, dan isi `tmp/webcheck/*.log` di `Masalah tersisa`. Coder tetap mengirim handoff dengan catatan "uji web BELUM lulus" agar Reviewer meninjau/menguji; Reviewer yang juga gagal men-set `blocked` dan melapor ke user.

## Opsional: jalur MCP Playwright (`browser_*`)

Hanya dipakai bila tool `browser_*` benar-benar muncul di sesi chat agent dan dibutuhkan diagnosis interaktif tambahan di luar `webcheck`. Rekomendasi untuk user (jangan ubah `.vscode/mcp.json` sepihak): tambahkan `--isolated` pada argumen server `playwright` bila memakainya agar state OPFS/service worker tidak terbawa antar-sesi. Jika memakai jalur ini, pastikan server lokal (`start_process`) dan browser (`browser_close`) selalu ditutup kembali.
