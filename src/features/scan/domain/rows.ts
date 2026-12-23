// src/features/scan/domain/rows.ts — model baris tabel hasil scan (D-032). Fungsi murni.
import { FIELDS } from "../../../services/gemini/gemini.ts";
import type { Candidate, CodeChoice, ScanRow, TextField } from "./types.ts";

const REQUIRED = ["jenis", "kualitas", "jumlah", "nilai", "cara"];
const NO_CODE: Readonly<CodeChoice> = Object.freeze({ kode: null, lk: null, s: null });

const textFields = (make: (field: string) => string) =>
  Object.fromEntries(FIELDS.map((f) => [f, make(f)])) as Record<TextField, string>;

export const createRow = (read: Record<string, unknown> | null | undefined): ScanRow => ({
  ...textFields((f) => String(read?.[f] ?? "")),
  ...NO_CODE,
  candidates: [],
});

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const KODE_PATTERN = /^\d{10}$/;

/** Berkode: kode string 10 digit dengan lk dan s objek biasa (D-037). Dipakai untuk baris dan calon. */
const isCoded = (value: unknown): value is Record<string, unknown> & CodeChoice =>
  isPlainObject(value) && typeof value.kode === "string" && KODE_PATTERN.test(value.kode) && isPlainObject(value.lk) && isPlainObject(value.s);
const isCandidate = (value: unknown): value is Candidate =>
  isCoded(value) && typeof value.nama === "string" && typeof value.namaKual === "string";

/**
 * Membentuk ulang data tak tepercaya (draf dari penyimpanan perangkat) menjadi baris utuh (D-035).
 * Kolom teks non-string menjadi ""; kode hanya dipertahankan bila berkode; calon yang tidak utuh dibuang.
 */
export function normalizeRow(raw: unknown): ScanRow {
  const source: Record<string, unknown> = isPlainObject(raw) ? raw : {};
  const fields = textFields((f) => {
    const value = source[f];
    return typeof value === "string" ? value : "";
  });
  return {
    ...fields,
    ...(isCoded(source) ? { kode: source.kode, lk: source.lk, s: source.s } : NO_CODE),
    candidates: Array.isArray(source.candidates) ? source.candidates.filter(isCandidate) : [],
  };
}

export const chooseCode = <T extends object>(row: T, choice: CodeChoice) =>
  ({ ...row, kode: choice.kode, lk: choice.lk, s: choice.s });

/** Mengubah jenis atau kualitas membatalkan kode dan calon lama. */
export function editField<T extends object>(row: T, field: string, value: string) {
  if (!FIELDS.includes(field)) throw new Error(`field tidak dikenal: ${field}`);
  if ((row as Record<string, unknown>)[field] === value) return row;
  const next = { ...row, [field]: value };
  return field === "jenis" || field === "kualitas" ? { ...next, ...NO_CODE, candidates: [] } : next;
}

export const needsAttention = (row: { kode?: string | null }) =>
  !row.kode || REQUIRED.some((f) => String((row as Record<string, unknown>)[f]).trim() === "");
