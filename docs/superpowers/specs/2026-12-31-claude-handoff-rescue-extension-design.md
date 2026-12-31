# Claude Handoff & Rescue Extension — Design Spec

**Date:** 2026-12-31  
**Status:** Approved for planning (pending manual file write due to LocalBridge 401)

## Intent & Why
Mempertahankan kontinuitas *vibe coding* multi-role (`Planner` / `Coder` / `Reviewer`) di `claude.ai` saat kuota habis, tanpa mengandalkan *cookie injection* rapuh, *auto-login* form kredensial, atau menumpuk banyak tab aktif yang menguras RAM.

## Goals
- Membaca artefak memori & handoff *workspace* (`START.md`, `.memory/index.md`, `.agents/inbox/<role>.md`) melalui `showDirectoryPicker` dengan batas ukuran ketat agar tidak memicu *context bloat*.
- Menyediakan *launcher* slot akun `claude.ai` berbasis metadata sesi yang sudah diautentikasi (MVP: 2–3 slot; dapat dikonfigurasi lewat `MAX_SLOTS` tanpa menyimpan kredensial/password/secret).
- Mendeteksi sinyal kuota habis di tab `claude.ai` dan menjalankan *anti-double-rotation lock* di `chrome.storage.session`.
- Menjalankan **Connector Health-Gate** sebelum mengirim *handoff* (cek *composer*, *ping* bridge/MCP lokal, ketersediaan paket *handoff*).
- Menerapkan alur **prefill-first** (isi *composer* + konfirmasi 1-klik sebelum *auto-send*).

## Non-Goals & Anti-Goals
- Bukan *bot auto-login* untuk *magic link*, SSO, atau CAPTCHA.
- Bukan *cookie/session dump* massal untuk 20 akun di satu *context*.
- Bukan pengganti *router* API/gateway atau agen IDE lokal untuk *loop* edit-test-fix panjang.
- Tidak menulis/mengubah *secret* atau kredensial mentah di `chrome.storage.local` maupun `chrome.storage.session`.

## Constraints & Storage Split
- **`chrome.storage.local`:** Vault metadata slot (maksimal `MAX_SLOTS`, default `3`), preferensi (`prefillFirst`, URL/port bridge, *timeout*), dan *fallback snapshot* *handoff* terakhir.
- **`chrome.storage.session`:** *Ephemeral runtime state* — *rotation lock* dengan TTL, hasil *health-check* aktif, dan *buffer* *handoff packet* tab aktif.
- **Workspace access:** `showDirectoryPicker` (izin baca wajib; *readwrite* opsional untuk *checkpoint*). Jika izin ditolak/*revoked*, *fallback* ke *snapshot* terakhir di `storage.local`.

## Approaches Considered & Rejected
- **Multi-tab penuh:** Ditolak karena konsumsi RAM tinggi per tab *runtime* `claude.ai`.
- **Cookie/session injection massal (20 akun):** Ditolak karena *HttpOnly*/binding sesi, *state* klien modern, dan risiko *lockout*.
- **Handoff + Health-Gate + Slot Launcher (Selected):** Paling selaras dengan alur file `START.md` / `.memory/` / *inbox* dan aman dari *loop* gagal.