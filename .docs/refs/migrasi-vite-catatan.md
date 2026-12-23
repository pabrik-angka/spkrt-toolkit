# Catatan Review T-050 untuk Task Migrasi Berikutnya

Sumber: laporan Reviewer T-050. Planner WAJIB memasukkan butir ini ke handoff terkait.

## T-051 (pindah logika murni)
- `db.js` harus memakai `new Worker(new URL(...))` literal agar Vite membundel worker (diuji lulus oleh Reviewer).

## Temuan non-blok review T-051
- T-057: `tests/browser/pwa_scenario.mjs` masih memuat path lama, dan `sw.js` tidak ada di branch (`D-070` tidak menyebut skenario ini).
- Komentar header berkas yang dipindah masih menyebut path lama (rapikan di T-059).
- `vite build` baru memuat kerangka React; modul yang dipindah hanya terverifikasi lewat `node --test` dan webcheck.
- Hentikan dev server sebelum `npm ci` (EPERM merusak `node_modules` sebagian).

## T-053 (rangka aplikasi dan tema)
- Ukuran CSS build turun dari 67,67 kB ke 42,85 kB setelah folder skill dihapus. Dugaan (belum dibuktikan): Tailwind memindai di luar `src/`. Batasi sumber pindaian ke `src/` (dan `index.html`), lalu bandingkan ukuran build.
- Ikuti `.rules/ui.md` dan `D-069`: tanpa tema `corporate`/`sunset` (menimpa plan Task 4). Mode terang `:root`, gelap `.dark` (`@custom-variant dark` ke `.dark`); simpanan lama `sunset` dibaca gelap.
- Naikkan ukuran tombol/kontrol ke >= 44 px di file komponen.
- Token `focus` belum ada di `src/styles/index.css`.

## Gerbang tree bersih T-051
- `.vscode/mcp.json`, `skills-lock.json`, `.mcp.json`, `AGENTS.md` milik user belum di-commit. Keputusan user diperlukan sebelum Coder mulai.
