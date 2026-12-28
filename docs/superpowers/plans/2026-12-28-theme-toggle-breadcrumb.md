# Theme Toggle Lingkaran dan Breadcrumb Satu Baris Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Aturan repo (`START.md`, `.rules/core.md`) menang: Coder tidak commit; Reviewer yang commit.

**Goal:** Mengubah tombol pengalih tema menjadi lingkaran seragam `update-button` dengan transisi reveal Magic UI, dan mengubah breadcrumb kategori menjadi komponen satu baris yang compact dan operable hingga kode 7–10 digit.

**Architecture:** Memasang `@magicui/animated-theme-toggler` via shadcn CLI dan memakainya dalam mode controlled di `ThemeToggle` agar persistensi tetap di `AppProviders` / `src/lib/theme.ts` (`spkrt-theme`). Breadcrumb dipindah dari `SearchPage` ke komponen `CategoryTrail`: tombol akar memakai ikon kaca pembesar (`SearchIcon`), leluhur hanya menampilkan kode, dan level aktif menampilkan kode + nama terpotong pada wadah `flex-nowrap overflow-x-auto` yang tetap satu baris walau dibentangkan atau mencapai kode 7–10 digit.

**Tech Stack:** React 19, TypeScript, Tailwind 4, shadcn/ui (Base UI), Magic UI (`@magicui/animated-theme-toggler`), `lucide-react`, webcheck (Playwright).

**Spec:** `docs/superpowers/specs/2026-12-28-theme-toggle-breadcrumb-design.md`

## Global Constraints

- Tombol tema berbentuk lingkaran seragam `data-role="update-button"` (`variant="outline"`, `size="icon"`, `className="rounded-full"`, 44×44 px).
- Transisi terang/gelap mengikuti Magic UI `animated-theme-toggler` (`variant="circle"`, `duration={400}`).
- Breadcrumb tetap 1 baris, compact, dan operable untuk kode hingga 7–10 digit; semua level tetap dapat diklik.
- Target sentuh `>= 44×44 px`, kontras `>= 4,5:1` di mode terang dan gelap (`.rules/ui.md`).
- Tanpa dependensi npm baru; `lucide-react` tetap `1.89.0`.
- Key simpanan tema tetap `spkrt-theme`; tidak ada key `theme` baru.
- `clip-path` View Transition adalah pengecualian aturan gerak `.rules/ui.md` atas permintaan user (`D-085`).

## Review Focus

- Klik ganda tombol tema selama transisi: klik kedua diabaikan, klik sesudahnya tetap bekerja (Task 1).
- `prefers-reduced-motion: reduce`: tema berganti tanpa View Transition (Task 1).
- Browser tanpa `document.startViewTransition`: tema tetap berganti (Task 1).
- Trail hingga kode 7–10 digit di layar `320 px`: breadcrumb tetap 1 baris (`ol` tinggi `<= 48`, semua `li` sebaris), halaman tidak bergeser ke samping, level aktif terlihat di dalam `ol` (Task 2).
- Nama kategori sedang dibentangkan lalu pindah level: kembali terpotong (`aria-expanded="false"`), dan saat dibentangkan tetap 1 baris (`whitespace-nowrap`) (Task 2).

---

### Task 1 (T-073): Theme toggle lingkaran + transisi Magic UI

**Files:**
- Create (via shadcn CLI): `src/components/ui/animated-theme-toggler.tsx`
- Modify (via shadcn CLI): `src/styles/index.css` (aturan `::view-transition-*`)
- Modify: `src/app/ThemeToggle.tsx`
- Test: `tests/browser/shell_scenario.mjs`, `tests/browser/pwa_scenario.mjs`

**Interfaces:**
- Consumes: `useThemeMode(): { theme: ThemeMode; toggleTheme: () => void }` (`src/app/providers.tsx`), `buttonVariants` (`src/components/ui/button.tsx`).
- Produces: `ThemeToggle()` tanpa props; mempertahankan `data-role="theme-toggle"`, `aria-label="Ubah tema gelap atau terang"`, `title="Ubah tema gelap atau terang"`, `aria-pressed`.

- [ ] **Step 1: Tulis cek gagal di `tests/browser/shell_scenario.mjs`** (tambahkan `S9` dan `S10` sebelum hasil akhir di `shell_scenario.mjs`)

Cek `S9` (lingkaran seragam `update-button`):
```js
const s = await page.evaluate(() => ["update-button", "theme-toggle"].map((r) => {
  const el = document.querySelector(`[data-role="${r}"]`);
  const b = el.getBoundingClientRect();
  return { w: Math.round(b.width), h: Math.round(b.height), radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) };
}));
return [s.every((x) => x.w === 44 && x.h === 44 && x.radius >= 22), JSON.stringify(s)];
```

Cek `S10` (transisi, double-click guard, reduced-motion, fallback):
Bungkus `document.startViewTransition` untuk menghitung panggilan di `window.__vt`, lalu tegaskan:
1. satu klik `theme-toggle`: `__vt === 1` dan class `dark` pada `<html>` berbalik (tunggu perubahan selesai dengan `waitForFunction`);
2. dua klik beruntun (`el.click(); el.click()` dalam satu `evaluate`): `__vt` hanya bertambah 1;
3. setelah `document.documentElement.dataset.magicuiThemeVt` hilang, klik berikutnya kembali membalik class `dark`;
4. `await page.emulateMedia({ reducedMotion: "reduce" })`: klik membalik class `dark` dan `__vt` tidak bertambah;
5. `document.startViewTransition = undefined`: klik tetap membalik class `dark`.
Kembalikan `await page.emulateMedia({ reducedMotion: "no-preference" })` di akhir.

- [ ] **Step 2: Jalankan build dan skenario untuk memastikan cek gagal**

Run: `npm run build` lalu `node tools/webcheck.mjs run tests/browser/shell_scenario.mjs --root dist`
Expected: kode keluar `1`; `S9` dan `S10` FAIL.

- [ ] **Step 3: Pasang komponen `@magicui/animated-theme-toggler`**

Run: `npx --no-install shadcn add @magicui/animated-theme-toggler`
Periksa `git diff package.json package-lock.json src/components/ui/button.tsx src/styles/index.css` dan baca `src/components/ui/animated-theme-toggler.tsx`:
- Pastikan `package.json`, `package-lock.json`, dan `src/components/ui/button.tsx` tidak berubah.
- Pastikan tidak ada `: any`, `as any`, `@ts-ignore`, atau `innerHTML` di `animated-theme-toggler.tsx` (`tests/test_architecture.test.ts`).

- [ ] **Step 4: Perbarui `src/app/ThemeToggle.tsx`**

Render `AnimatedThemeToggler` dengan `theme={theme}`, `onThemeChange={toggleTheme}`, `variant="circle"`, `duration={400}`, `className={buttonVariants({ variant: "outline", size: "icon", className: "rounded-full" })}`, `data-role="theme-toggle"`, `aria-label="Ubah tema gelap atau terang"`, `title="Ubah tema gelap atau terang"`. Hapus impor `MoonIcon`, `SunIcon`, dan `Button` yang tidak dipakai. Jangan ubah isi `src/components/ui/animated-theme-toggler.tsx`.

- [ ] **Step 5: Sesuaikan `tests/browser/pwa_scenario.mjs` A1**

Karena perubahan class `.dark` terjadi di callback `startViewTransition` (asinkron terhadap `.click()`), tambahkan `await page.waitForFunction(() => !document.documentElement.classList.contains("dark"), null, { timeout: ACT_MS })` sebelum `snap()` sesudah klik pertama, dan `await page.waitForFunction(() => document.documentElement.classList.contains("dark"), null, { timeout: ACT_MS })` sebelum `snap()` sesudah klik kedua.

- [ ] **Step 6: Verifikasi penuh Task 1**

Run: `npm run typecheck`, `npm test`, `npm run build`, `node tools/webcheck.mjs run tests/browser/shell_scenario.mjs --root dist`, dan `node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs --root dist`.
Expected: semua kode keluar `0`.

---

### Task 2 (T-074): Breadcrumb satu baris dengan ikon kaca pembesar (`CategoryTrail`)

**Files:**
- Create: `src/features/search/ui/CategoryTrail.tsx`
- Modify: `src/features/search/ui/SearchPage.tsx` (ganti blok `<Breadcrumb data-role="breadcrumbs">` dan bersihkan impor `Breadcrumb*`/`Fragment` yang tak terpakai)
- Test: `tests/browser/search_scenario.mjs`

**Interfaces:**
- Consumes: `snapshot.breadcrumbs: { kode: string; nama?: unknown }[]`, `controller.selectHierarchy(kode: string | null)`.
- Produces: `CategoryTrail({ trail, onSelect }: { trail: { kode: string; nama?: unknown }[]; onSelect: (kode: string | null) => void })` (`src/features/search/ui/CategoryTrail.tsx`).

- [ ] **Step 1: Tulis grup gagal `BT1` dan `BT2` di `tests/browser/search_scenario.mjs`**

Tambahkan `BT1` setelah `B2` (saat berada di KELAS `0111`) untuk viewport `390×844` dan `320×844`, lalu kembalikan ke `390×844` sebelum `B3`:
- Tinggi `[data-role="breadcrumbs"] ol` `<= 48`;
- Semua `ol > li` memiliki titik tengah vertikal (`top + height / 2`) yang sama (selisih `<= 2 px`);
- `documentElement.scrollWidth <= documentElement.clientWidth`;
- Semua `button` di dalam `[data-role="breadcrumbs"]` berukuran `>= 44×44 px`;
- `crumb-root` memuat `<svg>` (ikon kaca pembesar) dan `aria-label="Semua kelompok"`;
- Teks `[data-role="crumb"]` = `["01", "011"]`;
- `[data-role="crumb-current"]` memuat `0111`, `aria-current="page"`, dan berada di dalam area terlihat kotak `ol`.
- Klik `crumb-current`: `aria-expanded="true"`, teks penuh `SEREAL DAN PRODUK SEREAL` terlihat dalam mode `whitespace-nowrap` (bukan wrap), dan tinggi `ol` tetap `<= 48` (masih 1 baris).
- Klik `crumb` `011`: `crumb-current` memuat `011` dan `aria-expanded="false"`. Lalu klik lagi baris pertama untuk kembali ke `0111` sebelum `B3`.

Tambahkan `BT2` di bagian akhir `search_scenario.mjs` (menggunakan `window.__search.start({ fetchImpl })` dengan dokumen `hierarchy.json` sintetis berjenjang 2 → 3 → 4 → 7 → 10 digit, turun sampai kode 10 digit pada viewport `320×844`):
- Tinggi `ol` `<= 48`, semua `ol > li` sebaris (selisih tengah `<= 2 px`), `documentElement.scrollWidth <= clientWidth`;
- Semua `[data-role="crumb"]` berisi kode saja (`["01", "011", "0111", "0111001"]`) dan bisa diklik (`>= 44 px`);
- `[data-role="crumb-current"]` memuat kode 10 digit dan tergulir sehingga kanan/kirinya masuk di dalam kotak `ol` (`olRect.left <= curRect.left` atau terlihat dalam rentang `ol`).
- Klik salah satu leluhur (`0111`) berpindah ke level tersebut, lalu pulihkan `window.__search.start()` di akhir bila perlu sebelum selesai.

- [ ] **Step 2: Jalankan build dan skenario untuk memastikan `BT1`/`BT2` gagal**

Run: `npm run build` lalu `node tools/webcheck.mjs run tests/browser/search_scenario.mjs --root dist`
Expected: kode keluar `1`; `BT1` dan `BT2` FAIL.

- [ ] **Step 3: Implementasi `CategoryTrail` di `src/features/search/ui/CategoryTrail.tsx` dan pasang di `SearchPage.tsx`**

Gunakan primitif `Breadcrumb`, `BreadcrumbList`, `BreadcrumbItem`, `BreadcrumbSeparator` dari `@/components/ui/breadcrumb` (`className` hanya untuk tata letak):
- `Breadcrumb`: `data-role="breadcrumbs"`, `aria-label="Jejak kategori"`, `className="py-1"`.
- `BreadcrumbList`: ref ke `<ol>`, `className="flex-nowrap gap-0.5 overflow-x-auto"`.
- Akar (`crumb-root`): `<Button type="button" variant="ghost" size="icon" data-role="crumb-root" aria-label="Semua kelompok" title="Semua kelompok" onClick={() => onSelect(null)}>` berisi `<SearchIcon aria-hidden="true" />`, `<BreadcrumbItem className="shrink-0">`.
- Leluhur (`idx < trail.length - 1`): `<BreadcrumbItem className="shrink-0">`, `<Button type="button" variant="ghost" size="xs" data-role="crumb" aria-label={`${crumb.kode} ${nama}`} title={`${crumb.kode} ${nama}`} className="min-w-11 font-mono tabular-nums" onClick={() => onSelect(crumb.kode)}>{crumb.kode}</Button>`.
- Level aktif (`idx === trail.length - 1`): `<BreadcrumbItem className="min-w-36 flex-1">`, `<Button type="button" variant="ghost" size="xs" data-role="crumb-current" aria-current="page" aria-expanded={expanded} className="w-full min-w-0 justify-start font-mono tabular-nums" onClick={() => setExpanded((v) => !v)}>` dengan `<span className={cn(expanded ? "whitespace-nowrap" : "truncate")}>{`${crumb.kode} ${nama}`}</span>`.
- Efek saat trail berubah (atau `key={snapshot.currentKode}` di `SearchPage.tsx` + `useEffect`): reset `expanded` ke `false` dan gulir `ol.scrollLeft = ol.scrollWidth`.
- Pastikan tanpa komentar berisi URL `http://`/`https://` atau class `space-x-*`/`space-y-*` (`tests/test_search_view.test.ts`).

Di `src/features/search/ui/SearchPage.tsx`: ganti blok `<Breadcrumb data-role="breadcrumbs">...</Breadcrumb>` dengan:
`<CategoryTrail key={snapshot.currentKode} trail={snapshot.breadcrumbs} onSelect={(kode) => void controller.selectHierarchy(kode)} />`
dan hapus impor `Breadcrumb*` serta `Fragment` yang tidak terpakai.

- [ ] **Step 4: Verifikasi penuh Task 2**

Run: `npm run typecheck`, `npm test`, `npm run build`, `node tools/webcheck.mjs run tests/browser/search_scenario.mjs --root dist`.
Expected: semua kode keluar `0`.
