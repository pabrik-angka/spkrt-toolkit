// src/features/scan/domain/rows.ts — model baris tabel hasil scan (D-032). Fungsi murni.
import { FIELDS } from "../../../services/gemini/gemini.ts";
import type { Candidate, CodeChoice, ScanRow, ScanSource, TextField } from "./types.ts";

export const SCAN_TEXT_FIELDS: readonly string[] = Object.freeze([...FIELDS, "tgl", "harga", "kodeTerbaca"]);

const REQUIRED = ["jenis", "kualitas", "jumlah", "nilai", "cara"];
const NO_CODE: Readonly<CodeChoice> = Object.freeze({ kode: null, lk: null, s: null });
const NO_MASTER = Object.freeze({ masterNama: "", masterKual: "" });

const textFields = (make: (field: string) => string) =>
  Object.fromEntries(SCAN_TEXT_FIELDS.map((f) => [f, make(f)])) as Record<TextField, string>;
const toSource = (value: unknown): ScanSource | null => (value === "hr" || value === "bl" ? value : null);

/** Kolom `kode` dari Gemini hanya menjadi `kodeTerbaca`, tidak pernah kode terpilih. */
export const createRow = (read: Record<string, unknown> | null | undefined): ScanRow => ({
  ...textFields((f) => String(read?.[f === "kodeTerbaca" ? "kode" : f] ?? "")),
  ...NO_CODE,
  ...NO_MASTER,
  detectedSource: toSource(read?.sumber),
  candidates: [],
});

export const MAX_ROWS = 200;

/** Baris manual: label sumber mengikuti label bersama baris non-kosong (D-115). */
export const createAddedRow = (nonEmpty: readonly Pick<ScanRow, "detectedSource">[]): ScanRow => {
  const first = nonEmpty[0]?.detectedSource ?? null;
  return { ...createRow({}), detectedSource: nonEmpty.every((r) => r.detectedSource === first) ? first : null };
};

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
  const coded = isCoded(source);
  const master = (value: unknown) => (coded && typeof value === "string" ? value : "");
  return {
    ...fields,
    ...(isCoded(source) ? { kode: source.kode, lk: source.lk, s: source.s } : NO_CODE),
    masterNama: master(source.masterNama),
    masterKual: master(source.masterKual),
    detectedSource: toSource(source.detectedSource),
    candidates: Array.isArray(source.candidates) ? source.candidates.filter(isCandidate) : [],
  };
}

export const chooseCode = <T extends object>(row: T, choice: CodeChoice) => ({
  ...row,
  kode: choice.kode,
  lk: choice.lk,
  s: choice.s,
  masterNama: choice.nama ?? "",
  masterKual: choice.namaKual ?? "",
});

/** Mengubah jenis atau kualitas membatalkan kode dan calon lama. */
export function editField<T extends object>(row: T, field: string, value: string) {
  if (!SCAN_TEXT_FIELDS.includes(field)) throw new Error(`field tidak dikenal: ${field}`);
  if ((row as Record<string, unknown>)[field] === value) return row;
  const next = { ...row, [field]: value };
  return field === "jenis" || field === "kualitas" ? { ...next, ...NO_CODE, ...NO_MASTER, candidates: [] } : next;
}

/** Formulir BL tidak punya kolom kualitas. */
export const needsAttention = (row: { kode?: string | null; detectedSource?: ScanSource | null }) =>
  !row.kode ||
  REQUIRED.some((f) =>
    !(f === "kualitas" && row.detectedSource === "bl") &&
    String((row as Record<string, unknown>)[f]).trim() === "");
