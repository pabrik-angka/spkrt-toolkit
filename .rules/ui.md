# Aturan UI/UX (semua role)

Dibaca saat task menyentuh tampilan, komponen UI. Satu-satunya acuan UI/UX (`D-069`, `D-073`; `AGENTS.md` dihapus). Bila bertentangan dengan skill pihak ketiga, file ini menang.

## Urutan acuan
1. Aksesibilitas: target sentuh >= 44 px, kontras >= 4,5:1, status tidak hanya lewat warna.
2. Keputusan `D-` lalu `.memory/PRODUCT.md` dan `.memory/DESIGN.md`.
3. Arah visual awal dari `ui-ux-pro-max` (`.agents/skills/ui-ux-pro-max/SKILL.md`), tunduk pada kendala PWA offline-first.
4. Skill library komponen terkait (`.agents/skills/shadcn/SKILL.md`, atau skill/MCP library pelengkap yang disetujui user).
5. `impeccable` (`.agents/skills/impeccable/SKILL.md`): rekam sistem acuan, ekstrak pola, normalisasi, dan audit konsistensi.

## Layer komponen & review (`D-073`)
- **Layer dasar:** `shadcn/ui` (`style: base-nova`, primitif `@base-ui/react`, tanpa Radix, `src/components/ui/`). Komponen buatan sendiri (`src/components/common/`) hanya bila `shadcn/ui` dan registry pelengkap tidak menyediakannya, dengan alasan tertulis.
- **Registry pelengkap:** ReUI, KokonutUI, Magic UI, dan sejenisnya berperan menggantikan komponen dasar untuk kasus tertentu. **Penentu pemakaian library di luar `shadcn/ui` adalah USER.**
- **Wajib review agent:** sebelum mengadopsi komponen di luar `shadcn/ui` yang diusulkan USER, agent wajib me-review:
  1. Kompatibilitas dengan `@base-ui/react` (tanpa Radix) dan React 19 / Tailwind 4.
  2. Dependensi baru & ukuran bundle PWA offline (paket npm wajib versi exact, rilis >= 14 hari per `.rules/core.md`).
  3. Keselarasan token semantik `:root`/`.dark` agar tetap satu kesatuan visual.
  4. Aksesibilitas dan target sentuh >= 44 px.
- **Cek komponen terpasang:** sebelum membuat atau menambah komponen UI, wajib periksa dulu apakah komponen sudah terpasang di `src/components/ui/` (atau direktori komponen aktif lainnya).
- **Wajib pakai skill library:** saat membuat atau memodifikasi komponen UI, wajib membaca dan mengikuti skill dari library komponen terkait. Jika skill library pelengkap belum tersedia di `.agents/skills/`, akses dokumentasi/petunjuknya lewat MCP yang terkonfigurasi atau tunggu instalasi skill-nya sebelum implementasi.

## Arah visual awal (`ui-ux-pro-max`)
- Bertugas memberi arah palet, kontras, tipografi, dan aturan gaya di awal sebelum menarik banyak komponen, sehingga komponen lintas library tetap dalam satu kesatuan yang harmonis.
- Tetap tunduk pada kendala produk: tepat dua mode (`:root` terang, `.dark` gelap), tanpa unduhan font eksternal kecuali di-precache Service Worker, tanpa ilustrasi hero, dan kontras >= 4,5:1.
- Komponen dan token yang sudah terpasang (seperti `src/components/ui/button.tsx` dan `src/styles/index.css`) ditinjau terhadap keputusan `ui-ux-pro-max` sebelum dipakai di `T-053` (`D-073`).

## Dasar implementasi (aturan `shadcn/ui` & gaya)
1. Pakai komponen terpasang (`Dialog`/`AlertDialog`, `Sheet`, `Alert`, `Badge`, `Skeleton`, `sonner` tanpa `next-themes`, dll.); gunakan `variant` dan `size` bawaan. Di tempat pemakaian, `className` hanya untuk tata letak (bukan menimpa warna/tipografi komponen).
2. Warna: selalu token semantik (`bg-background`, `text-foreground`, `text-muted-foreground`, `primary`, `success`, `warning`, `destructive`). Status tidak pernah hanya warna; label teks selalu ada.
3. Jarak & tipografi: pakai `flex`/`grid` dengan `gap-*` (tanpa `space-x-*`/`space-y-*`): `gap-1`-`gap-2` sebaris, `gap-3`-`gap-4` antargrup, `gap-6`-`gap-8` antarbagian. Teks `text-sm` body, `text-xs` meta, tidak lebih kecil.
4. Gerak: komponen terpasang sudah beranimasi, jangan diatur ulang. Milik sendiri: hover `transition-colors`; reveal `duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`; hanya `transform` dan `opacity`; tanpa `transition-all`, bounce, atau stagger pada daftar 20+; maksimal 1 animasi masuk per layar; hormati `prefers-reduced-motion` (`motion-reduce:`).
5. Tiap area data: keadaan kosong dengan aksi (`Empty`), `Skeleton` saat memuat, galat di tempat dengan tombol coba ulang (`Notice` level `error`, `D-116`).

## Animate UI (`D-096`)
Berlaku untuk animasi tambahan; bila berbeda dengan butir 4 di atas atau skill `.agents/skills/animate-ui/SKILL.md`, bagian ini menang.
1. Pakai paket `@animate-ui/react` dan `motion` versi exact (rilis >= 14 hari). Tanpa `@latest`, walau contoh di skill memakainya.
2. Animasi masuk halaman memakai primitif `Effect`/`Effects`: hanya fade dan geser, tanpa blur, zoom, atau pantulan. Satu rangkaian berurutan (mis. kartu Dashboard) dihitung satu animasi masuk.
3. Wajib menghormati `prefers-reduced-motion`: tanpa perpindahan.
4. Komponen `src/components/ui/` tidak diganti ke primitif Animate UI, apalagi massal (`animate all`), tanpa persetujuan USER per komponen.
5. Bar progres RUTA di Dashboard tetap menurut `D-095` butir 1-4.

## Pesan, error, dan peringatan (`D-116`)
Komponen `src/components/common/Notice.tsx` dibuat di `T-099`; pemakaian `Alert` lama dimigrasi di `T-099` dan `T-100`.
1. Pesan yang menetap di halaman atau sheet memakai `Notice`, bukan `Alert` langsung atau teks berwarna.
2. Tingkat: `error` (token `destructive`, ikon `OctagonXIcon`, `role="alert"`), `warning` (token `warning`, ikon `TriangleAlertIcon`, `role="status"`), `info` (netral, ikon `InfoIcon`, `role="status"`). Border ikut warna tingkat.
3. Wajib ikon, judul singkat berisi akibat (mis. "Belum bisa disimpan", "Periksa sebelum menyimpan"), lalu penjelasan dan cara memperbaiki. Warna bukan satu-satunya penanda.
4. Satu `Notice` per tingkat di satu tempat; beberapa pesan menjadi daftar; `error` di atas `warning`.
5. Bila ada perbaikan satu ketuk yang pasti benar, tampilkan tombol aksi di dalam `Notice` (tinggi >= 44 px). Tidak pernah berjalan otomatis.
6. Pesan sesaat memakai toast, galat isian di dekat kolom, tanda per baris memakai `Badge`. Ikon dan warna tingkatnya sama dengan butir 2.
7. Cari komponen yang sudah ada sebelum membuat varian baru.

## Target sentuh 44 px
Ukuran bawaan komponen (mis. `h-8` = 32 px) terlalu kecil untuk petugas lapangan. Ubah ukuran **sekali di file komponen** (`src/components/ui/`), bukan menambal di tiap layar. `shadcn add --overwrite` mengembalikan nilai bawaan: selalu periksa `git diff` sesudah menambah atau memperbarui komponen.

## Peran `impeccable` (`D-073`)
- Skill: `.agents/skills/impeccable/SKILL.md`. Baca `.memory/PRODUCT.md` dan `.memory/DESIGN.md` secara eksplisit (jangan buat salinan di root).
- Tugas:
  1. Merekam sistem visual acuan dari kode nyata (`document` / `init`).
  2. Menarik pola berulang menjadi komponen/token bersama (`extract`).
  3. Menormalkan spasi, radius, dan hierarki yang melenceng (`layout` / `polish`).
  4. Mengaudit dan memoles sisa inkonsistensi visual (`critique` / `audit` / `polish`).
- **Batas revisi:** saat meninjau task, ubah HANYA butir yang menjadi temuan (tanpa refactor atau perapian bagian lain di luar lingkup; temuan di luar task dilaporkan ke `inbox send planner`).
- Temuan yang bertentangan dengan urutan acuan di atas ditolak dengan alasan singkat.
- `document` tidak boleh menimpa `DESIGN.md` tanpa persetujuan user; `live` tidak dijalankan tanpa persetujuan user.
