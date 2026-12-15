# Scan Dokumen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Petugas memotret tabel komoditas, Gemini membaca isinya, aplikasi mengisi kode 10 digit, halaman LK dan halaman S dari database lokal, lalu petugas memeriksa dan mengoreksi.

**Architecture:** Logika murni (klien Gemini, pencocokan, model baris, penyimpanan, hitungan crop) di `pages/scan/` dan diuji di Node. Cari Kode mendapat dua pengait opsional (`onScan`, `onPick`) supaya komponen yang ada dipakai ulang untuk "Pilih manual". Layar scan berupa `<dialog>` layar penuh yang dibuka dari ikon kamera.

**Tech Stack:** HTML + ES module + DaisyUI 5 (corporate) + Tailwind browser, tanpa build, `node --test`, `tools/webcheck.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-15-scan-dokumen-design.md` (keputusan D-032).

## Global Constraints

- Tanpa paket npm baru dan tanpa build step. Path relatif (aman untuk subpath GitHub Pages).
- API key HANYA di `localStorage` kunci `spkrt-gemini-key`; tidak di repo, kode, URL, log, atau cache service worker. Key dikirim lewat header `x-goog-api-key`.
- Hanya hasil crop yang dikirim; foto asli tidak keluar dari perangkat.
- Warna hanya token tema DaisyUI; target sentuh minimal 44 px; tanpa `innerHTML` untuk data (pakai `textContent`/`createElement`, seperti `search.js`).
- Perilaku Cari Kode tanpa `onScan`/`onPick` tidak berubah: seluruh tes lama tetap hijau tanpa diubah.
- Kode otomatis hanya bila tepat satu calon cocok persis.
- `sw.js` tidak boleh men-cache atau mencegat permintaan ke `generativelanguage.googleapis.com`.

## Review Focus

- Foto dari kamera HP berukuran besar dan berorientasi EXIF: crop harus tampil tegak dan keluaran tetap <= 2000 px sisi terpanjang.
- Gemini mengembalikan baris lebih sedikit/banyak dari tabel, atau sel kosong: aplikasi tetap menampilkan apa adanya dan menandai ⚠.
- Kuota habis (429), key salah (400/401/403), offline: pesan jelas, hasil crop tetap ada untuk kirim ulang, draf tidak hilang.
- Petugas mengubah Jenis/Kualitas setelah kode dipilih: kode lama dibatalkan dan tidak tersimpan diam-diam.
- `localStorage` penuh atau diblokir: aplikasi tetap jalan tanpa draf.

---

### Task 1: Logika murni scan (T-016)

**Files:**
- Create: `pages/scan/gemini.js`, `pages/scan/match.js`, `pages/scan/rows.js`, `pages/scan/store.js`, `pages/scan/crop-math.js`
- Test: `tests/test_scan_gemini.test.js`, `tests/test_scan_match.test.js`, `tests/test_scan_rows.test.js`

**Interfaces:**
- Produces: `readTable({imageBase64, apiKey, fetchImpl?, models?, timeoutMs?}) -> Promise<Row[]>` dan `ScanError {kind: "key"|"offline"|"busy"|"bad-response"|"http"}`; `findCandidates(db, {jenis, kualitas}, opts?) -> Promise<Candidate[]>`; `pickAuto(candidates) -> Candidate|null`; `createRow`, `chooseCode`, `editField`, `needsAttention`; `createStore(storage)`; `moveCorner`, `cropPlan`.
- `db` = objek `createDbClient()` (butuh `search(term)` dan `getKualitas(id)`).
- `Candidate = {kode, nama, namaKual, lk, s, score, exact}`; `lk`/`s` = hasil `formatPageBadge`.

Semua berkas di bawah SUDAH dijalankan: 16 tes lulus di Node 22 (salin persis). Pencocokan dicoba pada database asli (22 baris contoh).

- [ ] **Step 1: Tulis ketiga berkas tes (merah)**

`tests/test_scan_gemini.test.js`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS, MODELS, buildRequest, parseResponse, readTable } from "../pages/scan/gemini.js";

const ROW = { no: "1", jenis: "BERAS", kualitas: "LAHAP", jumlah: "0.5 KG", nilai: "8.000", cara: "1", pasar: "2" };
const reply = (rows) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
const res = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const run = (fetchImpl) => readTable({ imageBase64: "QUJD", apiKey: "k", fetchImpl });

test("body memakai gambar inline dan responseFormat JSON", () => {
  const body = buildRequest("QUJD");
  assert.deepEqual(body.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "QUJD" } });
  const format = body.generationConfig.responseFormat.text;
  assert.equal(format.mimeType, "APPLICATION_JSON");
  assert.deepEqual(format.schema.properties.rows.items.required, [...FIELDS]);
});

test("parseResponse merapikan baris dan menolak jawaban rusak", () => {
  assert.deepEqual(parseResponse(reply([{ ...ROW, jenis: " BERAS " }])), [ROW]);
  for (const bad of [null, {}, reply([]), { candidates: [{ content: { parts: [{ text: "bukan json" }] } }] }]) {
    assert.throws(() => parseResponse(bad), { kind: "bad-response" });
  }
});

test("key dikirim di header, bukan di URL", async () => {
  let seen;
  await run(async (url, init) => { seen = { url, init }; return res(200, reply([ROW])); });
  assert.equal(seen.init.headers["x-goog-api-key"], "k");
  assert.ok(!seen.url.includes("key="));
  assert.ok(seen.url.endsWith(`${MODELS[0]}:generateContent`));
});

test("503 pindah ke model cadangan; semua sibuk menjadi busy", async () => {
  const urls = [];
  const rows = await run(async (url) => { urls.push(url); return urls.length === 1 ? res(503, {}) : res(200, reply([ROW])); });
  assert.equal(rows.length, 1);
  assert.ok(urls[1].includes(MODELS[1]));
  await assert.rejects(run(async () => res(429, {})), { kind: "busy" });
});

test("jenis galat: key, offline, http", async () => {
  await assert.rejects(run(async () => res(400, "API key not valid")), { kind: "key" });
  await assert.rejects(run(async () => res(403, {})), { kind: "key" });
  await assert.rejects(run(async () => { throw new TypeError("putus"); }), { kind: "offline" });
  await assert.rejects(run(async () => res(500, "x")), { kind: "http" });
});
```

`tests/test_scan_match.test.js`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { buildKode, findCandidates, pickAuto, similarity } from "../pages/scan/match.js";

const KOM = [
  { id: 1, kode_kom: "0123001", nama: "TEH BUBUK / CELUP", kual: [["1", "999"], ["62", "SARI MURNI"]] },
  { id: 2, kode_kom: "0115002", nama: "MINYAK GORENG", kual: [["3", "BIMOLI"], ["34", "SARI MURNI"]] },
  { id: 3, kode_kom: "0111001", nama: "BERAS", kual: [["1", "77"], ["236", "LAHAP LELE"]] },
];
const db = {
  async search(term) {
    const t = term.toUpperCase();
    return KOM.filter((k) => k.nama.includes(t) || k.kual.some((q) => q[1].includes(t))).map((k) => ({
      id: k.id, kode_kom: k.kode_kom, nama: k.nama,
      matchedKualitas: k.kual.filter((q) => q[1].includes(t)).map((q) => ({ kode_kual: q[0], nama_kual: q[1] })),
    }));
  },
  async getKualitas(id) {
    return KOM.find((k) => k.id === id).kual.map(([kode_kual, nama_kual]) => ({ kode_kual, nama_kual }));
  },
};

test("buildKode 10 digit; kode tidak lengkap menjadi null", () => {
  assert.equal(buildKode("0111001", "5"), "0111001005");
  assert.equal(buildKode("0111001", "236"), "0111001236");
  assert.equal(buildKode("0111001", ""), null);
});

test("similarity mengabaikan spasi dan tanda baca", () => {
  assert.equal(similarity("SARIMURNI", "Sari Murni"), 1);
  assert.equal(similarity("", "X"), 0);
  assert.ok(similarity("SARIWURNI", "SARI MURNI") > 0.6);
});

test("cocok persis terisi otomatis", async () => {
  const list = await findCandidates(db, { jenis: "Minyak Goreng", kualitas: "BIMOLI" });
  assert.equal(pickAuto(list).kode, "0115002003");
});

test("salah baca tidak diisi otomatis, calon yang benar ada di urutan atas", async () => {
  const list = await findCandidates(db, { jenis: "TEH", kualitas: "SARIWURNI" });
  assert.equal(pickAuto(list), null);
  assert.equal(list[0].kode, "0123001062");
});

test("tanpa hasil dan isian kosong aman", async () => {
  assert.deepEqual(await findCandidates(db, { jenis: "ZZZ", kualitas: "" }), []);
  assert.deepEqual(await findCandidates(db, { jenis: "", kualitas: "" }), []);
});

const fake = (items) => ({
  async search(term) {
    const t = term.toUpperCase();
    return items.filter((k) => k.nama.includes(t) || k.kual.includes(t)).map((k) => ({
      id: k.id, kode_kom: k.kode_kom, nama: k.nama,
      matchedKualitas: k.kual.includes(t) ? [{ kode_kual: "1", nama_kual: k.kual }] : [],
    }));
  },
  async getKualitas(id) {
    return [{ kode_kual: "1", nama_kual: items.find((k) => k.id === id).kual }];
  },
});
const MEAT = [
  { id: 1, kode_kom: "0112003", nama: "DAGING AYAM RAS", kual: "PAHA" },
  { id: 2, kode_kom: "0112010", nama: "DAGING ANJING", kual: "SEGAR" },
];

test("nama komoditas lebih menentukan daripada kualitas umum", async () => {
  const list = await findCandidates(fake(MEAT), { jenis: "DAGING AYAM RAS", kualitas: "SEGAR" });
  assert.equal(list[0].kode, "0112003001");
});

test("kualitas umum saja tidak memunculkan calon tak relevan", async () => {
  assert.deepEqual(await findCandidates(fake(MEAT), { jenis: "ES DEGAN", kualitas: "SEGAR" }), []);
});
```

`tests/test_scan_rows.test.js`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { chooseCode, createRow, editField, needsAttention } from "../pages/scan/rows.js";
import { KEY_NAME, createStore } from "../pages/scan/store.js";
import { cropPlan, moveCorner } from "../pages/scan/crop-math.js";

const READ = { no: "1", jenis: "BERAS", kualitas: "LAHAP", jumlah: "1 KG", nilai: "8.000", cara: "2", pasar: "-" };
const CHOICE = { kode: "0111001236", lk: { label: "Hal. 1" }, s: { label: "Hal. 2" } };
const memory = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};

test("needsAttention: tanpa kode atau isian wajib kosong", () => {
  const row = createRow(READ);
  assert.equal(needsAttention(row), true);
  const done = chooseCode(row, CHOICE);
  assert.equal(needsAttention(done), false);
  assert.equal(needsAttention(editField(done, "nilai", "")), true);
});

test("ubah jenis membatalkan kode; ubah nilai tidak", () => {
  const done = chooseCode(createRow(READ), CHOICE);
  assert.equal(editField(done, "jenis", "BERAS MERAH").kode, null);
  assert.equal(editField(done, "nilai", "9.000").kode, CHOICE.kode);
  assert.throws(() => editField(done, "kode", "x"));
});

test("store: key dipangkas, draf utuh, storage rusak tidak melempar", () => {
  const storage = memory();
  const store = createStore(storage);
  store.setKey("  abc  ");
  assert.equal(storage.getItem(KEY_NAME), "abc");
  store.setKey("");
  assert.equal(store.getKey(), "");
  store.saveDraft([createRow(READ)]);
  assert.equal(store.loadDraft()[0].jenis, "BERAS");
  store.saveDraft([]);
  assert.deepEqual(store.loadDraft(), []);
  const broken = createStore({ getItem() { throw 1; }, setItem() { throw 1; }, removeItem() { throw 1; } });
  assert.equal(broken.getKey(), "");
  assert.equal(broken.setKey("a"), false);
  assert.deepEqual(broken.loadDraft(), []);
});

test("crop: sudut tidak bersilangan, keluaran dibatasi 2000 px", () => {
  const full = { left: 0, top: 0, right: 1, bottom: 1 };
  assert.equal(moveCorner(full, "tl", 2, 2).left, 0.95);
  assert.equal(moveCorner(full, "br", -1, -1).right, 0.05);
  const plan = cropPlan({ left: 0, top: 0.5, right: 1, bottom: 1 }, 3000, 4000);
  assert.deepEqual(plan, { sx: 0, sy: 2000, sw: 3000, sh: 2000, dw: 2000, dh: 1333 });
});
```

- [ ] **Step 2: Jalankan, pastikan merah**

Run: `node --test tests/test_scan_gemini.test.js tests/test_scan_match.test.js tests/test_scan_rows.test.js`
Expected: gagal (modul tidak ditemukan).

- [ ] **Step 3: Tulis `pages/scan/gemini.js`** (salin persis)

```js
// Klien Gemini untuk membaca tabel dari gambar hasil crop (D-032). Tanpa DOM.
export const MODELS = Object.freeze(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
export const FIELDS = Object.freeze(["no", "jenis", "kualitas", "jumlah", "nilai", "cara", "pasar"]);

const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
const PROMPT =
  "Gambar ini tabel daftar komoditas tulisan tangan. Salin setiap baris yang terisi, apa adanya, " +
  "tanpa memperbaiki ejaan atau menebak. Kolom: no (Nomor Urut), jenis (Jenis Barang), " +
  "kualitas (Kualitas/Merek), jumlah (Jumlah dan Satuan), nilai (Nilai Rp), " +
  "cara (kode Cara Perolehan), pasar (kode Jenis Pasar). Sel kosong diisi string kosong.";
const SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: Object.fromEntries(FIELDS.map((f) => [f, { type: "string" }])),
        required: [...FIELDS],
      },
    },
  },
  required: ["rows"],
};

export class ScanError extends Error {
  /** @param {"key"|"offline"|"busy"|"bad-response"|"http"} kind */
  constructor(kind, message) {
    super(message);
    this.name = "ScanError";
    this.kind = kind;
  }
}

export function buildRequest(imageBase64) {
  return {
    contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: imageBase64 } }, { text: PROMPT }] }],
    generationConfig: { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: SCHEMA } } },
  };
}

export function parseResponse(body) {
  const parts = body?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p) => typeof p?.text === "string" && !p.thought).map((p) => p.text).join("");
  let rows;
  try {
    rows = JSON.parse(text).rows;
  } catch {
    throw new ScanError("bad-response", "Jawaban Gemini tidak bisa dibaca.");
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new ScanError("bad-response", "Tidak ada baris tabel yang terbaca.");
  }
  return rows.map((row) => Object.fromEntries(FIELDS.map((f) => [f, String(row?.[f] ?? "").trim()])));
}

export async function readTable({ imageBase64, apiKey, fetchImpl = fetch, models = MODELS, timeoutMs = 60000 }) {
  const body = JSON.stringify(buildRequest(imageBase64));
  for (const model of models) {
    let res;
    try {
      res = await fetchImpl(`${BASE}${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new ScanError("offline", "Tidak bisa menghubungi Gemini. Periksa internet lalu coba lagi.");
    }
    if (res.ok) return parseResponse(await res.json().catch(() => null));
    if (res.status === 429 || res.status === 503 || res.status === 404) continue;
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403 || /API[_ ]key/i.test(detail)) {
      throw new ScanError("key", "API key ditolak. Ganti API key.");
    }
    throw new ScanError("http", `Gemini membalas galat ${res.status}.`);
  }
  throw new ScanError("busy", "Gemini sedang sibuk atau kuota habis. Coba lagi beberapa saat.");
}
```

- [ ] **Step 4: Tulis `pages/scan/match.js`** (salin persis)

```js
// Pencocokan baris hasil baca ke kode 10 digit (D-032). Tanpa DOM; db = createDbClient().
import { formatCommodityCard, formatKodeKual } from "../search/format.js";

export const normalize = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function bigrams(text) {
  const map = new Map();
  for (let i = 0; i < text.length - 1; i += 1) {
    const g = text.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

/** Kemiripan Dice 0..1 atas bigram teks ternormalisasi. */
export function similarity(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bx = bigrams(x);
  let hit = 0;
  for (const [g, n] of bigrams(y)) hit += Math.min(n, bx.get(g) ?? 0);
  return (2 * hit) / (x.length - 1 + (y.length - 1));
}

const words = (value) => String(value ?? "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
const GENERIC = ["SEGAR", "BAIK", "PUTIH"]; // kualitas yang terlalu umum untuk menjadi satu-satunya petunjuk
const MIN_NAME = 0.35;

/** Kemiripan nama; semua kata `jenis` ada di nama komoditas dinaikkan ke >= 0,7. */
export function nameScore(nama, jenis) {
  const dice = similarity(nama, jenis);
  const have = words(nama);
  const want = words(jenis);
  return want.length && dice < 1 && want.every((w) => have.includes(w)) ? 0.7 + 0.3 * dice : dice;
}

/** 7 digit komoditas + 3 digit kualitas; null bila salah satunya bukan digit penuh. */
export function buildKode(kodeKom, kodeKual) {
  const kode = `${kodeKom ?? ""}${formatKodeKual(kodeKual)}`;
  return /^\d{10}$/.test(kode) ? kode : null;
}

export async function findCandidates(db, { jenis, kualitas }, { limit = 5, maxKomoditas = 30 } = {}) {
  const name = String(jenis ?? "").trim();
  const brand = String(kualitas ?? "").trim();
  const parts = (text) => text.split(/\s+/).filter((w) => w.length >= 3);
  const terms = [...new Set([name, ...parts(name), brand, ...parts(brand)].filter(Boolean))];

  const byId = new Map();
  for (const term of terms) {
    for (const row of await db.search(term)) {
      const known = byId.get(row.id);
      if (!known) byId.set(row.id, { ...row });
      else known.matchedKualitas = [...(known.matchedKualitas ?? []), ...(row.matchedKualitas ?? [])];
    }
  }

  const wanted = normalize(brand);
  const hasBrand = (row) => wanted !== "" && (row.matchedKualitas ?? []).some((q) => normalize(q.nama_kual) === wanted);
  const rank = (row) => nameScore(row.nama, name) + (hasBrand(row) ? 0.5 : 0);
  const shortlist = [...byId.values()]
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, maxKomoditas)
    .filter((row) => nameScore(row.nama, name) >= MIN_NAME || (!GENERIC.includes(wanted) && hasBrand(row)));

  const candidates = [];
  for (const row of shortlist) {
    const card = formatCommodityCard(row);
    for (const q of await db.getKualitas(row.id)) {
      const kode = buildKode(row.kode_kom, q.kode_kual);
      if (!kode) continue;
      candidates.push({
        kode,
        nama: row.nama,
        namaKual: q.nama_kual ?? "",
        lk: card.lk,
        s: card.s,
        score: 0.75 * nameScore(row.nama, name) + 0.25 * similarity(q.nama_kual, brand),
        exact: normalize(row.nama) === normalize(name) && wanted !== "" && normalize(q.nama_kual) === wanted,
      });
    }
  }
  candidates.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score || a.kode.localeCompare(b.kode));
  return candidates.slice(0, limit);
}

/** Kode diisi otomatis hanya bila tepat satu calon cocok persis. */
export function pickAuto(candidates) {
  const exact = candidates.filter((c) => c.exact);
  return exact.length === 1 ? exact[0] : null;
}
```

- [ ] **Step 5: Tulis `rows.js`, `store.js`, `crop-math.js`** (salin persis)

```js
// pages/scan/rows.js — model baris tabel hasil scan (D-032). Fungsi murni.
import { FIELDS } from "./gemini.js";

const REQUIRED = ["jenis", "kualitas", "jumlah", "nilai", "cara"];
const NO_CODE = Object.freeze({ kode: null, lk: null, s: null });

export const createRow = (read) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, String(read?.[f] ?? "")])),
  ...NO_CODE,
  candidates: [],
});

export const chooseCode = (row, choice) => ({ ...row, kode: choice.kode, lk: choice.lk, s: choice.s });

/** Mengubah jenis atau kualitas membatalkan kode dan calon lama. */
export function editField(row, field, value) {
  if (!FIELDS.includes(field)) throw new Error(`field tidak dikenal: ${field}`);
  if (row[field] === value) return row;
  const next = { ...row, [field]: value };
  return field === "jenis" || field === "kualitas" ? { ...next, ...NO_CODE, candidates: [] } : next;
}

export const needsAttention = (row) => !row.kode || REQUIRED.some((f) => String(row[f]).trim() === "");
```

```js
// pages/scan/store.js — API key dan draf di perangkat (D-032 butir 2). Akses storage dibungkus try/catch.
export const KEY_NAME = "spkrt-gemini-key";
export const DRAFT_NAME = "spkrt-scan-draft";

export function createStore(storage) {
  const read = (name) => {
    try {
      return storage.getItem(name);
    } catch {
      return null;
    }
  };
  const write = (name, value) => {
    try {
      if (value === null) storage.removeItem(name);
      else storage.setItem(name, value);
      return true;
    } catch {
      return false;
    }
  };
  return {
    getKey: () => read(KEY_NAME) ?? "",
    setKey: (key) => write(KEY_NAME, String(key ?? "").trim() || null),
    loadDraft() {
      try {
        const rows = JSON.parse(read(DRAFT_NAME));
        return Array.isArray(rows) ? rows : [];
      } catch {
        return [];
      }
    },
    saveDraft: (rows) => write(DRAFT_NAME, rows.length ? JSON.stringify(rows) : null),
  };
}
```

```js
// pages/scan/crop-math.js — hitungan crop; rect dalam fraksi 0..1 terhadap gambar.
export const MIN_SIDE = 0.05;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Geser sudut "tl" atau "br" ke titik (x, y) tanpa melewati sudut lawannya. */
export function moveCorner(rect, corner, x, y) {
  const { left, top, right, bottom } = rect;
  return corner === "tl"
    ? { left: clamp(x, 0, right - MIN_SIDE), top: clamp(y, 0, bottom - MIN_SIDE), right, bottom }
    : { left, top, right: clamp(x, left + MIN_SIDE, 1), bottom: clamp(y, top + MIN_SIDE, 1) };
}

/** Area sumber dalam piksel dan ukuran keluaran dengan sisi terpanjang <= maxSide. */
export function cropPlan(rect, width, height, maxSide = 2000) {
  const sx = Math.round(rect.left * width);
  const sy = Math.round(rect.top * height);
  const sw = Math.max(1, Math.round((rect.right - rect.left) * width));
  const sh = Math.max(1, Math.round((rect.bottom - rect.top) * height));
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  return { sx, sy, sw, sh, dw: Math.max(1, Math.round(sw * scale)), dh: Math.max(1, Math.round(sh * scale)) };
}
```

- [ ] **Step 6: Jalankan, pastikan hijau**

Run: `node --test tests/test_scan_gemini.test.js tests/test_scan_match.test.js tests/test_scan_rows.test.js`
Expected: `tests 16`, `pass 16`, `fail 0`. Lalu `node --test` tanpa argumen: semua hijau (jumlah test lama bertambah 16).

- [ ] **Step 7: Commit** (oleh Reviewer, 8 path: lima modul + tiga tes)

---

### Task 2: Pengait pakai-ulang pada Cari Kode (T-017)

**Files:**
- Modify: `pages/search/search.js`, `sw.js` (satu path precache baru, lihat Step 3b)
- Test: `tests/browser/search_scenario.mjs` (grup baru K1-K4; 47 menjadi 51 cek), `tests/browser/search_check.html`; `tests/test_pwa_assets.test.js` dan `tests/browser/pwa_scenario.mjs` hanya bila ada pernyataan yang menyebut daftar atau versi precache lama (`D-036`)

**Interfaces:**
- Consumes: `buildKode(kodeKom, kodeKual)` dari `pages/scan/match.js`.
- Produces: `mountSearchPage(container, { syncManager, dbClient, onScan?, onPick? })`.
  - `onScan: () => void`. Bila ada: tombol `data-role="scan-button"` aktif (tanpa `aria-disabled`, label "Scan Dokumen"), klik memanggil `onScan`, dan tidak ada keterangan "segera hadir". Bila tidak ada: perilaku lama persis (A7, H1-H8 tidak berubah).
  - `onPick: (choice: {kode: string, nama: string, namaKual: string, lk, s}) => void`. Bila ada: tiap `kualitas-row` mendapat tombol `data-role="pick-kualitas"` (teks "Pilih", tinggi >= 44 px) dan tombol "Salin kode" disembunyikan. Bila `buildKode` mengembalikan null, baris tidak diberi tombol.

- [ ] **Step 1: Tulis cek K1-K4 di `search_scenario.mjs` (merah).** Harness `search_check.html` diberi `window.__search.start({ fetchImpl, onScan, onPick })` (teruskan dua opsi baru ke `mountSearchPage`). Cek:
  - K1: tanpa opsi, tidak ada `pick-kualitas` dan `scan-button` tetap `aria-disabled="true"`.
  - K2: dengan `onScan` terhitung: klik `scan-button` menaikkan hitungan 1 kali, `aria-disabled` tidak ada, `scan-hint` kosong.
  - K3: dengan `onPick` terekam: cari `beras`, buka komoditas, tombol "Salin kode" tersembunyi, klik `pick-kualitas` pertama merekam `kode` berpola `^\d{10}$`.
  - K4: `lk` dan `s` pada rekaman memiliki `label` string.
- [ ] **Step 2:** Run `node tools/webcheck.mjs run tests/browser/search_scenario.mjs`. Expected: K1 hijau, K2-K4 merah.
- [ ] **Step 3: Implementasi** di `search.js`: ambil `onScan`/`onPick` dari argumen kedua `mountSearchPage`; percabangan kecil di blok `scanButton` dan di `renderModalList` (tambah tombol pada tiap baris). `detail.item` membawa `kode_kom`, `nama`, `lk`, `s`.
- [ ] **Step 3b: Precache (`D-036`).** `search.js` kini mengimpor `../scan/match.js` secara statis, sehingga closure impor `js/app.js` memuatnya dan tes 3 di `tests/test_pwa_assets.test.js` menjadi merah bila belum ter-precache. Tambahkan `./pages/scan/match.js` ke `LOCAL_ASSETS` di `sw.js` dan naikkan `SHELL_VERSION` dari `v2` ke `v3` (daftar precache berubah, `D-026` butir 2). Closure `match.js` hanya `../search/format.js` (sudah ter-precache). Sesuaikan hanya pernyataan tes atau skenario yang menyebut jumlah atau versi lama (mis. `pwa_scenario.mjs` daftar aset, tes yang menyematkan `v2`); jangan menambah tes baru.
- [ ] **Step 4:** Run skenario. Expected: `checks=51 pass=51 fail=0`. Run `node --test`: semua hijau; `pwa_scenario.mjs` tetap 23/23 (lari beberapa kali, G1 pernah acak, `D-029`).
- [ ] **Step 5: Commit** (Reviewer; path: `pages/search/search.js`, `sw.js`, `tests/browser/search_scenario.mjs`, `tests/browser/search_check.html`, ditambah `tests/test_pwa_assets.test.js` dan `tests/browser/pwa_scenario.mjs` bila Step 3b mengubahnya)

---

### Task 3: Layar scan, penyambungan, dan PWA (T-018)

**Files:**
- Create: `pages/scan/crop.js`, `pages/scan/scan.js`, `tests/browser/scan_scenario.mjs`
- Modify: `js/app.js`, `sw.js`, `tests/test_pwa_assets.test.js`, `tests/browser/pwa_scenario.mjs`

**Interfaces:**
- Consumes: semua ekspor Task 1; `mountSearchPage(..., {onScan, onPick})` Task 2.
- Produces:
  - `pages/scan/crop.js`: `mountCropper(container, { file: Blob, onDone: (jpegBase64: string) => void, onCancel: () => void }) -> { destroy() }`. Gambar digambar ke canvas dengan `createImageBitmap(file, { imageOrientation: "from-image" })` (orientasi EXIF), dua pegangan sudut (`tl`, `br`) diseret dengan Pointer Events memakai `moveCorner`, keluaran lewat `cropPlan` ke canvas lalu `toBlob("image/jpeg", 0.9)` dan base64. Ada pratinjau hasil dan tombol "Kirim" / "Ulangi".
  - `pages/scan/scan.js`: `mountScanPage(container, { dbClient, store, readTable?, openPicker, onClose })`, `readTable` default dari `gemini.js`. `openPicker(row) -> Promise<choice|null>` dipasang `app.js`: membuka `<dialog>` berisi `mountSearchPage` dengan `onPick` (menutup dialog dan menyelesaikan promise).

**`data-role` yang ditetapkan** (dipakai skenario): `scan-dialog`, `scan-file`, `scan-key-input`, `scan-key-save`, `scan-status`, `scan-error`, `scan-retry`, `scan-table`, `scan-row` (atribut `data-index`), `row-toggle`, `row-warn`, `row-kode`, `row-lk`, `row-s`, `row-detail`, `cand-sheet`, `cand-option`, `cand-manual`, `scan-clear`, `crop-send`, `crop-retry`.

**Perilaku (diuji di Step 1):**
- Setelah `readTable` sukses: untuk tiap baris, `findCandidates` lalu `pickAuto`; hasil memakai `createRow`, `chooseCode`. Draf disimpan lewat `store.saveDraft` setiap perubahan; dimuat saat dibuka.
- Tabel layar >= 768 px: kolom No, Jenis, Kualitas, Kode, Hal LK, Hal S; < 768 px: Jenis/Kualitas dan LK/S digabung. (+) di kolom paling kiri membuka `row-detail` berisi input jumlah, nilai, cara, pasar. ⚠ (`row-warn`) tampil bila `needsAttention`.
- Ketuk `row-kode`: `cand-sheet` (panel bawah) berisi maksimal 5 `cand-option` dan `cand-manual`. `cand-manual` memanggil `openPicker`.
- Galat `ScanError`: `scan-error` menampilkan pesan; `kind: "key"` menampilkan ulang input key; hasil crop tetap di memori dan `scan-retry` mengirim ulang. `kind: "offline"` serupa.
- Teks galat/isi baris dipasang dengan `textContent`.

- [ ] **Step 1: Tulis `scan_scenario.mjs` (merah).** Harness memakai database asli `/data/master-komoditas.sqlite` dan `fetchImpl` palsu yang mengembalikan tabel contoh (BERAS/LAHAP, ALPUKAT/MENTEGA, TEH/SARIWURNI, ES DEGAN/SEGAR) dan menghitung panggilan. Foto uji dibuat dari canvas (bukan data survei). Cek minimal:
  - S1: tanpa key tersimpan, memilih foto menampilkan `scan-key-input`; sesudah simpan, `localStorage["spkrt-gemini-key"]` terisi dan permintaan membawa header `x-goog-api-key`, URL tanpa `key=`.
  - S2: gambar yang terkirim berupa JPEG dengan sisi terpanjang <= 2000 px (dari foto uji 3000 x 4000).
  - S3: ALPUKAT/MENTEGA terisi otomatis (`row-kode` berpola 10 digit), TEH/SARIWURNI tanpa kode dan ber-`row-warn`.
  - S4: ketuk `row-kode` TEH: `cand-sheet` tampil, 1-5 `cand-option`, memilih satu mengisi `row-kode`, `row-lk`, `row-s` terisi dan `row-warn` hilang bila isian lain lengkap.
  - S5: `cand-manual` pada ES DEGAN membuka popup Cari Kode; mencari `kelapa muda` lalu "Pilih" mengisi kode dan menutup popup.
  - S6: (+) membuka `row-detail`; mengubah jenis membatalkan kode (`row-kode` kosong, `row-warn` muncul).
  - S7: `fetchImpl` yang menolak: `scan-error` tampil, `scan-retry` ada; sesudah fetch normal lagi, retry berhasil tanpa memilih foto ulang.
  - S8: respons 400 "API key not valid": `scan-key-input` tampil lagi.
  - S9: muat ulang halaman: baris draf kembali.
  - S10: lebar 390 px tanpa scroll horizontal; target sentuh `row-toggle`, `row-kode`, `cand-option` >= 44 px.
  - S11: seluruh siklus tanpa galat konsol tak terduga.
- [ ] **Step 2:** Run `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`. Expected: merah.
- [ ] **Step 3: Implementasi** `crop.js`, `scan.js`; sambungkan di `js/app.js` (`mountSearchPage` dipanggil dengan `onScan` yang membuka `scan-dialog` dan `onPick` lewat `openPicker`; pemasangan ulang pada Cek Pembaruan membawa opsi yang sama). Pertahankan `mountScanPage` lazy: `import()` dinamis dilarang karena closure impor tes PWA hanya mengikuti `import` statis dan `new URL`; gunakan import statis.
- [ ] **Step 4: PWA.** `sw.js`: T-017 sudah menambah `./pages/scan/match.js` dan menaikkan `SHELL_VERSION` ke `v3` (`D-036`); di sini tambahkan 6 path lain (`./pages/scan/gemini.js`, `rows.js`, `store.js`, `crop-math.js`, `crop.js`, `scan.js`) ke `LOCAL_ASSETS` dan naikkan `SHELL_VERSION` ke `v4`. `tests/test_pwa_assets.test.js`: tes 3 sudah menelusuri closure impor, jadi hanya perlu hijau; tambah satu tes bahwa `fetch` ke `https://generativelanguage.googleapis.com/` tidak dicegat (`intercepted === false`). `tests/browser/pwa_scenario.mjs`: perbarui daftar `LOCAL_ASSETS` skenario dengan 6 path yang sama.
- [ ] **Step 5:** Run `node --test` (semua hijau), `node tools/webcheck.mjs run tests/browser/scan_scenario.mjs`, `search_scenario.mjs` (51/51), dan `pwa_scenario.mjs` (23/23; lari beberapa kali karena G1 pernah acak, lihat D-029). Jalankan dari salinan di luar `P:\` bila `EPERM` pada `tmp\webcheck` masih ada (D-028 butir 5).
- [ ] **Step 6:** Uji manual user (tidak bisa headless): foto nyata dari kamera HP dengan key asli, dan tampilan di HP.
- [ ] **Step 7: Commit** (Reviewer)

---

## Self-Review

- **Cakupan spek:** alur 1-6 (Task 3), popup pilih manual dan pakai ulang (Task 2), key/draf/crop/pratinjau (Task 1 dan 3), PWA/offline Cari Kode (Task 3 Step 4), identitas tidak dikirim (crop + Global Constraints; tidak ada uji otomatis atas isi foto, hanya uji manual).
- **Konsistensi tipe:** `Candidate`, `choice` (`kode`, `lk`, `s`, `nama`, `namaKual`), `ScanError.kind`, dan nama `data-role` sama di semua task.
- **Celah yang diketahui:** akurasi kolom jumlah/nilai/cara/pasar belum terbukti pada foto nyata; kecepatan pencocokan di HP belum diukur; tidak ada tes otomatis bahwa foto asli tidak terkirim (hanya S2 untuk ukuran).
