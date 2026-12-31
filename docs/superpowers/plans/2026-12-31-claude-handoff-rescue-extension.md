# Claude Handoff & Rescue Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended for Native) or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun ekstensi Chrome Manifest V3 untuk membaca *workspace* via `showDirectoryPicker`, mengevaluasi *health-gate* konektor, merotasi slot akun `claude.ai` saat kuota habis, dan melakukan *prefill-first* handoff.

**Architecture:** Ekstensi MV3 TypeScript dengan pemisahan `storage.local` (vault metadata & *snapshot* *fallback*) dan `storage.session` (*rotation lock* & *probe* aktif), *workspace reader* berbatas karakter, *health-gate* 3 cek, *rotator* berbasis `MAX_SLOTS`, serta *content script* + *background* + *popup*.

**Tech Stack:** Chrome Extension MV3, TypeScript, Vite, Vitest, File System Access API.

**Spec:** `docs/superpowers/specs/2026-12-31-claude-handoff-rescue-extension-design.md`

## Global Constraints
- Default `MAX_SLOTS = 3` (dapat diubah di satu konstanta konfigurasi; tanpa *secret*/kredensial).
- Default `prefillFirst = true` (tidak *auto-send* tanpa konfirmasi).
- Batas ukuran *handoff packet* wajib aktif (`maxChars`).

## Review Focus
1. Izin `showDirectoryPicker` ditolak/*revoked* → *fallback* ke *snapshot* di `storage.local`.
2. *Event* kuota ganda → *lock* `storage.session` mencegah *double rotation*.
3. Halaman *login wall* / *challenge* → *health-gate* mengembalikan `PAUSED_NEED_CHECK`.
4. Bridge/MCP lokal *timeout* → *health-gate* menurunkan ke `READ_ONLY_HANDOFF`.
5. File *handoff* terlalu panjang → *packer* memotong dengan `[TRUNCATED]` sambil menjaga *header* & *next step*.

## File Structure
- `extension/manifest.json`
- `extension/src/types.ts`
- `extension/src/storage.ts`
- `extension/src/workspace-reader.ts`
- `extension/src/health-gate.ts`
- `extension/src/rotator.ts`
- `extension/src/content-claude.ts`
- `extension/src/background.ts`
- `extension/src/popup.html` & `extension/src/popup.ts`
- `extension/tests/*.test.ts`

### Task 1: Dual-Storage Vault & Lock (`extension/src/types.ts`, `extension/src/storage.ts`, `extension/tests/storage.test.ts`)
- [ ] Tulis tes gagal untuk `readVault`, `saveVault` (enforce `MAX_SLOTS`), `acquireRotationLock` (TTL), `releaseRotationLock`.
- [ ] Jalankan `npx vitest run extension/tests/storage.test.ts` (expect FAIL).
- [ ] Implementasikan `types.ts` & `storage.ts`.
- [ ] Jalankan tes (expect PASS) & commit `feat(ext): add dual-storage vault and session lock wrapper`.

### Task 2: Workspace Reader & Context Packer (`extension/src/workspace-reader.ts`, `extension/tests/workspace-reader.test.ts`)
- [ ] Tulis tes gagal untuk baca `START.md`, `.memory/index.md`, `.agents/inbox/<role>.md`, *truncation* `[TRUNCATED]`, dan *fallback* izin ditolak.
- [ ] Jalankan `npx vitest run extension/tests/workspace-reader.test.ts` (expect FAIL).
- [ ] Implementasikan `buildHandoffPacket(dirHandle, role, maxChars, fallbackSnapshot)`.
- [ ] Jalankan tes (expect PASS) & commit `feat(ext): add workspace handoff reader with size cap`.

### Task 3: Connector Health-Gate (`extension/src/health-gate.ts`, `extension/tests/health-gate.test.ts`)
- [ ] Tulis tes gagal untuk `READY`, `READ_ONLY_HANDOFF`, `PAUSED_NEED_CHECK`.
- [ ] Jalankan `npx vitest run extension/tests/health-gate.test.ts` (expect FAIL).
- [ ] Implementasikan `evaluateHealthGate(input)`.
- [ ] Jalankan tes (expect PASS) & commit `feat(ext): add connector health-gate evaluator`.

### Task 4: Slot Rotator (`extension/src/rotator.ts`, `extension/tests/rotator.test.ts`)
- [ ] Tulis tes gagal untuk *skip cooldown*, rotasi slot `ready`, dan `ALL_EXHAUSTED`.
- [ ] Jalankan `npx vitest run extension/tests/rotator.test.ts` (expect FAIL).
- [ ] Implementasikan `markSlotExhaustedAndPickNext(client, currentSlotId, nowMs)`.
- [ ] Jalankan tes (expect PASS) & commit `feat(ext): add slot account rotator`.

### Task 5: MV3 Wiring & Smoke Test (`extension/manifest.json`, `content-claude.ts`, `background.ts`, `popup.html`, `popup.ts`)
- [ ] Konfigurasi `manifest.json` (`storage`, `tabs`, `https://claude.ai/*`).
- [ ] Implementasikan detektor kuota, *composer probe*, dan *prefill-first* di `content-claude.ts`.
- [ ] Hubungkan *state machine* di `background.ts` dan tombol *Register Tab / Pick Folder / Retry* di `popup.ts`.
- [ ] Build *bundle*, *load unpacked* di Chrome, uji *quota trigger* → *prefill*, lalu commit `feat(ext): wire MV3 content script, background, and popup`.