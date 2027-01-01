// src/features/scan/domain/save-guard.ts — guard simpan hasil scan ke Dokumen HR/BL (D-089, spec scan simpan 5.3). Fungsi murni.
import { parseRupiah, splitJumlah } from "../../../lib/angka.ts";
import { KELOMPOK_LK } from "../../../lib/kelompok.ts";
import { SCAN_TEXT_FIELDS } from "./rows.ts";
import type { ScanRow, ScanSource, TextField } from "./types.ts";

const BL_GROUPS = ["02", "03", "04", "05", "06", "07", "08", "09", "11", "12"];
const NAMA_SUMBER: Record<ScanSource, string> = { hr: "HR", bl: "BL" };

/** Baris kosong: tanpa kode dan semua kolom teks selain `no` kosong (D-114, D-115). */
export const nonEmptyRows = <T extends Pick<ScanRow, TextField | "kode">>(rows: readonly T[]): T[] =>
  rows.filter((r) => r.kode || SCAN_TEXT_FIELDS.some((f) => f !== "no" && r[f as TextField].trim()));

export function detectBatchSource(
  allRows: readonly Pick<ScanRow, TextField | "kode" | "detectedSource">[],
): ScanSource | null {
  const rows = nonEmptyRows(allRows);
  const first = rows[0]?.detectedSource ?? null;
  if (rows.every((r) => r.detectedSource === first)) {
    if (first) return first;
    return rows.some((r) => r.tgl.trim() || r.harga.trim() || r.kodeTerbaca.trim()) ? "bl" : null;
  }
  return null;
}

export const isHrGroupCode = (kode: string) => KELOMPOK_LK.some(([prefix]) => kode.startsWith(prefix));
export const isBlGroupCode = (kode: string) => BL_GROUPS.includes(kode.slice(0, 2));

/** Tombol "Ganti ke Dokumen HR": hanya bila sumber BL dan semua baris berisi berkode kelompok HR (D-116). */
export function canSwitchToHr(rows: readonly ScanRow[], source: ScanSource | null): boolean {
  const isi = nonEmptyRows(rows);
  return source === "bl" && isi.length > 0 && isi.every((r) => !!r.kode && isHrGroupCode(r.kode));
}

function incompleteHr(row: ScanRow) {
  const { jumlah, satuan } = splitJumlah(row.jumlah);
  return !row.jenis.trim() || jumlah === null || !satuan || parseRupiah(row.nilai) === null || !/^[12]$/.test(row.cara.trim());
}

function incompleteBl(row: ScanRow) {
  const tgl = row.tgl.trim();
  return !/^\d{1,2}$/.test(tgl) || Number(tgl) < 1 || Number(tgl) > 31 ||
    parseRupiah(row.harga) === null || !/^[1-6]$/.test(row.cara.trim());
}

export function evaluateSaveGuard({ rows: allRows, source, detectedSource, targetBlocked, nomorRt }: {
  rows: readonly ScanRow[];
  source: ScanSource | null;
  detectedSource: ScanSource | null;
  targetBlocked: boolean;
  nomorRt: number;
}): { blockers: string[]; warnings: string[]; canSave: boolean } {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const rows = nonEmptyRows(allRows);
  const hanyaNomor = allRows.filter((r) => r.no.trim() && !rows.includes(r)).length;
  if (hanyaNomor) warnings.push(`${hanyaNomor} baris hanya berisi nomor urut dan tidak ikut disimpan.`);

  if (!rows.length) blockers.push("Tidak ada baris untuk disimpan.");
  if (!source) blockers.push("Pilih sumber dokumen (HR atau BL) terlebih dahulu.");
  const tanpaKode = rows.filter((r) => !r.kode).length;
  if (tanpaKode) blockers.push(`${tanpaKode} baris belum punya kode 10 digit. Periksa tabel sebelum menyimpan.`);

  if (source) {
    const inGroup = source === "hr" ? isHrGroupCode : isBlGroupCode;
    const salah = rows.filter((r) => r.kode && !inGroup(r.kode));
    const tahan = (jumlah: number, alasan: string) => {
      if (jumlah) blockers.push(`${jumlah} baris berkode ${alasan}. Periksa pilihan HR/BL atau koreksi kode.`);
    };
    if (source === "hr") {
      tahan(salah.length, "di luar kelompok Dokumen HR (011–015, 101)");
    } else {
      const milikHr = salah.filter((r) => /^(01|10)/.test(r.kode ?? "")).length;
      tahan(milikHr, "kelompok 01/10 yang tidak masuk Dokumen BL");
      tahan(salah.length - milikHr, "di luar kelompok Dokumen BL (02–09, 11, 12)");
    }

    if (detectedSource && detectedSource !== source) {
      warnings.push(
        `Hasil scan terbaca seperti Dokumen ${NAMA_SUMBER[detectedSource]}. Pastikan pilihan Dokumen ${NAMA_SUMBER[source]} sudah benar.`,
      );
    }
    const kurang = rows.filter(source === "hr" ? incompleteHr : incompleteBl).length;
    if (kurang) {
      const kolom = source === "hr"
        ? "jenis, jumlah dan satuan, nilai, atau cara (1–2)"
        : "tanggal, harga, atau cara (1–6)";
      warnings.push(`${kurang} baris belum lengkap atau tidak terbaca: periksa ${kolom}.`);
    }
  }

  if (targetBlocked) {
    const nomor = String(nomorRt).padStart(2, "0");
    blockers.push(`RUTA ${nomor} sedang bentrok versi atau terkunci. Selesaikan di Lembar Bantu.`);
  }

  return { blockers, warnings, canSave: blockers.length === 0 };
}
