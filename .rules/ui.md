# Aturan UI/UX (semua role)

Dibaca saat task menyentuh tampilan. Satu-satunya acuan UI/UX (`D-069`). Bila berbeda dengan `AGENTS.md`, skill ReUI, shadcn, atau impeccable, file ini menang.

## Urutan acuan
1. Aksesibilitas: target sentuh >= 44 px, kontras >= 4,5:1, status tidak hanya lewat warna.
2. Keputusan `D-` lalu `.memory/PRODUCT.md` dan `.memory/DESIGN.md`.
3. Aturan ReUI (bagian "Dasar").
4. impeccable (mode Operate): tata letak, hierarki, teks, UX.

## Komponen
- Urutan: ReUI (`src/components/reui`), lalu shadcn (`src/components/ui`) bila ReUI tidak punya. Buatan sendiri hanya bila keduanya tidak punya, dengan alasan tertulis.
- Primitif Base UI, tanpa Radix (`D-059`).
- KokonutUI khusus komponen beranimasi.

## Dasar (aturan ReUI)
1. Pakai komponen terpasang: tabel `data-grid`, filter `filters`, papan `kanban`, modal `Dialog`/`AlertDialog`, toast `sonner`. Di tempat pemakaian jangan mengatur tinggi, radius, padding, bayangan, atau gerak; pakai `size`, `variant`, `spacing`.
2. Warna: token semantik. Status: `Badge` dari ReUI (mis. `variant="success-light"`) ukuran bawaan, atau varian `Alert`. Palet mentah hanya untuk identitas kategori, lengkap dengan pasangan `dark:`.
3. Jarak: `gap-*` pada induk: `gap-1`-`gap-2` sebaris, `gap-3`-`gap-4` antargrup, `gap-6`-`gap-8` antarbagian. Teks `text-sm`, meta `text-xs`, tidak lebih kecil; jangan ubah ukuran `FrameTitle`/`CardTitle`.
4. Gerak: komponen terpasang sudah beranimasi, jangan diatur ulang. Milik sendiri: hover `transition-colors`; reveal `duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`; hanya `transform` dan `opacity`; tanpa `transition-all`, bounce, atau stagger pada baris tabel/daftar 20+; maksimal 1 animasi masuk per layar; `MotionConfig reducedMotion="user"` dan `motion-reduce:`.
5. Tiap area data: keadaan kosong dengan aksi, `Skeleton` saat memuat, galat di tempat dengan tombol coba ulang.
6. Sebelum menulis UI, tulis rencana dari `.agents/skills/reui/SKILL.md`; sebelum selesai, jalankan self-check-nya pada file yang diubah (maksimal 2 putaran). Bila folder itu tidak ada, panggil tool MCP ReUI `get_agent_skill`.

## Target sentuh 44 px
Ukuran bawaan (`h-8` = 32 px) terlalu kecil. Ubah ukuran **sekali di file komponen** (`src/components/ui`, `src/components/reui`), bukan di tiap layar. Ini satu-satunya pengecualian butir 1. `shadcn add --overwrite` mengembalikan nilai bawaan: periksa `git diff` sesudah menambah komponen.

## Animasi (KokonutUI)
- Untuk dashboard, atau komponen lain yang butuh animasi dengan alasan tertulis di handoff.
- Tetap tunduk pada batas gerak butir 4. `motion` (Framer Motion) boleh hanya sebagai dependensi komponen KokonutUI yang dipilih.
- Paket baru mengikuti aturan instal di `.rules/core.md` (versi exact, rilis >= 14 hari).

## impeccable
- Skill: `.agents/skills/impeccable/SKILL.md`. Baca `.memory/PRODUCT.md` dan `.memory/DESIGN.md` secara eksplisit (skill mencarinya di root; jangan buat salinan di root).
- Peran: meninjau (`critique`, `audit`, `polish`). Tidak mengganti pustaka komponen, token, atau arah visual.
- **Sesudah review, ubah HANYA butir yang menjadi temuan.** Tanpa refactor, desain ulang, atau perapian bagian lain. Temuan di luar lingkup task dilaporkan lewat `inbox send planner`.
- Temuan yang bertentangan dengan urutan acuan di atas ditolak dengan alasan singkat.
- `document` tidak boleh menimpa `DESIGN.md` tanpa persetujuan user; `live` tidak dijalankan tanpa persetujuan user.
