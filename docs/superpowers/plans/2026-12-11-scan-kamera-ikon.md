# Scan Kamera Ikon (T-012) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tombol Scan Kamera di layar Cari Kode menjadi ikon kamera di dalam kotak cari yang terlihat jelas tetapi belum aktif; menyentuhnya hanya memunculkan keterangan "Scan Kamera segera hadir" sesaat.

**Architecture:** Hanya lapisan view yang berubah: blok `scanButton` di `pages/search/search.js` diganti ikon `<img>` di dalam tombol yang menempel di kanan input (satu pembungkus `relative`), ditambah satu wadah `aria-live` untuk keterangan dengan timer lokal. Controller, `css/app.css`, dan `js/` tidak disentuh. Pembuktian lewat skenario browser (cek A7 diperbarui, grup baru H1-H8).

**Tech Stack:** JavaScript ES module tanpa build, kelas DaisyUI 5 + Tailwind 4 (CDN), uji web `node tools/webcheck.mjs run`, `node --test`.

**Spec:** `.memory/decisions.md` entri `D-022` (amandemen sempit `D-020` butir 2, 5, 8). Baca juga `.memory/DESIGN.md` bagian tata letak dan `.agents/skills/daisyui/SKILL.md` (komponen `btn`, `input`).

## Global Constraints

- Zero Build; tanpa dependensi baru; tanpa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`.
- Warna UI hanya token tema (`D-020` butir 2); satu-satunya pengecualian adalah warna bawaan PNG `assets/icons/camera.png`.
- `doc/` tidak boleh dirujuk saat runtime; ikon dimuat dari `assets/icons/camera.png`.
- Ikon: `alt=""`, `width` dan `height` eksplisit `24`; area sentuh tombol 44 x 44 px.
- `data-role="scan-button"` dipertahankan; atribut `aria-disabled="true"` (BUKAN `disabled`); `aria-label="Scan Kamera (segera hadir)"`.
- Keterangan: teks persis `Scan Kamera segera hadir`, `data-role="scan-hint"`, `aria-live="polite"`, hilang sekitar 2500 ms atau saat mengetik; bukan toast modal (`D-021` butir 4).
- Placeholder input persis `Cari nama, merek, atau kode`.
- Kontras teks keterangan >= 4,5:1 (`D-020` butir 8); viewport uji 390 px, tanpa scroll horizontal.
- Ubah file hanya dengan `edit_file` atau `apply_patch`. Hanya Reviewer yang commit (stage saja).

## Review Focus

- Ikon 404 di harness: `tests/browser/search_check.html` ada di `tests/browser/`, jadi `src` relatif terhadap dokumen salah; `webcheck` menandai 404 sebagai sinyal tak terduga (G1). Harapan: ikon termuat di harness dan di root aplikasi.
- Dua sentuhan berturut-turut: harapan tetap satu elemen `scan-hint`, timer disetel ulang, bukan dua pesan atau pesan yang hilang lebih cepat.
- Pengguna keyboard dan pembaca layar: tombol bukan `disabled` sehingga bisa difokus; Enter memunculkan keterangan; wadah `aria-live` sudah ada di DOM sebelum teks diisi.
- Tata letak 390 px: ikon harus berada di dalam kotak input dan tombol "x" bawaan Chrome (`type="search"`) tidak tertimpa; tidak ada scroll horizontal.
- Keterangan tidak boleh mengubah kueri atau daftar, tidak menggeser baris pertama, dan tidak boleh menutupi baris yang diklik uji berikutnya (B1) sehingga skenario menunggu keterangan hilang sebelum lanjut.

---

### Task 1: Ikon Scan Kamera dan keterangan

**Files:**
- Create: `assets/icons/camera.png` (salinan biner `doc/05. referensi/camera_3608144_warna.png`, 16065 byte)
- Modify: `pages/search/search.js` (blok `scanButton`, `searchBar`, handler `input`, `destroy`)
- Modify: `tests/browser/search_scenario.mjs` (cek A7, grup baru H1-H8 sesudah grup A, komentar kepala 33 menjadi 41)

**Interfaces:**
- Consumes: `el(tag, className, attrs)` dan `mountSearchPage(container, deps)` yang sudah ada di `pages/search/search.js`; hook `data-role="search-input"`, `"hierarchy-row"`, `"komoditas-row"`; pembantu `window.__u.luminance/toRgb/contrastRatio` dan `group(id, labels, fn)` di skenario.
- Produces: hook `data-role="scan-button"` (tombol, berisi `<img>`), `data-role="scan-hint"` (wadah keterangan). Tidak ada ekspor baru; tidak ada perubahan API controller.

- [ ] **Step 1: Perbarui skenario `tests/browser/search_scenario.mjs` (merah dulu)**

  Ubah A7 menjadi `A7 scan-button: ikon kamera termuat, aria-disabled, tanpa teks terlihat, >= 44 px, keterangan tersembunyi`. Lulus bila semuanya benar: `scan-button` ada; `getAttribute("aria-disabled") === "true"` dan `disabled === false`; `textContent.trim() === ""`; `getBoundingClientRect()` lebar dan tinggi >= 44; `img` di dalamnya punya `alt === ""`, `width`/`height` atribut `24`, `complete === true` dan `naturalWidth > 0`; `scan-hint` tidak terlihat (tidak ada, atau teks kosong atau tinggi kotak 0). Catat detail ukuran di keluaran.

  Tambah grup `H` tepat sesudah grup A dan sebelum "Pastikan DB terbuka", dengan label H1-H8 di bawah. Semua tunggu keterangan DAN semua aksi locator (`click`, `focus`, `fill`) di grup ini memakai `timeout` pendek (5000 ms), BUKAN `timeout` runner, agar fase merah tidak menggantung (tombol lama `disabled` membuat `click` menunggu tanpa batas). Keterangan "terlihat" = teks tidak kosong dan tinggi kotak > 0.
  - **H1** satu `page.evaluate` sinkron: catat `top` baris `hierarchy-row` pertama, panggil `scan-button.click()`, lalu ukur: `scan-hint` terlihat dan teksnya memuat `segera hadir`.
  - **H2** kontras `color` teks keterangan terhadap `backgroundColor` miliknya sendiri (harus opaque) >= 4,5 lewat `window.__u.contrastRatio`.
  - **H3** setelah klik itu: nilai `search-input` tetap `""`, `hierarchy-row` tetap 12, `top` baris pertama selisih <= 0,5 px dari sebelum klik.
  - **H4** tata letak 390 px: `document.documentElement.scrollWidth <= clientWidth`; `paddingRight` terhitung `search-input` >= 44 px; rect tombol berada di dalam rect `search-input`; rect keterangan tidak melewati lebar viewport.
  - **H5** klik kedua langsung (di evaluate yang sama): jumlah elemen `[data-role="scan-hint"]` tepat 1.
  - **H6** tunggu keterangan hilang (<= 4000 ms), klik lagi, lalu `locator.fill("b")`: keterangan langsung tak terlihat; kemudian `fill("")` dan tunggu 12 `hierarchy-row` dan 0 `komoditas-row` (kembali ke mode jelajah agar grup B utuh).
  - **H7** klik tombol lewat locator, keterangan terlihat lalu hilang sendiri dalam <= 4000 ms tanpa interaksi.
  - **H8** `locator.focus()` pada `scan-button`, `page.keyboard.press("Enter")`: keterangan terlihat; tunggu hilang (<= 4000 ms) sebelum grup berikutnya.

  Perbarui komentar kepala file dan teks "33 cek" menjadi 41.

- [ ] **Step 2: Jalankan skenario, pastikan MERAH**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar bukan `0`; `FAIL` pada A7 dan H1-H8; `RESULT search_scenario checks=41 pass=32 fail=9`. Catat ekor keluaran mentah di Bukti.

- [ ] **Step 3: Salin ikon**

  Buat folder `assets/icons` bila belum ada, salin biner lewat `run_command` (mis. PowerShell `Copy-Item -LiteralPath 'doc\05. referensi\camera_3608144_warna.png' -Destination 'assets\icons\camera.png'`). Verifikasi: ukuran berkas 16065 byte dan 8 byte pertama signature PNG (`89 50 4E 47 0D 0A 1A 0A`). Jangan memakai `create_file`/`write_file` (teks saja).

- [ ] **Step 4: Implementasikan di `pages/search/search.js`**

  Konstanta tingkat modul: `SCAN_ICON_URL = new URL("../../assets/icons/camera.png", import.meta.url).href` (BUKAN `./assets/...`; resolusi dari modul membuat ikon benar di harness, root aplikasi, dan subpath GitHub Pages; aman diimpor di Node), `SCAN_HINT_MS = 2500`, `SCAN_HINT_TEXT = "Scan Kamera segera hadir"`.

  Perubahan struktur: input dibungkus `div` ber-`relative flex-1 min-w-0`; input `w-full` setinggi 44 px (mis. `h-11`) dengan `padding-right` 44 px (mis. `pe-11`); tombol `scan-button` (`type="button"`, `aria-disabled="true"`, `aria-label` dan `title` sama `Scan Kamera (segera hadir)`, tanpa atribut `disabled`) diposisikan absolut di sisi kanan pembungkus dengan area 44 x 44 px, isinya hanya `<img>` ikon. Tombol memakai gaya terbaca (bukan kelas `btn-disabled`); tidak ada teks terlihat dan tidak ada `sr-only`. `searchBar` tidak lagi memuat tombol terpisah.

  Keterangan: wadah `scan-hint` (`aria-live="polite"`) SELALU ada di DOM di dalam `searchBar` (yang `sticky`, jadi menjadi acuan posisi absolut), diposisikan `absolute` tepat di bawah bilah (`top-full`) agar tidak menggeser daftar, tidak pernah `display:none`; kotak berlatar opaque token tema (padding, border, teks `text-base-content`) hanya ada saat berisi teks, kosong saat tersembunyi.

  Perilaku: `showScanHint()` dipanggil sinkron di handler klik tombol (tanpa `await`/`requestAnimationFrame`), mengisi `SCAN_HINT_TEXT`, mengatur ulang timer `SCAN_HINT_MS`; `hideScanHint()` mengosongkan wadah dan membatalkan timer. Handler `input` pada `searchInput` memanggil `hideScanHint()` sebelum logika debounce yang ada. `destroy()` membatalkan timer keterangan. Placeholder menjadi `Cari nama, merek, atau kode`. `css/app.css`, `pages/search/controller.js`, dan `js/` tidak diubah; bila CSS memang tak terhindarkan, tulis ruling beserta biaya jika salah.

- [ ] **Step 5: Jalankan skenario, pastikan HIJAU**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar `0`, `PASS search_scenario checks=41 pass=41 fail=0`, G1 bersih (tidak ada 404 ikon). Catat angka kontras H2 dan ukuran tombol dari A7 di Bukti.

- [ ] **Step 6: Suite penuh**

  Run: `node --test` (tanpa argumen)
  Expected: `# tests 122`, `# pass 122`, `# fail 0` (tidak ada test Node baru; selisih dari 122 dicatat).
  Run: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`
  Expected: `Ran 30 tests` / `OK`.

- [ ] **Step 7: Stage dan handoff**

  `git add` hanya tiga path: `assets/icons/camera.png`, `pages/search/search.js`, `tests/browser/search_scenario.mjs`. `git_status` memastikan tepat tiga path ter-stage dan `js/`, `data/`, `css/app.css`, `pages/search/controller.js`, `doc/` tidak berubah. Jangan memakai `git add -A`. Kirim handoff ke `.agents/inbox/reviewer.md`.
