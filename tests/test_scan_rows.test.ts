import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS } from "../src/services/gemini/gemini.ts";
import { chooseCode, createRow, editField, needsAttention } from "../src/features/scan/domain/rows.ts";
import { DRAFT_NAME, KEY_NAME, createStore } from "../src/features/scan/data/store.ts";
import { cropPlan, moveCorner } from "../src/features/scan/domain/crop-math.ts";
import type { CodeChoice } from "../src/features/scan/domain/types.ts";

const READ = { no: "1", jenis: "BERAS", kualitas: "LAHAP", jumlah: "1 KG", nilai: "8.000", cara: "2", pasar: "-" };
const CHOICE = { kode: "0111001236", lk: { label: "Hal. 1" }, s: { label: "Hal. 2" } } as unknown as CodeChoice;
const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v), removeItem: (k: string) => map.delete(k) };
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

test("ubah kualitas membatalkan kode dan calon lama", () => {
  const done = { ...chooseCode(createRow(READ), CHOICE), candidates: [{ kode: "0111001999" }] };
  const edited = editField(done, "kualitas", "X");
  assert.equal(edited.kualitas, "X");
  assert.equal(edited.kode, null);
  assert.equal(edited.lk, null);
  assert.equal(edited.s, null);
  assert.deepEqual(edited.candidates, []);
});

test("crop: gambar kecil tidak diperbesar", () => {
  const full = { left: 0, top: 0, right: 1, bottom: 1 };
  assert.deepEqual(cropPlan(full, 400, 300), { sx: 0, sy: 0, sw: 400, sh: 300, dw: 400, dh: 300 });
});

test("store: loadDraft hanya mengembalikan elemen objek biasa", () => {
  const storage = memory();
  storage.setItem(DRAFT_NAME, JSON.stringify([1, null, "x", [], { jenis: "A" }]));
  const rows = createStore(storage).loadDraft();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].jenis, "A");
});

test("store: loadDraft membentuk ulang baris rusak menjadi baris utuh", () => {
  const storage = memory();
  storage.setItem(DRAFT_NAME, JSON.stringify([
    {},
    { jenis: 5, kode: 7, lk: "x", candidates: [1, { kode: "0111001999" }] },
    { jenis: "A", kode: "0111001999" },
  ]));
  const rows = createStore(storage).loadDraft();
  assert.equal(rows.length, 3);
  for (const row of rows) {
    for (const field of FIELDS) assert.equal(typeof row[field as keyof typeof row], "string");
    assert.equal(row.kode, null);
    assert.equal(row.lk, null);
    assert.equal(row.s, null);
    assert.ok(Array.isArray(row.candidates));
  }
  assert.equal(rows[0].jenis, "");
  assert.equal(rows[1].jenis, "");
  assert.equal(rows[2].jenis, "A");
  assert.deepEqual(rows[0].candidates, []);
  assert.deepEqual(rows[1].candidates, []);
  assert.deepEqual(rows[2].candidates, []);
});

test("store: kode dipertahankan hanya bila 10 digit dengan lk dan s objek biasa", () => {
  const lk = { label: "Hal. 1" };
  const s = { label: "Hal. 2" };
  const draft = [
    { kode: "0111001236", lk, s },
    { kode: "0111001236", lk },
    { kode: "0111001236", s },
    { kode: "0111001236", lk: [], s },
    { kode: "123", lk, s },
    { kode: "011100123X", lk, s },
    { kode: 1234567890, lk, s },
  ];
  const storage = memory();
  storage.setItem(DRAFT_NAME, JSON.stringify(draft));
  const rows = createStore(storage).loadDraft();
  assert.equal(rows.length, draft.length);
  assert.deepEqual([rows[0].kode, rows[0].lk, rows[0].s], ["0111001236", lk, s]);
  for (const row of rows.slice(1)) assert.deepEqual([row.kode, row.lk, row.s], [null, null, null]);
});

test("store: saveDraft lalu loadDraft tidak menyimpan candidates dan mengembalikan candidates kosong", () => {
  const candidate = { ...CHOICE, nama: "BERAS", namaKual: "LAHAP" };
  const row = { ...chooseCode(createRow(READ), CHOICE), candidates: [candidate] };
  const storage = memory();
  const store = createStore(storage);
  assert.equal(store.saveDraft([row]), true);
  assert.equal("candidates" in JSON.parse(storage.getItem(DRAFT_NAME)!)[0], false);
  assert.deepEqual(store.loadDraft(), [{ ...row, candidates: [] }]);
});

test("createRow: kode Gemini masuk kodeTerbaca, sumber masuk detectedSource", () => {
  const row = createRow({ kode: "0742001008", sumber: "bl" });
  assert.equal(row.kodeTerbaca, "0742001008");
  assert.equal(row.kode, null);
  assert.equal(row.detectedSource, "bl");
  assert.equal(createRow({ sumber: "lain" }).detectedSource, null);
  assert.deepEqual([row.tgl, row.harga, row.masterNama, row.masterKual], ["", "", "", ""]);
});

test("chooseCode menyimpan nama master; jenis/kualitas membatalkannya, kolom BL tidak", () => {
  const done = chooseCode(createRow(READ), { ...CHOICE, nama: "BERAS", namaKual: "LAHAP LELE" });
  assert.deepEqual([done.masterNama, done.masterKual], ["BERAS", "LAHAP LELE"]);
  for (const field of ["tgl", "harga", "kodeTerbaca"]) assert.equal(editField(done, field, "9").kode, CHOICE.kode);
  for (const field of ["jenis", "kualitas"]) {
    const edited = editField(done, field, "X");
    assert.deepEqual([edited.kode, edited.masterNama, edited.masterKual], [null, "", ""]);
  }
});

test("needsAttention: baris BL tidak mewajibkan kualitas, baris HR mewajibkan", () => {
  const base = { ...READ, kualitas: "" };
  assert.equal(needsAttention(chooseCode(createRow({ ...base, sumber: "bl" }), CHOICE)), false);
  assert.equal(needsAttention(chooseCode(createRow({ ...base, sumber: "hr" }), CHOICE)), true);
});

test("draf mempertahankan kolom baru", () => {
  const store = createStore(memory());
  const row = chooseCode(createRow({ ...READ, tgl: "5", harga: "500", kode: "0742001008", sumber: "bl" }), {
    ...CHOICE, nama: "BERAS", namaKual: "LAHAP",
  });
  store.saveDraft([row]);
  assert.deepEqual(store.loadDraft(), [{ ...row, candidates: [] }]);
  assert.equal(store.loadDraft()[0].kodeTerbaca, "0742001008");
});

test("store: loadDraft mengosongkan candidates meskipun ada di storage lama", () => {
  const good = { kode: "0111001236", nama: "BERAS", namaKual: "LAHAP", lk: { label: "a" }, s: { label: "b" } };
  const storage = memory();
  storage.setItem(DRAFT_NAME, JSON.stringify([{ candidates: [good] }]));
  assert.deepEqual(createStore(storage).loadDraft()[0].candidates, []);
});

test("createAddedRow mewarisi label bersama baris non-kosong (D-115)", async () => {
  const { createAddedRow } = await import("../src/features/scan/domain/rows.ts");
  assert.equal(createAddedRow([{ detectedSource: "bl" }, { detectedSource: "bl" }]).detectedSource, "bl");
  assert.equal(createAddedRow([{ detectedSource: "hr" }, { detectedSource: "bl" }]).detectedSource, null);
  assert.equal(createAddedRow([{ detectedSource: "hr" }, { detectedSource: null }]).detectedSource, null);
  assert.equal(createAddedRow([]).detectedSource, null);
  const added = createAddedRow([{ detectedSource: "hr" }]);
  assert.equal(added.kode, null);
  assert.equal(added.jenis, "");
  assert.deepEqual(added.candidates, []);
});
