# Filter Kualitas Ikon Lup (T-013) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kotak "Filter variasi kualitas" di modal kualitas tampil seperti kotak cari utama: setinggi 44 px dengan ikon lup dekoratif di dalamnya, sisi kiri.

**Architecture:** Hanya lapisan view yang berubah: `filterInput` di `pages/search/search.js` dibungkus `div` `relative`, diberi tinggi 44 px dan `padding-left` 44 px, ditambah satu pembungkus ikon dekoratif (`pointer-events-none`) berisi `<img>`. Controller, `css/app.css`, `js/`, dan logika filter tidak disentuh. Pembuktian lewat skenario browser (grup baru I1-I4).

**Tech Stack:** JavaScript ES module tanpa build, kelas DaisyUI 5 + Tailwind 4 (CDN), uji web `node tools/webcheck.mjs run`, `node --test`.

**Spec:** `.memory/decisions.md` entri `D-023` (amandemen sempit `D-022` butir 4 dan butir 6). Baca juga `.memory/DESIGN.md` bagian tata letak dan `.agents/skills/daisyui/SKILL.md` (komponen `input`), dan pelajari pola ikon kamera pada `pages/search/search.js` (T-012).

## Global Constraints

- Zero Build; tanpa dependensi baru; tanpa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`.
- Warna UI hanya token tema (`D-020` butir 2); pengecualian HANYA dua ikon PNG: `assets/icons/camera.png` dan `assets/icons/search.png` (`D-023` butir 4).
- `doc/` tidak boleh dirujuk saat runtime; ikon dimuat dari `assets/icons/search.png`.
- Ikon: `alt=""`, `width` dan `height` eksplisit `24`; area ikon 44 x 44 px; dekoratif: bukan tombol, tanpa `tabindex`, `pointer-events-none`.
- Kotak filter: `data-role="kualitas-filter"` dipertahankan; `type="search"`, `autocomplete="off"`, `aria-label` persis `Filter variasi kualitas`, placeholder persis `Filter variasi kualitas…` (karakter elipsis tunggal `…`); tinggi 44 px (`h-11`), `padding-left` 44 px (`ps-11`), `font-mono w-full`, tanpa `input-sm`.
- Hook baru: `data-role="kualitas-filter-icon"` pada pembungkus ikon.
- Viewport uji 390 px; tanpa scroll horizontal pada `modal-box`.
- Ubah file hanya dengan `edit_file` atau `apply_patch`. Hanya Reviewer yang commit (stage saja).

## Review Focus

- Ikon 404 di harness: `tests/browser/search_check.html` ada di `tests/browser/`, jadi `src` relatif terhadap dokumen salah; `webcheck` menandai 404 sebagai sinyal tak terduga (G1). Harapan: ikon termuat di harness dan di root aplikasi (`src` dihitung dari `import.meta.url`).
- Sentuhan pada ikon: harapan sentuhan memfokuskan kotak filter (bukan area mati). Pelajaran T-012: DaisyUI memberi `pointer-events: none` pada kontrol `aria-disabled`; di sini ikon bukan kontrol, tetapi hasil sentuhan nyata harus dibuktikan dengan `elementFromPoint` dan klik mouse (I3), bukan `element.click()`.
- Tombol "x" bawaan Chrome (`type="search"`) tidak boleh tertimpa ikon dan teks yang diketik tidak boleh masuk ke bawah ikon (`padding-left` >= 44 px; I4).
- Daftar variasi panjang: kotak filter tidak boleh menyusut di bawah 44 px saat `modal-box` mencapai `max-h-[85vh]` (pembungkus `shrink-0`; I1 diukur saat daftar termuat).
- Filter tetap berfungsi: skenario D6 (`fill("zzzqqq")` memunculkan `kualitas-empty`) harus tetap lulus tanpa diubah.

---

### Task 1: Ikon lup pada kotak Filter variasi kualitas

**Files:**
- Create: `assets/icons/search.png` (salinan biner `doc/05. referensi/search_5948534_hitam.png`, 12426 byte)
- Modify: `pages/search/search.js` (blok `filterInput` dan `modalBox.append`, konstanta modul)
- Modify: `tests/browser/search_scenario.mjs` (grup baru I1-I4 sesudah grup `D1-D2`, komentar kepala 41 menjadi 45)

**Interfaces:**
- Consumes: `el(tag, className, attrs)` di `pages/search/search.js` (atribut `role` menjadi `data-role`); `filterInput` dan `modalBox` yang sudah ada; di skenario: `group(id, labels, fn)`, `kualTarget`, `page`, dan modal yang sudah terbuka pada titik sisip.
- Produces: hook `data-role="kualitas-filter-icon"` (pembungkus ikon berisi `<img>`); `data-role="kualitas-filter"` tetap. Tidak ada ekspor baru; tidak ada perubahan API controller.

- [ ] **Step 0: Gerbang tree bersih**

  Jalankan `git_status`. Syarat: `T-012` sudah di-commit Reviewer, yaitu `assets/icons/camera.png` sudah ter-track, `pages/search/search.js` dan `tests/browser/search_scenario.mjs` TIDAK berstatus staged atau modified (`.memory/` dikecualikan). Bila masih staged atau modified, berhenti dan lapor ke user: `T-013` menunggu commit `T-012` (`D-023` butir 6). Catat `git_status` awal di Bukti.

- [ ] **Step 1: Tambah grup I1-I4 di `tests/browser/search_scenario.mjs` (merah dulu)**

  Sisipkan `await group("I1-I4", [...], async () => {...})` tepat sesudah grup `D1-D2` dan sebelum grup `D3-D4` (modal sudah terbuka dan `kualitas-row` sudah ada, dipastikan oleh `waitForFunction` sebelum D1-D2). Satu `page.evaluate` mengukur semua elemen dan TIDAK boleh melempar bila elemen tak ada (agar tiap cek tercatat terpisah di fase merah); sentuhan I3 memakai `page.mouse.click` pada koordinat pusat ikon yang diukur di evaluate. Label dan syarat lulus:
  - **I1** `I1 kualitas-filter terlihat & tinggi >= 44 px`: `getBoundingClientRect().height >= 44` dan `width > 0`; cetak tinggi.
  - **I2** `I2 ikon lup termuat di dalam kotak filter`: `[data-role="kualitas-filter-icon"]` ada; `img` di dalamnya: `getAttribute("alt") === ""`, `getAttribute("width") === "24"`, `getAttribute("height") === "24"`, `complete === true` dan `naturalWidth > 0`.
  - **I3** `I3 sentuh ikon memfokuskan kotak filter; ikon tidak fokusabel`: `document.elementFromPoint(cx, cy)?.dataset.role === "kualitas-filter"` (cx, cy = pusat rect ikon); sesudah `page.mouse.click(cx, cy)`, `document.activeElement?.dataset.role === "kualitas-filter"`; pembungkus ikon tidak punya atribut `tabindex` dan tidak memuat `button, a, [tabindex]`.
  - **I4** `I4 padding kiri >= 44, ikon di dalam input, tanpa scroll horizontal, placeholder & aria-label tetap`: `parseFloat(getComputedStyle(input).paddingLeft) >= 44`; rect ikon berada di dalam rect input (toleransi 0,5 px); `modal-box` (`[data-role="kualitas-modal"] .modal-box`) `scrollWidth <= clientWidth`; `input.getAttribute("placeholder") === "Filter variasi kualitas…"` dan `getAttribute("aria-label") === "Filter variasi kualitas"`.

  Perbarui komentar kepala file: total cek 41 menjadi 45 dan sebut T-013 (`D-023`, plan ini).

- [ ] **Step 2: Jalankan skenario, pastikan MERAH**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar bukan `0`; `FAIL` tepat pada I1-I4; `RESULT search_scenario checks=45 pass=41 fail=4`. Bila jumlah gagal berbeda (cek lulus hampa), perketat cek itu sampai tepat 4. Catat ekor keluaran mentah di Bukti.

- [ ] **Step 3: Salin ikon**

  Salin biner lewat `run_command` (PowerShell `Copy-Item -LiteralPath 'doc\05. referensi\search_5948534_hitam.png' -Destination 'assets\icons\search.png'`); jangan memakai `create_file`/`write_file` (teks saja). Verifikasi: ukuran 12426 byte, 8 byte pertama signature PNG (`89 50 4E 47 0D 0A 1A 0A`), dan SHA-256 identik dengan sumber.

- [ ] **Step 4: Implementasikan di `pages/search/search.js`**

  Konstanta tingkat modul di samping `SCAN_ICON_URL`: `SEARCH_ICON_URL = new URL("../../assets/icons/search.png", import.meta.url).href` (BUKAN `./assets/...`).

  Struktur: `filterField = el("div", "relative min-w-0 shrink-0")` berisi (urutan) pembungkus ikon dan `filterInput`. `filterInput` tetap memakai `el("input", ...)` dengan `role: "kualitas-filter"` dan atribut yang sama, kelas menjadi `input font-mono w-full h-11 ps-11` (hapus `input-sm`). Pembungkus ikon: `el("span", "pointer-events-none absolute inset-y-0 start-0 flex size-11 items-center justify-center", { role: "kualitas-filter-icon" })` berisi `el("img", "size-6", { src: SEARCH_ICON_URL, alt: "", width: 24, height: 24 })`. Di `modalBox.append(...)` ganti `filterInput` dengan `filterField`; variabel `filterInput` dan seluruh pemakaiannya (`.value`, `addEventListener("input")`) tidak berubah. `css/app.css`, `controller.js`, dan `js/` tidak diubah; bila CSS memang tak terhindarkan, tulis ruling beserta biaya jika salah.

- [ ] **Step 5: Jalankan skenario, pastikan HIJAU**

  Run: `node tools/webcheck.mjs run tests/browser/search_scenario.mjs` (`timeout_ms` 400000)
  Expected: kode keluar `0`, `PASS search_scenario checks=45 pass=45 fail=0`, G1 bersih (tidak ada 404 ikon). Catat tinggi kotak filter (I1) dan padding kiri (I4) di Bukti. Skenario `webcheck` tidak menulis log rinci saat lulus; untuk mencatat angka, bungkus sementara di `tmp/` (gitignored) dan hapus sesudahnya.

- [ ] **Step 6: Suite penuh**

  Run: `node --test` (tanpa argumen)
  Expected: `# tests 122`, `# pass 122`, `# fail 0` (tidak ada test Node baru; selisih dari 122 dicatat).
  Run: `C:\DevTools\WinPython\python\python.exe -B -m unittest discover -s tests -p test_*.py`
  Expected: `Ran 30 tests` / `OK`.

- [ ] **Step 7: Stage dan handoff**

  `git add` HANYA tiga path: `assets/icons/search.png`, `pages/search/search.js`, `tests/browser/search_scenario.mjs`. File sumber `doc/05. referensi/search_5948534_hitam.png` (untracked) TIDAK di-stage oleh Coder; Reviewer memutuskan bersama user apakah ikut di-commit (preseden T-009). `git_status` memastikan tepat tiga path ter-stage dan `js/`, `data/`, `css/app.css`, `pages/search/controller.js`, `sw.js` tidak berubah. Jangan memakai `git add -A`. Kirim handoff ke `.agents/inbox/reviewer.md`.
