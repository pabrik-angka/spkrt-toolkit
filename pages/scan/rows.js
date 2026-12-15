// pages/scan/rows.js — model baris tabel hasil scan (D-032). Fungsi murni.
import { FIELDS } from "./gemini.js";

const REQUIRED = ["jenis", "kualitas", "jumlah", "nilai", "cara"];
const NO_CODE = Object.freeze({ kode: null, lk: null, s: null });

export const createRow = (read) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, String(read?.[f] ?? "")])),
  ...NO_CODE,
  candidates: [],
});

export const chooseCode = (row, choice) => ({ ...row, kode: choice.kode, lk: choice.lk, s: choice.s });

/** Mengubah jenis atau kualitas membatalkan kode dan calon lama. */
export function editField(row, field, value) {
  if (!FIELDS.includes(field)) throw new Error(`field tidak dikenal: ${field}`);
  if (row[field] === value) return row;
  const next = { ...row, [field]: value };
  return field === "jenis" || field === "kualitas" ? { ...next, ...NO_CODE, candidates: [] } : next;
}

export const needsAttention = (row) => !row.kode || REQUIRED.some((f) => String(row[f]).trim() === "");
