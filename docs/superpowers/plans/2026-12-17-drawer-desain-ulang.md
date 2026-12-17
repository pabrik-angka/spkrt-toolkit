# Desain Ulang Drawer (T-031) - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (atau subagent-driven-development). Langkah memakai checkbox.

**Goal:** Drawer memakai blok merek, menu DaisyUI tanpa padding/radius, dan submenu "Lembar Bantu".

**Architecture:** Hanya markup `index.html` dan cek skenario. `js/app.js` tidak berubah: `data-role` navigasi dan panel dipertahankan.

**Tech Stack:** HTML, DaisyUI 5 + Tailwind 4 (CDN), service worker.

**Spec:** `.memory/decisions.md` D-047 (mengamandemen D-043 butir 2).

## Global Constraints

- Tanpa dependensi baru (tanpa iconify, simplebar, collapse); ikon SVG inline `currentColor`.
- Komponen dan warna DaisyUI; kontras teks >= 4,5:1 di `corporate` dan `sunset`; target sentuh >= 44 px; baca `.agents/skills/daisyui/SKILL.md`.
- Teks UI disalin persis: "SPKRT Toolkit", "Pencarian Kode", "Lembar Bantu", "Dokumen LK", "Dokumen S".
- `SHELL_VERSION` menjadi `v7`.
- Kredit pembuat tidak ditampilkan. Tombol dan label update bukan bagian task ini (T-029).

## Review Focus

- Menyentuh "Lembar Bantu": drawer tetap terbuka dan panel tidak berganti.
- Offline sesudah pasang: ikon merek tetap tampil (dari precache).
- Layar pendek (lanskap): semua item dan kaki drawer tetap terjangkau dengan gulir.
- Tema `sunset`: merek, judul "Lembar Bantu", dan item aktif tetap terbaca.

---

### Task 1 (T-031): Drawer

**Files:**
- Modify: `index.html`, `sw.js`, `tests/browser/pwa_scenario.mjs`, `.memory/DESIGN.md`, `.memory/PRODUCT.md`

**Interfaces:**
- Consumes: `nav-cari`, `nav-lk`, `nav-s`, `panel-*`, `drawer-footer` dari T-027 (nama tidak berubah).
- Produces: `data-role="drawer-brand"`, `data-role="nav-lembar"`.

Susunan `aside` (dari atas):

1. `div[data-role="drawer-brand"]`: `img src="./assets/icons/icon-192.png" alt=""` 32 px + teks "SPKRT Toolkit" tebal; di bawahnya garis pemisah.
2. `ul.menu` dengan `w-full p-0 [&_li>*]:rounded-none`:
   - `li` > `button[data-role="nav-cari"]` (ikon lup, bawaan aktif).
   - `li` > `details[open]` > `summary[data-role="nav-lembar"]` (ikon dokumen + "Lembar Bantu", `min-h-11`; hanya buka-tutup, tidak berpindah halaman) + `ul` berisi `nav-lk` dan `nav-s`, tanpa ikon (D-048).
3. `drawer-footer` tidak berubah.

- [ ] Perluas cek A2 di `pwa_scenario.mjs` (dengan drawer terbuka):

```js
assert(brandText === "SPKRT Toolkit" && brandImg.naturalWidth === 192);
assert(menuPadding === "0px" && navCariRadius === "0px");
assert(lembar.tagName === "SUMMARY" && lembar.parentElement.tagName === "DETAILS");
assert(lembar.parentElement.open === true && lembar.getBoundingClientRect().height >= 44);
assert(lembar.parentElement.querySelectorAll(":scope > ul button").length === 2);
assert(navLk.querySelector("svg") === null && navS.querySelector("svg") === null);
assert(navLkText.x > navCariText.x); // menjorok; ukur x elemen <span>
// klik nav-lembar: nav-lk dan nav-s tersembunyi; app-drawer tetap checked, panel-cari tetap terlihat
// klik nav-lembar lagi: nav-lk dan nav-s terlihat kembali
```

  Tinggi `nav-*` >= 44 px dan cek A4 tetap berlaku.

- [ ] `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs` -> FAIL pada A2.
- [ ] Ubah `index.html` sesuai susunan di atas; `sw.js`: `SHELL_VERSION = "v7"`.
- [ ] Jalankan lagi skenario yang sama -> PASS.
- [ ] Perbarui bagian drawer di `.memory/DESIGN.md` dan `.memory/PRODUCT.md`.
- [ ] Gerbang: `node --test` exit 0, lalu `node tools/webcheck.mjs run tests/browser/{pwa,search,scan}_scenario.mjs` satu per satu, semua exit 0 (EPERM: D-028 butir 5). Commit (Reviewer): `T-031: desain ulang drawer`.
