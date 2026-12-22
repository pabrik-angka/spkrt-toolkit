# Drawer: Teks Item Menu Rata Tengah Vertikal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teks setiap item menu drawer ("Pencarian Kode", "Lembar Bantu", "Dokumen LK", "Dokumen S") berada tepat di tengah vertikal item setinggi 44 px, tanpa sisa ruang kosong di bawah teks.

**Architecture:** Item `menu` DaisyUI berupa grid ber-`align-content: flex-start`; dengan `min-h-11` baris grid menempel di atas dan sisa tinggi jatuh di bawah teks (dugaan akar, diukur lebih dulu di Step 2). Perbaikan memakai utilitas Tailwind `content-center` lewat varian yang sudah dipakai pada `<ul class="menu">` (`[&_li>*]:rounded-none`). Tinggi 44 px TIDAK disusutkan.

**Tech Stack:** HTML + DaisyUI 5 + Tailwind 4 (CDN), skenario Playwright via `node tools/webcheck.mjs run`.

**Spec:** Review user atas screenshot drawer (`drawer-review.jpeg`, sesi Planner 2026-12-18) dan `D-050`; `.memory/DESIGN.md` bagian Layout; `.memory/PRODUCT.md` bagian Accessibility (target sentuh >= 44 px).

## Global Constraints

- Tinggi tiap item menu (`nav-cari`, `nav-lembar`, `nav-lk`, `nav-s`) tetap `>= 44 px` (PRODUCT Accessibility, D-047).
- Tanpa warna, radius, ikon, atau teks baru; hook `data-role` tidak berubah (D-047, D-048).
- Perilaku tidak berubah: Pencarian Kode default, "Lembar Bantu" membuka/menutup tanpa menutup drawer atau mengganti panel (D-048).
- `sw.js`: `SHELL_VERSION` naik ke `v10` (D-050 butir 3; `index.html` ada di precache).

## Review Focus

- Item aktif `nav-cari` (latar `menu-active`): teks tetap di tengah, bukan hanya item lain.
- `nav-lembar` (elemen `summary`) saat terbuka dan saat tertutup: sama-sama di tengah.
- Submenu `nav-lk` dan `nav-s` (menjorok `ms-6`, tanpa ikon): di tengah; ikon di `nav-cari` dan `nav-lembar` sejajar dengan teksnya.
- Dua tema (`corporate`, `sunset`): hasil sama; tidak ada perubahan warna.
- Perbaikan tidak membuat tinggi item < 44 px dan tidak membuat teks terpotong pada lebar layar 320 px.

---

### Task 1: Rata tengah vertikal item menu drawer

**Files:**
- Modify: `index.html` (kelas pada `<ul class="menu ...">`)
- Modify: `sw.js` (`SHELL_VERSION` `v10`)
- Modify: `tests/browser/pwa_scenario.mjs` (cek baru `menuTengah`)
- Modify: `.memory/DESIGN.md` (izin eksplisit hanya untuk bagian Layout: satu kalimat bahwa teks item menu rata tengah vertikal)

**Interfaces:**
- Consumes: hook `data-role` `nav-cari`, `nav-lembar`, `nav-lk`, `nav-s` (sudah ada, D-047/D-048); pola cek ukuran di `pwa_scenario.mjs` yang sudah mengukur `boundingBox()` item dan `span` di dalamnya.
- Produces: cek skenario `menuTengah` (nama persis); tidak ada API lain.

- [ ] **Step 1: Gerbang.** `git_log` memuat `T-029:`; tree bersih (`.memory/` dikecualikan); baca `.memory/DESIGN.md` (Layout), `.agents/skills/daisyui/SKILL.md` (bagian `menu`), dan blok drawer di `tests/browser/pwa_scenario.mjs` (cek ukuran menu yang sudah ada).

- [ ] **Step 2: Tulis cek `menuTengah` di `tests/browser/pwa_scenario.mjs`** (drawer terbuka, lebar 390 px). Untuk tiap hook `nav-cari`, `nav-lembar`, `nav-lk`, `nav-s`: ambil `boundingBox()` item dan `getBoundingClientRect()` elemen `span` teks di dalamnya; selisih `|pusatY(item) - pusatY(span)|` harus `<= 1` px. Cek gagal bila salah satu hook melebihi, dan pesan gagal memuat keempat selisih terukur.

- [ ] **Step 3: Buktikan MERAH.** Jalankan `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs`. Harapan: tepat `menuTengah` gagal, selisih terukur kira-kira 4 sampai 6 px pada keempat item. Catat angka di Bukti (ini bukti dugaan akar). Bila selisih sudah `<= 1` px, BERHENTI: dugaan akar salah; set `blocked` dan lapor ke Planner dengan angka terukur dan tangkapan layar (`webcheck check index.html`), jangan menebak perbaikan lain.

- [ ] **Step 4: Perbaiki di `index.html`.** Pada `<ul class="menu w-full gap-1 p-0 ...">`, tambahkan varian `[&_li>*]:content-center` dan `[&_summary]:content-center` di samping `[&_li>*]:rounded-none [&_summary]:rounded-none`. `min-h-11` pada item tidak diubah. Bila utilitas tidak menang atas aturan DaisyUI (selisih tetap > 1 px), pasang `content-center` langsung pada tiap item dan catat sebagai Ruling.

- [ ] **Step 5: Naikkan `SHELL_VERSION` di `sw.js` ke `v10`.** Cari `v9` di `tests/` (`search_file`); sesuaikan hanya pin versi yang ada, tanpa mengubah logika tes.

- [ ] **Step 6: Perbarui `.memory/DESIGN.md`** bagian Layout: satu kalimat bahwa teks item menu drawer rata tengah vertikal dalam tinggi >= 44 px.

- [ ] **Step 7: Verifikasi.** `node --test tests/*.test.js` exit 0 (laporkan jumlah sebenarnya); `webcheck run` untuk `pwa_scenario.mjs` hijau pada minimal 3 run berturut-turut, lalu `search_scenario.mjs` dan `scan_scenario.mjs` satu per satu exit 0; `git diff --cached --check` exit 0; tepat empat path di atas ter-stage, tanpa commit.

- [ ] **Step 8: Handoff ke Reviewer** (`.agents/inbox/reviewer.md`, Putaran 0) dengan Bukti lengkap: `git_status` awal, selisih terukur sebelum dan sesudah perbaikan, ekor output tiap perintah, ringkasan diff. Mutasi sementara untuk Reviewer: hapus `[&_li>*]:content-center` lalu `menuTengah` harus merah.
