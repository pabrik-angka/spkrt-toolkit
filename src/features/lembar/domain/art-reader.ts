// src/features/lembar/domain/art-reader.ts — pembaca Gemini untuk kolom (3)-(15) Blok IV.1 dokumen S (D-054). Tanpa DOM.
// Memakai jalur readTable yang sama dengan scan komoditas (model cadangan, batas waktu, galat ScanError)
// dengan spesifikasi ART. Jawaban Gemini berupa teks per sel; parseCell mengubahnya menjadi bilangan, null, atau "?".
import { ScanError, readTable, type ReadTableOptions } from "../../../services/gemini/gemini.ts";
import { ART_COLUMNS, normalizeArtRow, parseCell } from "./art-model.ts";
import type { ArtRow } from "./types.ts";

const PROMPT =
  "Gambar ini potongan tabel keterangan anggota rumah tangga, kolom 3 sampai 15, tanpa nama. " +
  "Salin setiap baris yang terisi dari atas ke bawah, hanya berupa angka, apa adanya, " +
  "tanpa memperbaiki atau menebak. Kolom: k3 sampai k15, sesuai nomor kolom pada formulir. " +
  "Umur ditulis pada dua kotak dan digabung menjadi satu angka (kotak 2 dan 5 menjadi 25). " +
  "Sel kosong diisi string kosong. Sel yang berisi tetapi tidak terbaca diisi tanda tanya (?). " +
  "Jangan menebak.";

const SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: Object.fromEntries(ART_COLUMNS.map((col) => [col, { type: "string" }])),
        required: [...ART_COLUMNS],
      },
    },
  },
  required: ["rows"],
};

export const ART_SPEC = Object.freeze({ fields: ART_COLUMNS, prompt: PROMPT, schema: SCHEMA });

/**
 * Mengubah baris mentah Gemini (teks per sel) menjadi baris ART ter-normalisasi (13 kunci).
 * Baris yang seluruh selnya null dibuang; baris berisi "?" dipertahankan (ada isi tetapi tidak terbaca).
 */
export function toArtRows(rawRows: unknown): ArtRow[] {
  if (!Array.isArray(rawRows)) return [];
  return rawRows
    .map((raw: Record<string, unknown> | null | undefined) =>
      normalizeArtRow(Object.fromEntries(ART_COLUMNS.map((col) => [col, parseCell(raw?.[col])]))),
    )
    .filter((row) => ART_COLUMNS.some((col) => row[col] !== null));
}

/** Membaca foto tabel ART. Galat yang dilempar selalu ScanError (key, offline, busy, bad-response, http). */
export async function readArt({ imageBase64, apiKey, fetchImpl, models, timeoutMs }: Omit<ReadTableOptions, "spec">) {
  const raw = await readTable({ imageBase64, apiKey, fetchImpl, models, timeoutMs, spec: ART_SPEC });
  const rows = toArtRows(raw);
  if (rows.length === 0) {
    throw new ScanError("bad-response", "Tidak ada baris tabel yang terbaca.");
  }
  return rows;
}
