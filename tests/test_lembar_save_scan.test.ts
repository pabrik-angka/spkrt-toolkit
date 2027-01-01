import assert from "node:assert/strict";
import { test } from "node:test";

import { createRt } from "../src/features/lembar/data/rt-store.ts";
import { createBlRow, setBlLembar } from "../src/features/lembar/domain/bl-model.ts";
import { applyScanPayload } from "../src/features/lembar/domain/scan-apply.ts";
import type { BlRow, HrEntry, RtDoc, SaveScanPayload } from "../src/features/lembar/domain/types.ts";

const now = () => new Date("2027-01-01T00:00:00.000Z");
const rtKosong = () => createRt({ tahun: 2027, triwulan: 1, nomorRt: "02", now });

const entri = (nama: string): HrEntry => ({
  kode: null,
  nama,
  namaKual: "",
  jumlah: 1,
  satuan: "kg",
  nilai: 1000,
  cara: 1,
  pasar: 1,
});
const banyak = (n: number) => Array.from({ length: n }, (_, i) => entri(`e${i}`));
const baris = (nama: string): BlRow => ({ ...createBlRow(), nama });

const hr = (mode: "append" | "replace", entries: HrEntry[]): SaveScanPayload => ({
  nomorRt: 2,
  source: "hr",
  hari: 2,
  mode,
  entries,
});
const bl = (mode: "append" | "replace", rows: BlRow[]): SaveScanPayload => ({
  nomorRt: 2,
  source: "bl",
  bulan: 1,
  mode,
  rows,
});

const rtHr = (): RtDoc => ({
  ...rtKosong(),
  art: [],
  lk: { hari: { 1: [entri("hari1")], 2: [entri("lama")] }, konversi: {}, pasar: {} },
  bl: setBlLembar(rtKosong(), 1, 1, [baris("bl-lama")], now).bl,
});

const namaHari = (rt: RtDoc, hari: 1 | 2) => rt.lk.hari[hari]?.map((item) => item.nama);

test("HR append menambah ke hari terpilih; hari lain dan bl tetap", () => {
  const asal = rtHr();
  const hasil = applyScanPayload(asal, hr("append", [entri("baru")]), now);
  assert.deepEqual(namaHari(hasil, 2), ["lama", "baru"]);
  assert.deepEqual(namaHari(hasil, 1), ["hari1"]);
  assert.deepEqual(hasil.bl, asal.bl);
  assert.deepEqual(hasil.art, asal.art);
});

test("HR replace hanya mengganti hari terpilih", () => {
  const asal = rtHr();
  const hasil = applyScanPayload(asal, hr("replace", [entri("baru")]), now);
  assert.deepEqual(namaHari(hasil, 2), ["baru"]);
  assert.deepEqual(namaHari(hasil, 1), ["hari1"]);
  assert.deepEqual(hasil.bl, asal.bl);
});

test("HR append yang melewati 200 baris per hari ditolak tanpa mengubah rt", () => {
  const asal = applyScanPayload(rtKosong(), hr("replace", banyak(150)), now);
  const salinan = structuredClone(asal);
  assert.throws(() => applyScanPayload(asal, hr("append", banyak(60)), now), RangeError);
  assert.deepEqual(asal, salinan);
});

test("BL append memakai nomor lembar berikutnya", () => {
  const hasil = applyScanPayload(rtHr(), bl("append", [baris("bl-baru")]), now);
  assert.deepEqual(Object.keys(hasil.bl), ["1-1", "1-2"]);
  assert.equal(hasil.bl["1-2"].rows[0].nama, "bl-baru");
});

test("BL replace mengganti hanya bulan terpilih", () => {
  let asal = rtHr();
  asal = setBlLembar(asal, 1, 2, [baris("dua")], now);
  asal = setBlLembar(asal, 2, 1, [baris("bulan-dua")], now);
  const hasil = applyScanPayload(asal, bl("replace", [baris("bl-baru")]), now);
  assert.deepEqual(Object.keys(hasil.bl), ["1-1", "2-1"]);
  assert.equal(hasil.bl["1-1"].rows[0].nama, "bl-baru");
  assert.deepEqual(hasil.bl["2-1"], asal.bl["2-1"]);
  assert.deepEqual(hasil.lk, asal.lk);
});

test("BL append saat lembar 999 sudah ada ditolak tanpa mengubah rt", () => {
  const asal = setBlLembar(rtKosong(), 1, 999, [baris("akhir")], now);
  const salinan = structuredClone(asal);
  assert.throws(() => applyScanPayload(asal, bl("append", [baris("x")]), now), RangeError);
  assert.deepEqual(asal, salinan);
});

test("payload tanpa baris ditolak pada append dan replace", () => {
  const asal = rtHr();
  const salinan = structuredClone(asal);
  for (const mode of ["append", "replace"] as const) {
    assert.throws(() => applyScanPayload(asal, hr(mode, []), now), RangeError);
    assert.throws(() => applyScanPayload(asal, bl(mode, []), now), RangeError);
  }
  assert.deepEqual(asal, salinan);
});
