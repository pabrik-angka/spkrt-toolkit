import assert from "node:assert/strict";
import test from "node:test";
import { buildKode } from "../src/lib/kode.ts";
import * as match from "../src/features/scan/domain/match.ts";
import type { MatchDb } from "../src/features/scan/domain/types.ts";

const { filterCandidates, findCandidates, pickAuto, similarity } = match;

const KOM = [
  { id: 1, kode_kom: "0123001", nama: "TEH BUBUK / CELUP", kual: [["1", "999"], ["62", "SARI MURNI"]] },
  { id: 2, kode_kom: "0115002", nama: "MINYAK GORENG", kual: [["3", "BIMOLI"], ["34", "SARI MURNI"]] },
  { id: 3, kode_kom: "0111001", nama: "BERAS", kual: [["1", "77"], ["236", "LAHAP LELE"]] },
];
const mockDb = {
  async search(term: string) {
    const t = term.toUpperCase();
    return KOM.filter((k) => k.nama.includes(t) || k.kual.some((q) => q[1].includes(t))).map((k) => ({
      id: k.id, kode_kom: k.kode_kom, nama: k.nama,
      matchedKualitas: k.kual.filter((q) => q[1].includes(t)).map((q) => ({ kode_kual: q[0], nama_kual: q[1] })),
    }));
  },
  async getKualitas(id: number) {
    return KOM.find((k) => k.id === id)!.kual.map(([kode_kual, nama_kual]) => ({ kode_kual, nama_kual }));
  },
};

const db = mockDb as unknown as MatchDb;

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
  assert.equal(pickAuto(list)!.kode, "0115002003");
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

const fake = (items: { id: number; kode_kom: string; nama: string; kual: string }[]) => ({
  async search(term: string) {
    const t = term.toUpperCase();
    return items.filter((k) => k.nama.includes(t) || k.kual.includes(t)).map((k) => ({
      id: k.id, kode_kom: k.kode_kom, nama: k.nama,
      matchedKualitas: k.kual.includes(t) ? [{ kode_kual: "1", nama_kual: k.kual }] : [],
    }));
  },
  async getKualitas(id: number) {
    return [{ kode_kual: "1", nama_kual: items.find((k) => k.id === id)!.kual }];
  },
});
const MEAT = [
  { id: 1, kode_kom: "0112003", nama: "DAGING AYAM RAS", kual: "PAHA" },
  { id: 2, kode_kom: "0112010", nama: "DAGING ANJING", kual: "SEGAR" },
];

test("nama komoditas lebih menentukan daripada kualitas umum", async () => {
  const list = await findCandidates(fake(MEAT) as unknown as MatchDb, { jenis: "DAGING AYAM RAS", kualitas: "SEGAR" });
  assert.equal(list[0].kode, "0112003001");
});

test("kualitas umum saja tidak memunculkan calon tak relevan", async () => {
  assert.deepEqual(await findCandidates(fake(MEAT) as unknown as MatchDb, { jenis: "ES DEGAN", kualitas: "SEGAR" }), []);
});

test("pickAuto: hanya tepat satu calon cocok persis yang diisi otomatis", () => {
  const exact = (kode: string) => ({ kode, exact: true });
  const loose = (kode: string) => ({ kode, exact: false });
  assert.equal(pickAuto([exact("0111001001"), exact("0111001002")]), null);
  assert.equal(pickAuto([loose("0111001003"), exact("0111001004"), loose("0111001005")])!.kode, "0111001004");
  assert.equal(pickAuto([loose("0111001006"), loose("0111001007")]), null);
  assert.equal(pickAuto([]), null);
});

test("findCandidates: tanpa batas 5 calon/30 komoditas dan db.search berbatas 1000", async () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    kode_kom: `0113${String(i + 1).padStart(3, "0")}`,
    nama: `IKAN ${i + 1}`,
  }));
  const searchCalls: [string, number][] = [];
  const manyDb = {
    async search(term: string, limit: number) {
      searchCalls.push([term, limit]);
      return rows.map((r) => ({ ...r, matchedKualitas: [] }));
    },
    async getKualitas() {
      return [
        { kode_kual: "1", nama_kual: "SEGAR" },
        { kode_kual: "2", nama_kual: "BEKU" },
      ];
    },
  };
  const list = await findCandidates(manyDb as unknown as MatchDb, { jenis: "IKAN", kualitas: "" });
  assert.equal(list.length, 80);
  assert.ok(searchCalls.length > 0 && searchCalls.every(([, limit]) => limit === 1000));
});

test("verifyScannedCode: cocok terisi, bertentangan hanya calon teratas, tak ada di DB kosong", async () => {
  const bca = {
    async search(term: string) {
      return term === "0742001" ? [{ id: 9, kode_kom: "0742001", nama: "ADMINISTRASI BANK", matchedKualitas: [] }] : [];
    },
    async getKualitas() {
      return [{ kode_kual: "8", nama_kual: "BCA" }];
    },
  } as unknown as MatchDb;
  const ok = await match.verifyScannedCode(bca, "0742001008", "BCA");
  assert.equal(ok.auto?.kode, "0742001008");
  assert.deepEqual([ok.auto?.nama, ok.auto?.namaKual], ["ADMINISTRASI BANK", "BCA"]);
  assert.equal((await match.verifyScannedCode(bca, "0742001008", "")).auto?.kode, "0742001008");
  const clash = await match.verifyScannedCode(bca, "0742001008", "SABUN MANDI");
  assert.equal(clash.auto, null);
  assert.equal(clash.extra[0].kode, "0742001008");
  for (const kode of ["0742001999", "0999999001", "123", ""]) {
    assert.deepEqual(await match.verifyScannedCode(bca, kode, "BCA"), { auto: null, extra: [] });
  }
});

test("filterCandidates: menyaring semua kata di kode/nama/kualitas, tak peka huruf besar, urutan tetap", () => {
  const list = [
    { kode: "0111001001", nama: "BERAS", namaKual: "IR 64" },
    { kode: "0111001002", nama: "BERAS", namaKual: "PANDAN WANGI" },
    { kode: "0111001003", nama: "BERAS", namaKual: "PANDAN LOKAL" },
  ];
  assert.deepEqual(filterCandidates(list, "beras pandan"), [list[1], list[2]]);
  assert.deepEqual(filterCandidates(list, "001001"), [list[0]]);
  assert.deepEqual(filterCandidates(list, "  "), list);
  assert.deepEqual(filterCandidates(list, ""), list);
  assert.deepEqual(filterCandidates(list, "tidakada"), []);
});
