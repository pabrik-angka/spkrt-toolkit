import assert from "node:assert/strict";
import test from "node:test";
import { ART_COLUMNS, UNREADABLE, createArtRow, normalizeArtRow, parseCell } from "../src/features/lembar/domain/art-model.ts";

test("ART_COLUMNS: tepat 13 nama berurutan k3 sampai k15, tidak bisa diubah", () => {
  assert.deepEqual([...ART_COLUMNS], ["k3", "k4", "k5", "k6", "k7", "k8", "k9", "k10", "k11", "k12", "k13", "k14", "k15"]);
  assert.equal(Object.isFrozen(ART_COLUMNS), true);
  assert.equal(UNREADABLE, "?");
});

test("parseCell: kosong menjadi null", () => {
  assert.equal(parseCell(""), null);
  assert.equal(parseCell("  "), null);
  assert.equal(parseCell(undefined), null);
  assert.equal(parseCell(null), null);
});

test("parseCell: bilangan bulat tak negatif", () => {
  assert.equal(parseCell("7"), 7);
  assert.equal(parseCell(" 7 "), 7);
  assert.equal(parseCell("0"), 0);
  assert.equal(parseCell("05"), 5);
  assert.equal(parseCell("110"), 110);
});

test("parseCell: umur dua kotak '2 5' atau '25' menjadi 25", () => {
  assert.equal(parseCell("2 5"), 25);
  assert.equal(parseCell("25"), 25);
  assert.equal(parseCell("0  5"), 5);
});

test("parseCell: tiga kotak satu digit '1 1 0' menjadi 110 (batas atas umur)", () => {
  assert.equal(parseCell("1 1 0"), 110);
});

test("parseCell: satu kotak hanya satu digit dan paling banyak tiga kotak, selebihnya '?'", () => {
  // '12 3': kotak pertama berisi dua digit, bukan hasil baca yang sah; jangan jadi 123.
  assert.equal(parseCell("12 3"), "?");
  // '1 23': kotak sesudah yang pertama berisi dua digit; sama, jangan jadi 123.
  assert.equal(parseCell("1 23"), "?");
  // '1 2 3 4': empat kotak melebihi lebar kolom umur; jangan jadi 1234.
  assert.equal(parseCell("1 2 3 4"), "?");
});

test("parseCell: tak terbaca atau tak sah menjadi '?'", () => {
  for (const text of ["?", "abc", "1.5", "-3", "1,5", "12 ab", "99999999999999999999"]) {
    assert.equal(parseCell(text), "?", `masukan ${JSON.stringify(text)}`);
  }
});

test("normalizeArtRow: kunci hilang null; nilai tak sah null; '?' dipertahankan", () => {
  const row = normalizeArtRow({ k3: 1, k4: "x", k5: "?" });
  assert.equal(row.k3, 1);
  assert.equal(row.k4, null);
  assert.equal(row.k5, "?");
  for (const col of ART_COLUMNS.filter((c) => !["k3", "k4", "k5"].includes(c))) assert.equal(row[col], null, col);
  assert.deepEqual(Object.keys(row), [...ART_COLUMNS]);
});

test("normalizeArtRow: menolak negatif, pecahan, teks angka, NaN, dan kunci asing (tanpa nama)", () => {
  const row = normalizeArtRow({ k3: -1, k4: 1.5, k5: "25", k6: Number.NaN, k7: Infinity, k8: 0, nama: "BUDI", alamat: "x" });
  assert.equal(row.k3, null);
  assert.equal(row.k4, null);
  assert.equal(row.k5, null);
  assert.equal(row.k6, null);
  assert.equal(row.k7, null);
  assert.equal(row.k8, 0);
  assert.deepEqual(Object.keys(row), [...ART_COLUMNS]);
  assert.equal("nama" in row, false);
});

test("normalizeArtRow: masukan bukan objek menjadi baris kosong", () => {
  for (const raw of [undefined, null, "x", 5, [], [1, 2]]) {
    assert.deepEqual(normalizeArtRow(raw), createArtRow());
  }
});

test("createArtRow: 13 sel null dan tiap panggilan objek baru", () => {
  const a = createArtRow();
  assert.deepEqual(Object.keys(a), [...ART_COLUMNS]);
  assert.equal(Object.values(a).every((v) => v === null), true);
  assert.notEqual(createArtRow(), a);
});
