import assert from "node:assert/strict";
import test from "node:test";
import {
  BL_COLUMNS,
  blKey,
  createBlRow,
  listBlLembar,
  nextBlLembarNumber,
  nilaiHitung,
  normalizeBlData,
  normalizeBlRow,
  normalizeSatuan,
  parseInteger,
  parseJumlah,
  parseKode,
  pasarEfektif,
  removeBlLembar,
  replaceBlBulan,
  setBlCell,
  setBlLembar,
  splitKode,
  toBlRows,
} from "../src/features/lembar/domain/bl-model.ts";
import type { BlRow, BulanBl } from "../src/features/lembar/domain/bl-model.ts";
import { createRt } from "../src/features/lembar/data/rt-store.ts";

const now = () => new Date("2027-01-15T08:00:00.000Z");
const baseRt = () => createRt({ tahun: 2027, triwulan: 1, nomorRt: "03", now });
const row = (over: Partial<BlRow> = {}): BlRow => ({ ...createBlRow(), ...over });

test("BL_COLUMNS tepat sepuluh kolom berurutan; baris kosong memakai null dan teks kosong", () => {
  assert.deepEqual([...BL_COLUMNS], ["tgl", "no", "kode", "nama", "jumlah", "satuan", "harga", "nilai", "cara", "pasar"]);
  assert.deepEqual(createBlRow(), {
    tgl: null, no: null, kode: "", nama: "", jumlah: null, satuan: "", harga: null, nilai: null, cara: null, pasar: null,
  });
});

test("parseInteger membuang pemisah ribuan", () => {
  assert.equal(parseInteger("125,000"), 125000);
  assert.equal(parseInteger("2.500.000"), 2500000);
  assert.equal(parseInteger("1 5"), 15);
  assert.equal(parseInteger(""), null);
  assert.equal(parseInteger("  "), null);
  for (const text of ["-3", "abc", "1.5x", "?"]) assert.equal(parseInteger(text), "?", text);
});

test("parseJumlah: titik atau koma tunggal adalah desimal", () => {
  assert.equal(parseJumlah("1"), 1);
  assert.equal(parseJumlah("1,5"), 1.5);
  assert.equal(parseJumlah("1.5"), 1.5);
  assert.equal(parseJumlah("0,25"), 0.25);
  assert.equal(parseJumlah(""), null);
  for (const text of ["1,5,2", "kg", "-1", "?"]) assert.equal(parseJumlah(text), "?", text);
});

test("parseJumlah: titik ribuan dibaca seperti splitJumlah (D-111)", () => {
  assert.equal(parseJumlah("1.500"), 1500);
  assert.equal(parseJumlah("1.500.000"), 1500000);
  assert.equal(parseJumlah("1.500,5"), 1500.5);
  assert.equal(parseJumlah("1,500"), 1.5);
  assert.equal(parseJumlah("1,125"), 1.125);
  assert.equal(parseJumlah("0.500"), 0.5);
  assert.equal(parseJumlah("01.500"), 1.5);
  for (const text of ["1.50.0", "1,500.5"]) assert.equal(parseJumlah(text), "?", text);
});

test("parseKode dan normalizeSatuan", () => {
  assert.equal(parseKode("121 100 5001"), "1211005001");
  assert.equal(parseKode(""), "");
  assert.equal(parseKode("12110O5001"), "?");
  assert.equal(normalizeSatuan("  kali "), "KALI");
  assert.equal(normalizeSatuan("a".repeat(30)), "A".repeat(20));
  assert.equal(normalizeSatuan("12"), "");
  assert.equal(normalizeSatuan(7), "");
});

test("normalizeBlRow membuang nilai tak sah dan kunci asing", () => {
  assert.deepEqual(normalizeBlRow({ kode: 5, satuan: 7, cara: "x", keterangan: "rahasia" }), createBlRow());
  assert.deepEqual(normalizeBlRow(null), createBlRow());
  const out = normalizeBlRow({ tgl: 1.5, no: -1, jumlah: 1.5, harga: "?", kode: "123", nama: "n".repeat(200) });
  assert.equal(out.tgl, null);
  assert.equal(out.no, null);
  assert.equal(out.jumlah, 1.5);
  assert.equal(out.harga, "?");
  assert.equal(out.kode, "");
  assert.equal(out.nama.length, 120);
});

test("nilaiHitung, splitKode, pasarEfektif, blKey", () => {
  assert.equal(nilaiHitung(row({ jumlah: 2.5, harga: 1000 })), 2500);
  assert.equal(nilaiHitung(row({ jumlah: 3, harga: 3333 })), 9999);
  assert.equal(nilaiHitung(row({ jumlah: "?", harga: 5 })), null);
  assert.deepEqual(splitKode("1211005001"), { kom: "1211005", kual: "001" });
  assert.equal(splitKode("121100500"), null);
  assert.equal(pasarEfektif(row()), 1);
  assert.equal(pasarEfektif(row({ pasar: 4 })), 4);
  assert.equal(pasarEfektif(row({ pasar: "?" })), "?");
  assert.equal(blKey(1, 3), "1-3");
});

test("setBlLembar memotong 200 baris dan menolak bulan atau lembar tak sah", () => {
  const rt = baseRt();
  const next = setBlLembar(rt, 1, 2, Array.from({ length: 250 }, () => createBlRow()), now);
  assert.equal(next.bl["1-2"].rows.length, 200);
  assert.equal(next.bl["1-2"].diubah, "2027-01-15T08:00:00.000Z");
  assert.deepEqual(rt.bl, {}, "RT lama tidak berubah");
  assert.throws(() => setBlLembar(rt, 3 as BulanBl, 1, []), RangeError);
  for (const lembar of [0, 1000, 1.5]) assert.throws(() => setBlLembar(rt, 1, lembar, []), RangeError);
});

test("mengganti atau menghapus satu lembar tidak mengubah lembar lain dan dicek miliknya", () => {
  let rt = setBlLembar(baseRt(), 2, 2, [row({ no: 3 })], now);
  rt = setBlLembar(rt, 1, 3, [row({ no: 2 })], now);
  rt = setBlLembar(rt, 1, 2, [row({ no: 1 })], now);
  rt = { ...rt, dicek: ["BL1-2/A#0", "BL1-3/A#0", "BL1-20/A#0", "S4#1"] };
  const next = setBlLembar(rt, 1, 2, [row({ no: 9 })], now);
  assert.deepEqual(next.bl["1-3"], rt.bl["1-3"]);
  assert.deepEqual(next.bl["2-2"], rt.bl["2-2"]);
  assert.deepEqual(next.dicek, ["BL1-3/A#0", "BL1-20/A#0", "S4#1"]);
  assert.deepEqual(Object.keys(next.bl), ["1-2", "1-3", "2-2"]);
  const removed = removeBlLembar(rt, 1, 2);
  assert.deepEqual(Object.keys(removed.bl), ["1-3", "2-2"]);
  assert.deepEqual(removed.dicek, ["BL1-3/A#0", "BL1-20/A#0", "S4#1"]);
  assert.deepEqual(listBlLembar(removed), [
    { bulan: 1, lembar: 3, jumlahBaris: 1 },
    { bulan: 2, lembar: 2, jumlahBaris: 1 },
  ]);
});

test("setBlCell mengurai teks, tidak mengubah RT lama, dan menolak sasaran yang tidak ada", () => {
  const rt = setBlLembar(baseRt(), 1, 1, [row()], now);
  assert.equal(setBlCell(rt, 1, 1, 0, "harga", "3.000").bl["1-1"].rows[0].harga, 3000);
  assert.equal(setBlCell(rt, 1, 1, 0, "harga", 2.5).bl["1-1"].rows[0].harga, null);
  assert.equal(setBlCell(rt, 1, 1, 0, "jumlah", "1,5").bl["1-1"].rows[0].jumlah, 1.5);
  assert.equal(setBlCell(rt, 1, 1, 0, "satuan", "kg").bl["1-1"].rows[0].satuan, "KG");
  assert.equal(rt.bl["1-1"].rows[0].harga, null);
  assert.throws(() => setBlCell(rt, 2, 1, 0, "harga", "1"), RangeError);
  assert.throws(() => setBlCell(rt, 1, 1, 1, "harga", "1"), RangeError);
  assert.throws(() => setBlCell(rt, 1, 1, 0, "lain" as "harga", "1"), RangeError);
});

test("normalizeBlData membuang entri tak sah, menghitung ulang kunci, dan mengurutkan", () => {
  const entry = (bulan: number, lembar: number) => ({ bulan, lembar, diubah: "bukan tanggal", rows: [{}] });
  const data = normalizeBlData({ x: entry(2, 1), "5-1": entry(5, 1), y: entry(1, 1000), z: entry(1, 10), w: entry(1, 2), v: null });
  assert.deepEqual(Object.keys(data), ["1-2", "1-10", "2-1"]);
  assert.deepEqual(data["1-2"], { bulan: 1, lembar: 2, diubah: "", rows: [createBlRow()] });
  assert.deepEqual(normalizeBlData(undefined), {});
});

test("toBlRows memetakan baris scan ke baris BL (T-085)", () => {
  const [hasil] = toBlRows([
    {
      tgl: "5", no: "2", kode: "1211005001", jenis: "Sewa", kualitas: "Rumah",
      jumlah: "1 BULAN", harga: "15.000,00", nilai: "Rp 15.000,-", cara: "1", pasar: "4",
    },
  ]);
  assert.deepEqual(hasil, {
    tgl: 5, no: 2, kode: "1211005001", nama: "Sewa Rumah",
    jumlah: 1, satuan: "BULAN", harga: 15000, nilai: 15000, cara: 1, pasar: 4,
  });
});

test("toBlRows: isian tak pasti menjadi ?, kosong menjadi null (T-085)", () => {
  const [ganda, kosong] = toBlRows([
    { jenis: "Gula", jumlah: "2 x 500 gr", harga: "1.000,500", nilai: "lima" },
    { jenis: "Garam", jumlah: "", harga: "" },
  ]);
  assert.equal(ganda?.jumlah, "?");
  assert.equal(ganda?.harga, "?");
  assert.equal(ganda?.nilai, "?");
  assert.equal(kosong?.jumlah, null);
  assert.equal(kosong?.harga, null);
  assert.equal(kosong?.nilai, null);
  assert.equal(toBlRows([{ jumlah: "500 gram" }])[0]?.satuan, "G");
});

test("toBlRows membuang baris kosong lalu membatasi 200 baris (T-085)", () => {
  const isi = Array.from({ length: 250 }, (_, i) => ({ jenis: `Barang ${i}` }));
  const hasil = toBlRows([{ kode: null, jenis: " ", jumlah: "" }, {}, ...isi]);
  assert.equal(hasil.length, 200);
  assert.equal(hasil[0]?.nama, "Barang 0");
});

test("nextBlLembarNumber memakai nomor terbesar bulan itu ditambah satu (T-085)", () => {
  let rt = setBlLembar(baseRt(), 1, 1, [row()], now);
  rt = setBlLembar(rt, 1, 3, [row()], now);
  assert.equal(nextBlLembarNumber(rt.bl, 1), 4);
  assert.equal(nextBlLembarNumber(rt.bl, 2), 1);
});

test("replaceBlBulan mengganti semua lembar satu bulan saja (T-085)", () => {
  let rt = setBlLembar(baseRt(), 1, 1, [row({ no: 1 })], now);
  rt = setBlLembar(rt, 1, 2, [row({ no: 2 })], now);
  rt = setBlLembar(rt, 2, 1, [row({ no: 3 })], now);
  rt = { ...rt, dicek: ["BL1-1/A#0", "BL1-2/A#0", "BL2-1/A#0", "S4#1"] };
  const next = replaceBlBulan(rt, 1, [row({ no: 9 })], now);
  assert.deepEqual(Object.keys(next.bl), ["1-1", "2-1"]);
  assert.equal(next.bl["1-1"].rows[0].no, 9);
  assert.deepEqual(next.bl["2-1"], rt.bl["2-1"]);
  assert.deepEqual(next.dicek, ["BL2-1/A#0", "S4#1"]);
  assert.deepEqual(next.art, rt.art);
  assert.deepEqual(next.lk, rt.lk);
  assert.deepEqual(Object.keys(rt.bl), ["1-1", "1-2", "2-1"], "RT lama tidak berubah");
});

test("setBlCell membaca harga dan nilai sebagai rupiah (T-085)", () => {
  const rt = setBlLembar(baseRt(), 1, 1, [row({ harga: 1, nilai: 1 })], now);
  for (const col of ["harga", "nilai"] as const) {
    assert.equal(setBlCell(rt, 1, 1, 0, col, "15.000,00").bl["1-1"].rows[0][col], 15000, col);
    assert.equal(setBlCell(rt, 1, 1, 0, col, "1.000,500").bl["1-1"].rows[0][col], "?", col);
    assert.equal(setBlCell(rt, 1, 1, 0, col, "").bl["1-1"].rows[0][col], null, col);
  }
});
