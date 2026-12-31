// Tes src/features/lembar/domain/hr-model.ts (T-081): model entri HR per hari dan pembacaan angka.
import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmptyLk,
  MAX_ENTRI_HARI,
  normalizeLk,
  normalizeSatuan,
  parseRupiah,
  splitJumlah,
  toHrEntries,
} from "../src/features/lembar/domain/hr-model.ts";

const KODE = "0111001001";
const entry = {
  kode: KODE,
  nama: "Beras",
  namaKual: "Medium",
  jumlah: 2,
  satuan: "kg",
  nilai: 30000,
  cara: 1,
  pasar: 4,
};

test("splitJumlah memisahkan angka dan satuan", () => {
  assert.deepEqual(splitJumlah("2 kg"), { jumlah: 2, satuan: "kg" });
  assert.deepEqual(splitJumlah("2,5 Kg."), { jumlah: 2.5, satuan: "kg" });
  assert.deepEqual(splitJumlah("1/2 kg"), { jumlah: 0.5, satuan: "kg" });
  assert.deepEqual(splitJumlah("1.500 gr"), { jumlah: 1500, satuan: "g" });
  assert.deepEqual(splitJumlah("secukupnya"), { jumlah: null, satuan: "secukupnya" });
});

test("splitJumlah: titik atau koma tunggal berarti desimal, pecahan campuran dijumlah", () => {
  assert.deepEqual(splitJumlah("1,5 liter"), { jumlah: 1.5, satuan: "l" });
  assert.deepEqual(splitJumlah("1.5 ltr"), { jumlah: 1.5, satuan: "l" });
  assert.deepEqual(splitJumlah("0.500 kg"), { jumlah: 0.5, satuan: "kg" });
  assert.deepEqual(splitJumlah("1 1/2 kg"), { jumlah: 1.5, satuan: "kg" });
  assert.deepEqual(splitJumlah("2kg"), { jumlah: 2, satuan: "kg" });
  assert.deepEqual(splitJumlah("3"), { jumlah: 3, satuan: "" });
});

test("splitJumlah: isian yang tidak pasti tidak ditebak", () => {
  assert.equal(splitJumlah("1-2 kg").jumlah, null);
  assert.equal(splitJumlah("1/0 kg").jumlah, null);
  assert.deepEqual(splitJumlah("?"), { jumlah: null, satuan: "" });
  assert.deepEqual(splitJumlah(""), { jumlah: null, satuan: "" });
});

test("parseRupiah membaca ribuan; isian tak terbaca menjadi null", () => {
  assert.equal(parseRupiah("Rp 15.000,-"), 15000);
  assert.equal(parseRupiah("Rp. 1.250.000"), 1250000);
  assert.equal(parseRupiah("15000"), 15000);
  for (const text of ["?", "", "-500", "15.00,5", "lima ribu"]) assert.equal(parseRupiah(text), null, text);
});

test("normalizeSatuan: huruf kecil; sinonim hanya kg, g, l", () => {
  assert.equal(normalizeSatuan("Kilogram"), "kg");
  assert.equal(normalizeSatuan("GRAM"), "g");
  assert.equal(normalizeSatuan("gr."), "g");
  assert.equal(normalizeSatuan("Liter"), "l");
  assert.equal(normalizeSatuan("ltr"), "l");
  assert.equal(normalizeSatuan(" Ons "), "ons");
  assert.equal(normalizeSatuan("kilo"), "kilo");
  assert.equal(normalizeSatuan("12"), "");
});

test("createEmptyLk memberi wadah kosong yang baru tiap panggilan", () => {
  assert.deepEqual(createEmptyLk(), { hari: {}, konversi: {}, pasar: {} });
  assert.notEqual(createEmptyLk().hari, createEmptyLk().hari);
});

test("normalizeLk mempertahankan data sah", () => {
  const lk = { hari: { 1: [entry], 7: [entry] }, konversi: { [`${KODE}|kg`]: 1 }, pasar: { [`${KODE}|1`]: 3 } };
  assert.deepEqual(normalizeLk(lk), lk);
  assert.deepEqual(normalizeLk(JSON.parse(JSON.stringify(lk))), lk);
});

test("normalizeLk membuang data tak sah dan kunci di luar model", () => {
  for (const raw of [undefined, null, "teks", [], {}]) assert.deepEqual(normalizeLk(raw), createEmptyLk());
  const lk = normalizeLk({
    nama: "Budi",
    hari: {
      0: [entry],
      2: [],
      3: "bukan larik",
      4: [null, "x", { kode: "123", jumlah: -1, satuan: "Gram", nilai: 1.5, cara: 3, pasar: 9, alamat: "Jl. X" }],
      8: [entry],
    },
    konversi: { [`${KODE}|kg`]: 0, "salah|kg": 1, [`${KODE}|ons`]: 0.1 },
    pasar: { [`${KODE}|3`]: 1, [`${KODE}|1`]: 6, [`${KODE}|2`]: 5 },
  });
  assert.deepEqual(lk, {
    hari: {
      4: [{ kode: null, nama: "", namaKual: "", jumlah: null, satuan: "g", nilai: null, cara: null, pasar: null }],
    },
    konversi: { [`${KODE}|ons`]: 0.1 },
    pasar: { [`${KODE}|2`]: 5 },
  });
});

test("normalizeLk: urutan kunci konversi dan pasar baku", () => {
  const a = normalizeLk({ konversi: { [`${KODE}|ons`]: 1, [`${KODE}|kg`]: 2 } });
  const b = normalizeLk({ konversi: { [`${KODE}|kg`]: 2, [`${KODE}|ons`]: 1 } });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("splitJumlah: angka ganda tidak ditebak, teks utuh dipertahankan (T-096)", () => {
  for (const text of ["2 x 500 gr", "2x500gr", "2 kg x 3"]) {
    assert.deepEqual(splitJumlah(text), { jumlah: null, satuan: text }, text);
  }
});

test("splitJumlah: angka yang menempel pada huruf satuan tetap terbaca (T-096)", () => {
  assert.deepEqual(splitJumlah("2 m3"), { jumlah: 2, satuan: "m3" });
});

test("splitJumlah: teks berangka tanpa huruf tidak hilang (T-096)", () => {
  assert.deepEqual(splitJumlah("1-2"), { jumlah: null, satuan: "1-2" });
  assert.deepEqual(splitJumlah("?"), { jumlah: null, satuan: "" });
  assert.deepEqual(splitJumlah(""), { jumlah: null, satuan: "" });
});

test("normalizeLk mempertahankan satuan berangka pada jumlah null (T-096)", () => {
  const raw = { hari: { 1: [{ ...entry, jumlah: null, satuan: "1-2" }] } };
  const sekali = normalizeLk(raw);
  assert.equal(sekali.hari[1]?.[0]?.satuan, "1-2");
  assert.equal(normalizeLk(JSON.parse(JSON.stringify(sekali))).hari[1]?.[0]?.satuan, "1-2");
});

test("parseRupiah menolak pemisah ribuan campuran (T-096)", () => {
  assert.equal(parseRupiah("1.000,500"), null);
  assert.equal(parseRupiah("1,000.500"), null);
  assert.equal(parseRupiah("Rp 15.000,-"), 15000);
  assert.equal(parseRupiah("Rp. 1.250.000"), 1250000);
  assert.equal(parseRupiah("1.000,00"), 1000);
  assert.equal(parseRupiah("15000"), 15000);
});

test("toHrEntries memetakan baris scan ke entri HR (T-085)", () => {
  const [hasil] = toHrEntries([
    {
      kode: KODE,
      masterNama: "Beras",
      masterKual: "Medium",
      jenis: "brs",
      kualitas: "sedang",
      jumlah: "2 Kg",
      nilai: "Rp 30.000,-",
      cara: "1",
      pasar: "4",
    },
  ]);
  assert.deepEqual(hasil, entry);
});

test("toHrEntries: fallback nama, jumlah ganda, serta cara dan pasar di luar rentang (T-085)", () => {
  const [hasil] = toHrEntries([
    { kode: null, jenis: "Gula", kualitas: "Pasir", jumlah: "2 x 500 gr", cara: "3", pasar: "6" },
  ]);
  assert.deepEqual(hasil, {
    kode: null,
    nama: "Gula",
    namaKual: "Pasir",
    jumlah: null,
    satuan: "2 x 500 gr",
    nilai: null,
    cara: null,
    pasar: null,
  });
});

test("toHrEntries membuang baris kosong lalu membatasi 200 baris (T-085)", () => {
  assert.equal(MAX_ENTRI_HARI, 200);
  const kosong = { kode: null, jenis: " ", jumlah: "", nilai: "" };
  const isi = Array.from({ length: 250 }, (_, i) => ({ jenis: `Barang ${i}` }));
  const hasil = toHrEntries([kosong, {}, ...isi]);
  assert.equal(hasil.length, 200);
  assert.equal(hasil[0]?.nama, "Barang 0");
});
