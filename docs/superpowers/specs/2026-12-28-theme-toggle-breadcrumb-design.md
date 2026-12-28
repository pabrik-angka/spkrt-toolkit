# Desain Perubahan UI/UX: Theme Toggle Lingkaran & Breadcrumb Satu Baris

**Ukuran:** Perubahan kecil (2 komponen UI terpisah).
**Konteks:** [START.md](../../../START.md), [.rules/ui.md](../../../.rules/ui.md), [.memory/DESIGN.md](../../../.memory/DESIGN.md).

## Tujuan

1. Menyeragamkan tombol pengalih tema (`ThemeToggle`) dengan tombol bulat `update-button` di header dan memberi efek transisi reveal terang/gelap ala Magic UI `animated-theme-toggler`.
2. Mencegah breadcrumb kategori bertumpuk lebih dari 1 baris di layar ponsel (`390 px` / `320 px`) walau level dalam atau kode mencapai 7–10 digit, sambil tetap compact dan semua leluhur bisa diklik.

## Batasan

- Target sentuh `>= 44×44 px`, kontras `>= 4,5:1` di `:root` dan `.dark` (`.rules/ui.md`).
- Tanpa dependensi npm baru (`lucide-react` tetap `1.89.0`, kompatibel `@base-ui/react` + React 19 + Tailwind 4).
- Persistensi tema tetap di `AppProviders` (`src/lib/theme.ts`, key `spkrt-theme`), tanpa key `theme` duplikat.
- Pengecualian aturan gerak `.rules/ui.md`: `clip-path` View Transition pada `AnimatedThemeToggler` disetujui atas permintaan user; tetap menghormati `prefers-reduced-motion: reduce` dan fallback bila `document.startViewTransition` tidak tersedia.

## Pendekatan yang Dipertimbangkan

- **Theme Toggle:** Memasang `@magicui/animated-theme-toggler` via shadcn CLI (`@magicui` di `components.json`) dalam mode controlled (`theme` + `onThemeChange`) ketimbang menulis sendiri logika View Transitions dan koordinat `clip-path`. Memenuhi `.rules/ui.md` karena komponen memakai `<button>` native (tanpa Radix) dan sudah menangani `prefers-reduced-motion`, fractional DPR scaling, serta guard double-click.
- **Breadcrumb:** Memilih **Opsi A** (ikon akar + kode saja untuk leluhur + level aktif `kode nama` terpotong dalam satu baris `flex-nowrap overflow-x-auto`), dibandingkan Opsi B (collapse ellipsis `...` ke dropdown menu yang butuh 2 ketuk untuk naik 1 level). Opsi A menjaga semua level tetap 1 ketuk, langsung muat di `390 px` untuk 3 level hierarki (`KELOMPOK` 2 digit → `SUBKELOMPOK` 3 digit → `KELAS` 4 digit), dan tetap aman satu baris saat trail/kode memanjang sampai 7–10 digit.

## Rancangan

1. **Theme Toggle (`src/app/ThemeToggle.tsx`, `src/components/ui/animated-theme-toggler.tsx`, `src/styles/index.css`):**
   - Pasang `@magicui/animated-theme-toggler` lewat `npx --no-install shadcn add @magicui/animated-theme-toggler` (verifikasi `package.json` dan `button.tsx` tidak berubah).
   - Render `AnimatedThemeToggler` dengan `theme={theme}`, `onThemeChange={toggleTheme}`, `variant="circle"`, `duration={400}`, `className={buttonVariants({ variant: "outline", size: "icon", className: "rounded-full" })}`, `data-role="theme-toggle"`, `aria-label="Ubah tema gelap atau terang"`, `title="Ubah tema gelap atau terang"`.
   - Ikon mengikuti Magic UI (matahari saat gelap, bulan saat terang).
   - Uji `tests/browser/pwa_scenario.mjs` A1 disesuaikan agar menunggu callback View Transition selesai memperbarui class `.dark`, dan `tests/browser/shell_scenario.mjs` menambah cek lingkaran (`44×44 px`, `border-radius >= 22 px`), double-click guard, `prefers-reduced-motion`, serta fallback tanpa `startViewTransition`.

2. **Breadcrumb Satu Baris (`src/features/search/ui/CategoryTrail.tsx`, `src/features/search/ui/SearchPage.tsx`):**
   - Pindahkan breadcrumb ke `CategoryTrail({ trail, onSelect })` memakai primitif `Breadcrumb*` yang sudah ada.
   - `<Breadcrumb data-role="breadcrumbs" aria-label="Jejak kategori">` dan `<BreadcrumbList className="flex-nowrap gap-0.5 overflow-x-auto">`.
   - Akar (`crumb-root`): `Button` `variant="ghost" size="icon"` (`44×44 px`, `shrink-0`) berisi ikon kaca pembesar (`SearchIcon` dari `lucide-react`), `aria-label="Semua kelompok"`.
   - Leluhur (`crumb`): `Button` `variant="ghost" size="xs"` (`min-h-11 min-w-11 shrink-0 font-mono tabular-nums`), teks hanya `crumb.kode`, `aria-label` dan `title` berisi `${crumb.kode} ${nama}`.
   - Level aktif (`crumb-current`): `Button` `variant="ghost" size="xs"` (`min-h-11 min-w-36 flex-1 justify-start`), `aria-current="page"`, `aria-expanded={expanded}`, menampilkan `kode nama` dalam satu baris (`truncate` saat ringkas; saat diketuk menjadi `whitespace-nowrap` di dalam wadah `overflow-x-auto` agar nama utuh bisa dibaca tanpa pernah pecah menjadi 2 baris). State `expanded` di-reset dan `ol` digulir ke ujung kanan (`scrollLeft = scrollWidth`) tiap level berubah.
   - Uji `tests/browser/search_scenario.mjs` memeriksa 1 baris di `390 px` dan `320 px`, target sentuh `>= 44 px`, auto-scroll dengan trail panjang (termasuk simulasi/uji kode 7–10 digit pada `CategoryTrail`), dan toggle nama utuh tetap 1 baris.
