// src/features/lembar/domain/art-model.ts — model sel dan baris ART Blok IV.1 dokumen S (D-054). Fungsi murni, tanpa DOM.
// Sel bernilai bilangan bulat >= 0, null (kosong), atau "?" (ada isi tetapi tidak terbaca atau tidak sah).

import type { ArtCell, ArtColumn, ArtRow } from "./types.ts";

export const ART_COLUMNS = Object.freeze(Array.from({ length: 13 }, (_, i): ArtColumn => `k${i + 3}`));
export const UNREADABLE = "?";

/** Nama kolom (3)-(15), dipakai tooltip input tabel ART. */
export const ART_COLUMN_LABELS: Readonly<Record<ArtColumn, string>> = Object.freeze({
  k3: "Hubungan dengan Kepala Rumah Tangga",
  k4: "Jenis Kelamin",
  k5: "Umur (Tahun)",
  k6: "Status Perkawinan",
  k7: "Partisipasi Sekolah",
  k8: "Jenjang Pendidikan Tertinggi yang Sedang/Pernah Diikuti",
  k9: "Ijazah/STTB Tertinggi yang Dimiliki",
  k10: "Sarana Angkutan yang Biasa Digunakan untuk Sekolah",
  k11: "Cara Pemesanan Sarana Angkutan untuk Sekolah",
  k12: "Apakah Bekerja dalam Periode Survei",
  k13: "Status Pekerjaan Utama",
  k14: "Sarana Angkutan yang Biasa Digunakan untuk Bekerja",
  k15: "Cara Pemesanan Sarana Angkutan untuk Bekerja",
});

const isCellNumber = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Mengubah teks satu sel menjadi nilai sel.
 * Kosong menjadi null; "7" menjadi 7; angka dua kotak "2 5" menjadi 25; selain itu "?".
 */
export function parseCell(text: unknown): ArtCell {
  const t = String(text ?? "").trim();
  if (t === "") return null;
  let digits = null;
  if (/^\d+$/.test(t)) digits = t;
  else if (/^\d(?:\s+\d){1,2}$/.test(t)) digits = t.replace(/\s+/g, "");
  if (digits === null) return UNREADABLE;
  const value = Number(digits);
  return isCellNumber(value) ? value : UNREADABLE;
}

/** Membentuk ulang data tak tepercaya menjadi baris ART utuh: 13 kunci, nilai tak sah menjadi null. */
export function normalizeArtRow(raw: unknown): ArtRow {
  const source = isPlainObject(raw) ? raw : {};
  return Object.fromEntries(
    ART_COLUMNS.map((col) => {
      const value = source[col];
      return [col, isCellNumber(value) || value === UNREADABLE ? value : null];
    }),
  ) as ArtRow;
}

export const createArtRow = (): ArtRow => Object.fromEntries(ART_COLUMNS.map((col) => [col, null])) as ArtRow;
