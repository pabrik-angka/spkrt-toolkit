# Scan Dokumen: Perbaikan dari Uji HP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menerapkan tiga masukan uji HP: teks privasi, warna tombol kode, dan batas waktu baca Gemini.

**Architecture:** Perubahan kecil pada modul `pages/scan/` yang sudah ada. Tanpa berkas kode baru, tanpa perubahan signature.

**Tech Stack:** HTML/JS tanpa build, DaisyUI 5 (tema `corporate`), Tailwind 4 CDN, `node --test`, `tools/webcheck.mjs`.

**Spec:** masukan uji HP dari user (16 Des 2026); `.memory/DESIGN.md`; `.memory/PRODUCT.md`.

## Global Constraints

- Teks privasi, persis: `Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu.`
- Warna hanya dari token tema (The Token Rule). Teks tombol minimal kontras 4,5:1.
- Teks putih di atas `success` polos = 3,31:1 dan di atas `primary` polos = 4,19:1, jadi token digelapkan: `success` 85% (sekitar 4,9:1), `primary` 90% (sekitar 5,3:1).
- Batas waktu bawaan: `120000` ms per permintaan. `ScanError.kind` tetap lima nilai.
- `SHELL_VERSION` tidak dinaikkan (D-026: daftar precache dan kontrak ekspor tidak berubah).

## Review Focus

- Jaringan lemah, jawaban lewat 120 detik: pesan menyebut "120 detik" dan "Kirim ulang" tampil (Task 3).
- Jenis diubah sesudah kode terisi: tombol kembali biru "Pilih kode" (Task 2, cek S6).
- Database masih diunduh: "Mencocokkan…" tetap netral, tidak hijau dan tidak biru (Task 2, cek S16).
- Draf dimuat ulang: baris berkode tetap hijau (Task 2, cek S9).
- Lebar 390 px: teks privasi membungkus tanpa scroll horizontal (cek S10 yang sudah ada).

---

### Task 1: Teks privasi di bawah tombol foto

**Files:**
- Modify: `pages/scan/scan.js`, `pages/scan/crop.js`
- Modify: `.memory/DESIGN.md` (butir "Pratinjau memperingatkan...")
- Test: `tests/browser/scan_scenario.mjs` (S1)

**Interfaces:**
- Produces: `<p data-role="scan-privacy">` di `scan.js`, selalu tampil, tepat sesudah `pickers`.

- [ ] **Step 1: Ubah S1 agar gagal dulu.** Ganti variabel `note`:

```javascript
const privacy = page.getByText("Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu.");
const note = (await privacy.count()) === 1 &&
  (await privacy.evaluate((p) => getComputedStyle(p).textAlign === "center" &&
    p.previousElementSibling.contains(document.querySelector('[data-role="scan-file"]'))));
```

- [ ] **Step 2: Jalankan** `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`. Harapan: `FAIL S1`.
- [ ] **Step 3: Implementasi.** Di `scan.js` buat elemen `p` berkelas `text-sm text-center` dan sisipkan di `root.append` sesudah `pickers`. Di `crop.js` hapus `PRIVACY` dan elemen `note`.
- [ ] **Step 4: Perbarui DESIGN.md:** peringatan berada di bawah tombol foto, teks di tengah, sesuai Global Constraints.
- [ ] **Step 5: Jalankan ulang skenario.** Harapan: semua PASS.
- [ ] **Step 6: Commit** `scan: pindahkan dan perbarui teks privasi`

### Task 2: Warna tombol kode dan "Pilih manual"

**Files:**
- Modify: `pages/scan/scan.js` (`renderSummary`, `openSheet`)
- Modify: `.memory/DESIGN.md` (bagian Layar Scan Dokumen)
- Test: `tests/browser/scan_scenario.mjs`

**Interfaces:**
- Produces: dua konstanta string di `scan.js`:
  - `BTN_PRIMARY = "btn-primary [--btn-color:color-mix(in_oklab,var(--color-primary)_90%,black)]"`
  - `BTN_SUCCESS = "btn-success [--btn-color:color-mix(in_oklab,var(--color-success)_85%,black)]"`

| Keadaan `row-kode` | Kelas tambahan |
| --- | --- |
| `row.kode` terisi (otomatis atau dipilih) | `BTN_SUCCESS` |
| tanpa kode, sedang mencocokkan | tidak ada (netral) |
| tanpa kode, "Pilih kode" | `BTN_PRIMARY` |

`cand-manual` memakai `BTN_PRIMARY`.

- [ ] **Step 1: Tambah cek yang gagal.** Cek `warna`, sesudah S3:

```javascript
await check("warna", async () => {
  const classes = async (i) => (await at("row-kode").nth(i).getAttribute("class")).split(/\s+/);
  const [hijau, biru] = [await classes(1), await classes(2)];
  return [hijau.includes("btn-success") && biru.includes("btn-primary"), `kode=${hijau} kosong=${biru}`];
});
```

Di `butir8`, sebelum menekan Escape, pastikan `cand-manual` berkelas `btn-primary`. Di S16, pastikan tombol "Mencocokkan…" tidak berkelas `btn-success` maupun `btn-primary`.

- [ ] **Step 2: Jalankan skenario.** Harapan: `FAIL warna`, `FAIL butir8`.
- [ ] **Step 3: Implementasi** sesuai tabel.
- [ ] **Step 4: Jalankan skenario.** Harapan: semua PASS.
- [ ] **Step 5: Verifikasi visual** di 390 px: hijau dan biru terlihat, teks putih terbaca, warna latar benar-benar lebih gelap dari token polos.
- [ ] **Step 6: Perbarui DESIGN.md** dengan tabel di atas, lalu commit `scan: warna tombol status kode`

### Task 3: Batas waktu 120 detik

**Files:**
- Modify: `pages/scan/gemini.js` (default `timeoutMs`), `pages/scan/scan.js` (`SENDING`)
- Test: `tests/test_scan_gemini.test.js`, `tests/browser/scan_scenario.mjs` (S7)

**Interfaces:**
- Produces: `readTable({ ..., timeoutMs = 120000 })`; `SENDING = "Membaca tabel… bisa sampai 2 menit"`.

- [ ] **Step 1: Tulis tes yang gagal.**

```javascript
test("batas waktu bawaan 120 detik", async () => {
  const fetchImpl = async () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  await assert.rejects(readTable({ imageBase64: "x", apiKey: "k", fetchImpl }), /120 detik/);
});
```

Di S7 ganti teks status menjadi `Membaca tabel… bisa sampai 2 menit`.

- [ ] **Step 2: Jalankan** `node --test tests/test_scan_gemini.test.js`. Harapan: tes baru FAIL (masih "60 detik").
- [ ] **Step 3: Implementasi** kedua perubahan.
- [ ] **Step 4: Jalankan** `node --test tests/*.test.js` dan skenario scan. Harapan: semua lulus.
- [ ] **Step 5: Commit** `scan: batas waktu baca 120 detik`
