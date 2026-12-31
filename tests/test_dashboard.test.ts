import test from "node:test";
import assert from "node:assert/strict";
import { dashboardStats } from "../src/features/dashboard/domain/stats.ts";
import { acaraPada, parseJadwal } from "../src/features/dashboard/domain/jadwal.ts";

// Zona di timur UTC: tengah malam lokal masih tanggal sebelumnya menurut UTC.
process.env.TZ = "Asia/Jakarta";

test("parseJadwal membuang tanggal tak sah, judul kosong, dan baris rusak", () => {
  const sah = { tanggal: "2027-02-28", judul: "Sah" };
  const hasil = parseJadwal([
    sah,
    { tanggal: "2027-02-30", judul: "Tanggal tak ada" },
    { tanggal: "2027-2-1", judul: "Format salah" },
    { tanggal: "2027-03-01", judul: "   " },
    { tanggal: "2027-03-01" },
    { judul: "Tanpa tanggal" },
    null,
    "teks",
  ]);
  assert.deepEqual(hasil, [sah]);
});

test("parseJadwal: masukan bukan array menjadi []", () => {
  for (const raw of [null, undefined, {}, "[]", 1]) assert.deepEqual(parseJadwal(raw), []);
});

test("acaraPada memakai tanggal lokal, bukan UTC", () => {
  const list = [
    { tanggal: "2027-01-14", judul: "Kemarin" },
    { tanggal: "2027-01-15", judul: "Hari ini" },
  ];
  for (const jam of [0, 23]) {
    assert.deepEqual(acaraPada(list, new Date(2027, 0, 15, jam, 30)), [list[1]]);
  }
});

type Temuan = { level: "error" | "warning"; dicek?: boolean };
const rt = (nomorRt: string, baris: number, temuan: Temuan[] = []) => ({
  nomorRt,
  art: Array.from({ length: baris }, () => ({})),
  temuan,
});
const stats = (rts: ReturnType<typeof rt>[]) => dashboardStats(rts, (r) => r.temuan);

test("tanpa ruta semua nol dari 10", () => {
  assert.deepEqual(stats([]), { didata: 0, total: 10, error: 0, warning: 0 });
});

test("ruta tanpa baris dan ruta nomor > 10 tidak dihitung didata", () => {
  assert.equal(stats([rt("01", 2), rt("02", 0), rt("10", 1), rt("11", 3)]).didata, 2);
});

test("nomor yang sama hanya dihitung sekali", () => {
  assert.equal(stats([rt("1", 1), rt("01", 1)]).didata, 1);
});

test("error dan peringatan dijumlah lintas ruta tanpa yang dicek", () => {
  const hasil = stats([
    rt("01", 1, [{ level: "error" }, { level: "warning" }]),
    rt("02", 1, [{ level: "warning", dicek: true }, { level: "warning", dicek: false }]),
    rt("11", 0, [{ level: "error", dicek: false }]),
  ]);
  assert.equal(hasil.error, 2);
  assert.equal(hasil.warning, 2);
});
