import assert from "node:assert/strict";
import test from "node:test";
import { TAHUN, defaultTriwulan, formatNomorRuta, parseNomorRuta } from "../src/features/lembar/domain/ruta.ts";
import { createRt, normalizeRt } from "../src/features/lembar/data/rt-store.ts";

test("TAHUN tetap 2027", () => {
  assert.equal(TAHUN, 2027);
});

test("parseNomorRuta menerima 1-10 dengan nol di depan dan spasi tepi", () => {
  for (const s of ["1", "01", "001", "0001", " 1 "]) assert.equal(parseNomorRuta(s), 1, s);
  assert.equal(parseNomorRuta("10"), 10);
});

test("parseNomorRuta menolak selain angka 1-10", () => {
  for (const s of ["", "0", "11", "1a", "-1", "1.0"]) assert.equal(parseNomorRuta(s), null, s);
});

test("formatNomorRuta memberi dua digit", () => {
  assert.equal(formatNomorRuta(1), "01");
  assert.equal(formatNomorRuta(10), "10");
});

test("defaultTriwulan: sebelum 2027 = 1, sesudah = 4, selama 2027 mengikuti bulan", () => {
  assert.equal(defaultTriwulan(new Date(2026, 11, 29)), 1);
  assert.equal(defaultTriwulan(new Date(2027, 0, 1)), 1);
  assert.equal(defaultTriwulan(new Date(2027, 4, 1)), 2);
  assert.equal(defaultTriwulan(new Date(2027, 8, 30)), 3);
  assert.equal(defaultTriwulan(new Date(2027, 11, 31)), 4);
  assert.equal(defaultTriwulan(new Date(2028, 0, 1)), 4);
});

test("normalizeRt membakukan nomor ruta menjadi dua digit; nomor di atas 10 tetap terbaca", () => {
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "001" })!.id, "2027-T1-01");
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "1" })!.nomorRt, "01");
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "25" })!.nomorRt, "25");
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "120" })!.nomorRt, "120");
});

test("createRt menyimpan nomor ruta dalam bentuk baku", () => {
  const rt = createRt({ tahun: 2027, triwulan: 1, nomorRt: "1" });
  assert.equal(rt.nomorRt, "01");
  assert.equal(rt.id, "2027-T1-01");
});
