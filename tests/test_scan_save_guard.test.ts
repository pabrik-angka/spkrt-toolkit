import assert from "node:assert/strict";
import test from "node:test";
import { createRow } from "../src/features/scan/domain/rows.ts";
import { canSwitchToHr, detectBatchSource, evaluateSaveGuard, isBlGroupCode, isHrGroupCode, nonEmptyRows } from "../src/features/scan/domain/save-guard.ts";
import type { ScanRow, ScanSource } from "../src/features/scan/domain/types.ts";

const row = (over: Partial<ScanRow> = {}): ScanRow => ({ ...createRow({}), ...over });
const HR = row({ kode: "0111001001", jenis: "BERAS", jumlah: "1 kg", nilai: "8.000", cara: "1" });
const BL = row({ kode: "0742001008", tgl: "5", harga: "15.000", cara: "3" });

const guard = (rows: ScanRow[], source: ScanSource | null, over: { detectedSource?: ScanSource | null; targetBlocked?: boolean } = {}) =>
  evaluateSaveGuard({ rows, source, detectedSource: null, targetBlocked: false, nomorRt: 2, ...over });

test("detectBatchSource: sepakat, campur, tebakan BL, dan label sebagian", () => {
  const labeled = (detectedSource: ScanSource) => row({ jenis: "BERAS", detectedSource });
  assert.equal(detectBatchSource([labeled("bl"), labeled("bl")]), "bl");
  assert.equal(detectBatchSource([labeled("hr")]), "hr");
  assert.equal(detectBatchSource([labeled("hr"), labeled("bl")]), null);
  assert.equal(detectBatchSource([row({ tgl: "3" })]), "bl");
  assert.equal(detectBatchSource([row({ harga: "500" })]), "bl");
  assert.equal(detectBatchSource([row({ kodeTerbaca: "0742001008" })]), "bl");
  assert.equal(detectBatchSource([row({ jenis: "BERAS" })]), null);
  assert.equal(detectBatchSource([labeled("bl"), row({ tgl: "3" })]), null);
  assert.equal(detectBatchSource([]), null);
});

test("detectBatchSource mengabaikan baris tanpa teks dan tanpa kode", () => {
  const bl = row({ jenis: "GULA", detectedSource: "bl" });
  assert.equal(detectBatchSource([bl, bl, row()]), "bl");
  assert.equal(detectBatchSource([row(), bl]), "bl");
  assert.equal(detectBatchSource([row({ jenis: "  " }), bl]), "bl");
  assert.equal(detectBatchSource([row()]), null);
  // baris berkode tetap dihitung walau teksnya kosong
  assert.equal(detectBatchSource([bl, row({ kode: "0742001008" })]), null);
});

test("guard: tanpa baris tidak bisa disimpan", () => {
  const result = guard([], "bl");
  assert.equal(result.canSave, false);
  assert.deepEqual(result.blockers, ["Tidak ada baris untuk disimpan."]);
});

test("kelompok kode HR dan BL", () => {
  for (const kode of ["0111001001", "0151001001", "1011001001"]) {
    assert.equal(isHrGroupCode(kode), true);
    assert.equal(isBlGroupCode(kode), false);
  }
  for (const kode of ["0211001001", "0742001008", "0911001001", "1111001001", "1211001001"]) {
    assert.equal(isBlGroupCode(kode), true);
    assert.equal(isHrGroupCode(kode), false);
  }
  assert.equal(isBlGroupCode("1311001001"), false);
});

test("guard: baris lengkap boleh disimpan tanpa peringatan", () => {
  assert.deepEqual(guard([HR], "hr"), { blockers: [], warnings: [], canSave: true });
  assert.deepEqual(guard([BL], "bl"), { blockers: [], warnings: [], canSave: true });
});

test("guard: penahan keras", () => {
  assert.deepEqual(guard([HR], null).blockers, ["Pilih sumber dokumen (HR atau BL) terlebih dahulu."]);
  assert.deepEqual(guard([HR, row({ jenis: "TEH" })], "hr").blockers, ["1 baris belum punya kode 10 digit. Periksa tabel sebelum menyimpan."]);
  for (const kode of ["0111001001", "1011001001"]) {
    assert.deepEqual(guard([row({ ...BL, kode })], "bl").blockers, [
      "1 baris berkode kelompok 01/10 yang tidak masuk Dokumen BL. Periksa pilihan HR/BL atau koreksi kode.",
    ]);
  }
  assert.deepEqual(guard([row({ ...HR, kode: "0742001008" })], "hr").blockers, [
    "1 baris berkode di luar kelompok Dokumen HR (011–015, 101). Periksa pilihan HR/BL atau koreksi kode.",
  ]);
  const blocked = guard([HR], "hr", { targetBlocked: true });
  assert.equal(blocked.canSave, false);
  assert.deepEqual(blocked.blockers, ["RUTA 02 sedang bentrok versi atau terkunci. Selesaikan di Lembar Bantu."]);
});

test("guard: sumber berbeda dari deteksi hanya peringatan", () => {
  const result = guard([HR], "hr", { detectedSource: "bl" });
  assert.equal(result.canSave, true);
  assert.deepEqual(result.warnings, ["Hasil scan terbaca seperti Dokumen BL. Pastikan pilihan Dokumen HR sudah benar."]);
});

test("guard: kode BL di luar kelompok selain 01/10", () => {
  assert.deepEqual(guard([row({ ...BL, kode: "1311001001" })], "bl").blockers, [
    "1 baris berkode di luar kelompok Dokumen BL (02–09, 11, 12). Periksa pilihan HR/BL atau koreksi kode.",
  ]);
  assert.equal(guard([row({ ...BL, kode: "1311001001" }), row({ ...BL, kode: "0111001001" })], "bl").blockers.length, 2);
});

test("canSwitchToHr: hanya sumber BL dan semua baris berisi berkode HR", () => {
  assert.equal(canSwitchToHr([HR, row()], "bl"), true);
  assert.equal(canSwitchToHr([HR, row({ no: "2" })], "bl"), true);
  assert.equal(canSwitchToHr([HR, BL], "bl"), false);
  assert.equal(canSwitchToHr([HR, row({ jenis: "TEH" })], "bl"), false);
  assert.equal(canSwitchToHr([HR], "hr"), false);
  assert.equal(canSwitchToHr([HR], null), false);
  assert.equal(canSwitchToHr([row()], "bl"), false);
});

test("guard: sel wajib HR atau BL tak lengkap hanya peringatan", () => {
  const hr = [{ cara: "3" }, { jumlah: "secukupnya" }, { jumlah: "2" }, { jenis: " " }, { nilai: "" }];
  const bl = [{ tgl: "" }, { tgl: "32" }, { tgl: "1.5" }, { harga: "" }, { cara: "7" }];
  for (const over of hr) {
    const result = guard([row({ ...HR, ...over })], "hr");
    assert.equal(result.canSave, true);
    assert.equal(result.warnings.length, 1, JSON.stringify(over));
  }
  for (const over of bl) {
    const result = guard([row({ ...BL, ...over })], "bl");
    assert.equal(result.canSave, true);
    assert.equal(result.warnings.length, 1, JSON.stringify(over));
  }
});

test("baris kosong dibuang dari guard (D-114, D-115)", () => {
  const blank = row({ detectedSource: "hr" });
  const noOnly = row({ no: "7" });
  assert.deepEqual(nonEmptyRows([HR, blank, noOnly]), [HR]);
  assert.deepEqual(guard([HR, blank], "hr"), { blockers: [], warnings: [], canSave: true });
  assert.deepEqual(guard([blank], "hr").blockers, ["Tidak ada baris untuk disimpan."]);
  const result = guard([HR, noOnly], "hr");
  assert.equal(result.canSave, true);
  assert.deepEqual(result.warnings, ["1 baris hanya berisi nomor urut dan tidak ikut disimpan."]);
});
