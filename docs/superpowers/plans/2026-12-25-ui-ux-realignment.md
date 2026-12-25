# Penyelarasan Arsitektur & Tata Kelola UI/UX (Pra-T-053) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menetapkan arah visual awal dengan `ui-ux-pro-max`, mereset komponen UI yang terpasang ke `shadcn/ui` murni (`base-nova`), menyelaraskan handoff `T-053`, dan menerapkan siklus implementasi + audit `impeccable` untuk migrasi UI/UX.

**Architecture:** `shadcn/ui` (`@base-ui/react`, tanpa Radix) menjadi layer komponen dasar tunggal di `src/components/ui/`, sedangkan registry pelengkap (ReUI, KokonutUI, Magic UI, dll.) hanya menggantikan komponen dasar untuk kasus tertentu atas keputusan user dan review teknis agent (`D-073`). `ui-ux-pro-max` menetapkan palet, kontras, tipografi, dan aturan gaya di awal sebelum komponen ditarik; `impeccable` merekam sistem acuan, mengekstrak pola berulang, menormalkan penyimpangan, dan mengaudit sisa inkonsistensi visual.

**Tech Stack:** TypeScript, Vite, React 19, Tailwind CSS 4, `shadcn/ui` (`base-nova`, `@base-ui/react`), `ui-ux-pro-max`, `impeccable`, `sonner@2.0.8` (saat `T-053`), Node test runner, `tools/webcheck.mjs`.

**Spec:** Keputusan [D-073](../../../.memory/decisions.json), aturan [.rules/ui.md](../../../.rules/ui.md), [.memory/DESIGN.md](../../../.memory/DESIGN.md), [.memory/PRODUCT.md](../../../.memory/PRODUCT.md), dan [.memory/architecture.md](../../../.memory/architecture.md) (serta rujukan migrasi `docs/superpowers/specs/2026-12-22-migrasi-vite-design.md`).

## Global Constraints

- Satu-satunya acuan UI/UX adalah `.rules/ui.md` (`D-069`, `D-073`); `AGENTS.md` dihapus user.
- Layer dasar wajib `shadcn/ui` (`style: base-nova`, primitif `@base-ui/react`, tanpa Radix).
- Registry pelengkap di luar `shadcn/ui` hanya dipakai atas persetujuan user dan wajib lolos review agent (kompatibilitas Base UI, dependensi versi exact berumur >= 14 hari, keselarasan token `:root`/`.dark`, aksesibilitas >= 44 px).
- Wajib mengecek komponen terpasang di `src/components/ui/` sebelum membuat atau menambah komponen, dan wajib membaca/mengikuti skill library terkait (`.agents/skills/shadcn/SKILL.md` atau MCP/skill library pelengkap yang disetujui).
- Target sentuh >= 44 px diterapkan sekali di file komponen (`src/components/ui/`), kontras >= 4,5:1 di mode terang (`:root`) dan gelap (`.dark`), status selalu disertai label teks, tanpa unduhan font eksternal kecuali di-precache SW.
- Simpanan tema lama `spkrt-theme`: `sunset` dibaca gelap, `corporate` dibaca terang; tanpa simpanan mengikuti `prefers-color-scheme`.

## Review Focus

- `src/components/reui/badge.tsx` yang masih mereferensi token `--focus` (belum ada di `src/styles/index.css`) harus bersih sebelum komponen status badge `AppHeader` di `T-053` dibangun.
- Perubahan `ui-ux-pro-max` tidak boleh menyelipkan font eksternal (Google Fonts) tanpa precache SW, dan tidak boleh menurunkan kontras teks kecil/kode komoditas di bawah 4,5:1 pada kedua mode.
- Penambahan komponen lewat `npx shadcn@4.24.1 add` (termasuk `--overwrite`) bisa mengembalikan tinggi bawaan `h-8` (32 px); `git diff` pada `src/components/ui/` wajib diperiksa agar target sentuh >= 44 px tidak hilang.
- `T-053` dan `T-053-koreksi` di inbox Coder masih memuat asumsi ReUI-utama lama (`D-069`), sehingga handoff `T-053` harus diselaraskan sebelum Coder mengeksekusi `T-053`.
- Audit `impeccable` pada tiap task hanya boleh mengubah temuan dalam lingkup task dan tidak boleh menimpa `.memory/DESIGN.md` tanpa persetujuan user.

---

### Task 1: Arah Visual Awal dengan `ui-ux-pro-max` & Revisi `.memory/DESIGN.md`

**Owner:** Planner (disetujui User)

**Files:**
- Read: `.agents/skills/ui-ux-pro-max/SKILL.md`, `.memory/PRODUCT.md`, `src/styles/index.css`, `src/components/ui/button.tsx`
- Modify: `.memory/DESIGN.md`

**Interfaces:**
- Produces: keputusan arah visual (palet semantik `:root`/`.dark`, kontras, tipografi system-stack + monospace kode komoditas, aturan gaya komponen) serta evaluasi apakah token di `src/styles/index.css` dan `src/components/ui/button.tsx` dipertahankan atau direvisi.

- [x] **Step 1: Jalankan pencarian arah visual `ui-ux-pro-max`**

Jalankan di root workspace:
```powershell
python .agents/skills/ui-ux-pro-max/scripts/search.py "field survey utility lookup offline mobile dark mode high contrast" --design-system -p "SPKRT Toolkit"
python .agents/skills/ui-ux-pro-max/scripts/search.py "badge chip label contrast status" --domain ux
python .agents/skills/ui-ux-pro-max/scripts/search.py "touch target mobile accessibility" --domain ux
python .agents/skills/ui-ux-pro-max/scripts/search.py "semantic tokens dark mode" --stack shadcn
```
Expected: keluaran rekomendasi gaya, palet, tipografi, dan anti-pola dari dataset `ui-ux-pro-max`.

- [x] **Step 2: Saring hasil terhadap kendala PWA & review komponen/token terpasang**

Bandingkan rekomendasi `ui-ux-pro-max` dengan kendala `.rules/ui.md` dan `.memory/PRODUCT.md` (system font tanpa unduhan, kontras >= 4,5:1, dua mode `:root`/`.dark`, `base-nova`). Evaluasi secara eksplisit:
1. Apakah token `:root` dan `.dark` di `src/styles/index.css` (termasuk `--primary`, `--success`, `--warning`, `--destructive`, `--muted-foreground`) perlu disesuaikan nilai `oklch(...)`-nya demi kontras >= 4,5:1.
2. Apakah `src/components/ui/button.tsx` perlu penyesuaian varian/ukuran sentuh (`size` / `min-h-11` / `size-11`).

- [x] **Step 3: Perbarui `.memory/DESIGN.md` & minta persetujuan User**

Tulis hasil arah visual final ke `.memory/DESIGN.md` (`D-074`: Theme Sky `sky-700`/`sky-400`, `--font-heading` Montserrat lokal `@fontsource/montserrat@5.3.1`, revisi `src/styles/index.css` dan target sentuh `>= 44 px` di `src/components/ui/button.tsx`) — **disetujui User**.

---

### Task 2: Reset Registry ke `shadcn/ui` & Penyelarasan Token

**Owner:** Coder (setelah Task 1 disetujui User dan handoff dikirim Planner)

**Files:**
- Delete: `src/components/reui/badge.tsx` (dan folder `src/components/reui/`)
- Create: `src/components/ui/badge.tsx` (via `npx shadcn@4.24.1 add badge`)
- Modify: `components.json`, `src/styles/index.css`, `src/components/ui/button.tsx` (bila hasil Task 1 merevisi ukuran/token)
- Test: `tests/test_architecture.test.ts` (pastikan tidak ada impor `@/components/reui` tersisa)

**Interfaces:**
- Consumes: hasil arah visual `.memory/DESIGN.md` dari Task 1 dan skill `.agents/skills/shadcn/SKILL.md`.
- Produces: basis `shadcn/ui` murni (`Button`, `Badge`, token `:root`/`.dark` terverifikasi `ui-ux-pro-max`) siap dipakai `T-053`.

- [ ] **Step 1: Cek komponen terpasang & baca skill `shadcn`**

Baca `.agents/skills/shadcn/SKILL.md` dan periksa isi `src/components/ui/` serta pencarian referensi `reui` di `src/` dan `tests/`.
Expected: hanya `src/components/ui/button.tsx` dan `src/components/reui/badge.tsx` yang ada; tidak ada pemakaian `@/components/reui` di `src/`.

- [ ] **Step 2: Hapus komponen ReUI dan registry `@reui` dari `components.json`**

Hapus `src/components/reui/badge.tsx` dan hapus blok `"registries": { "@reui": ... }` dari `components.json`.

- [ ] **Step 3: Pasang `Badge` dari `shadcn/ui`**

Jalankan:
```powershell
npx shadcn@4.24.1 add badge
```
Expected: `src/components/ui/badge.tsx` terpasang memakai `@base-ui/react` sesuai preset `base-nova`. Cek `git diff` agar tidak menimpa kustomisasi yang tidak diinginkan.

- [ ] **Step 4: Terapkan penyesuaian token `src/styles/index.css` dan target sentuh `src/components/ui/button.tsx`**

Terapkan nilai token `:root`/`.dark` dari Task 1 di `src/styles/index.css`, batasi sumber pindaian Tailwind ke `src/` dan `index.html`, serta sesuaikan ukuran sentuh >= 44 px di `src/components/ui/button.tsx` (bila diputuskan di Task 1).

- [ ] **Step 5: Verifikasi build & tes dasar**

Jalankan:
```powershell
npm run typecheck; npm test; npm run build
```
Expected: ketiga perintah keluar dengan exit code `0`.

---

### Task 3: Penyelarasan Handoff `T-053` & Eksekusi Shell Aplikasi (`T-053`)

**Owner:** Planner (handoff) -> Coder -> Reviewer

**Files:**
- Handoff inbox: `T-053` di inbox Coder (menggantikan acuan ReUI-utama pada `T-053` / `T-053-koreksi` dengan `D-073`)
- Target implementasi `T-053`: `src/app/App.tsx`, `src/app/AppHeader.tsx`, `src/app/AppDrawer.tsx`, `src/app/ThemeToggle.tsx`, `src/app/providers.tsx`, `src/lib/theme.ts`, `src/lib/toast-spec.ts`, `src/components/ui/{button,badge,sheet,sonner}.tsx`, `src/styles/index.css`, `index.html`, `package.json`, `package-lock.json`, `tools/webcheck.mjs`, `tests/browser/shell_scenario.mjs`, `tests/test_{theme,toast,search_view}.test.ts`

- [ ] **Step 1: Planner selaraskan handoff `T-053`**

Perbarui ringkasan/handoff `T-053` agar mengacu ke `D-073`, `.rules/ui.md`, `.memory/DESIGN.md` hasil Task 1, komponen `shadcn/ui` (`Button`, `Badge`, `Sheet`, `sonner@2.0.8` tanpa `next-themes`), dan target sentuh >= 44 px di file komponen `src/components/ui/`.

- [ ] **Step 2: Coder eksekusi `T-053` dengan alur wajib**

Sebelum menambah komponen (`sheet`, `sonner`), cek `src/components/ui/` dan ikuti `.agents/skills/shadcn/SKILL.md`. Tulis `tests/browser/shell_scenario.mjs` (RED -> GREEN) dan verifikasi terhadap `dist/` di lebar 390 px untuk mode terang dan gelap.

- [ ] **Step 3: Verifikasi penuh Reviewer & commit `T-053`**

Jalankan `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, dan `WEBCHECK_ROOT=dist node tools/webcheck.mjs run tests/browser/shell_scenario.mjs`.

---

### Task 4: Siklus Audit `impeccable` & Aturan Komponen Pelengkap (`T-053` s/d `T-056`)

**Owner:** Coder / Reviewer (setiap task UI migrasi: `T-053`, `T-054`, `T-055`, `T-056`)

**Files:**
- Reference: `.agents/skills/impeccable/SKILL.md`, `.rules/ui.md`, `.memory/PRODUCT.md`, `.memory/DESIGN.md`

- [ ] **Step 1: Jalankan `impeccable` pada layar yang selesai dibangun**

Baca `.memory/PRODUCT.md`, `.memory/DESIGN.md`, dan `.agents/skills/impeccable/SKILL.md`. Jalankan `critique` / `audit` / `layout` / `extract` / `polish` pada berkas UI task berjalan.

- [ ] **Step 2: Terapkan perbaikan sebatas temuan dalam lingkup task**

Perbaiki hanya butir temuan yang tidak bertentangan dengan `.rules/ui.md` dan `D-073`; temuan di luar lingkup task dikirim lewat `node tools/memory.mjs send planner`. Jangan menimpa `.memory/DESIGN.md` tanpa persetujuan user.

- [ ] **Step 3: Gerbang komponen registry pelengkap (bila diusulkan User)**

Jika pada task berikutnya user mengusulkan komponen dari ReUI, KokonutUI, Magic UI, atau registry lain:
1. Agent wajib melakukan review teknis sesuai 4 butir di `.rules/ui.md` sebelum menyetujui.
2. Agent wajib membaca skill library komponen terkait (atau mengakses lewat MCP jika skill lokal belum terpasang).
3. Verifikasi ulang `npm run typecheck`, `npm test`, `npm run build`, dan skenario `webcheck.mjs` terkait.
