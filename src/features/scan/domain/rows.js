// pages/scan/rows.js — model baris tabel hasil scan (D-032). Fungsi murni.
import { FIELDS } from "../../../services/gemini/gemini.js";

const REQUIRED = ["jenis", "kualitas", "jumlah", "nilai", "cara"];
const NO_CODE = Object.freeze({ kode: null, lk: null, s: null });

export const createRow = (read) => ({
  ...Object.fromEntries(FIELDS.map((f) => [f, String(read?.[f] ?? "")])),
  ...NO_CODE,
  candidates: [],
});

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const KODE_PATTERN = /^\d{10}$/;

/** Berkode: kode string 10 digit dengan lk dan s objek biasa (D-037). Dipakai untuk baris dan calon. */
const isCoded = (value) =>
  isPlainObject(value) && typeof value.kode === "string" && KODE_PATTERN.test(value.kode) && isPlainObject(value.lk) && isPlainObject(value.s);
const isCandidate = (value) => isCoded(value) && typeof value.nama === "string" && typeof value.namaKual === "string";

/**
 * Membentuk ulang data tak tepercaya (draf dari penyimpanan perangkat) menjadi baris utuh (D-035).
 * Kolom teks non-string menjadi ""; kode hanya dipertahankan bila berkode; calon yang tidak utuh dibuang.
 */
export function normalizeRow(raw) {
  const source = isPlainObject(raw) ? raw : {};
  const fields = Object.fromEntries(FIELDS.map((f) => [f, typeof source[f] === "string" ? source[f] : ""]));
  return {
    ...fields,
    ...(isCoded(source) ? { kode: source.kode, lk: source.lk, s: source.s } : NO_CODE),
    candidates: Array.isArray(source.candidates) ? source.candidates.filter(isCandidate) : [],
  };
}

export const chooseCode = (row, choice) => ({ ...row, kode: choice.kode, lk: choice.lk, s: choice.s });

/** Mengubah jenis atau kualitas membatalkan kode dan calon lama. */
export function editField(row, field, value) {
  if (!FIELDS.includes(field)) throw new Error(`field tidak dikenal: ${field}`);
  if (row[field] === value) return row;
  const next = { ...row, [field]: value };
  return field === "jenis" || field === "kualitas" ? { ...next, ...NO_CODE, candidates: [] } : next;
}

export const needsAttention = (row) => !row.kode || REQUIRED.some((f) => String(row[f]).trim() === "");
