// src/features/lembar/domain/bl-model.ts — model baris BL dan lembar BL di dokumen RT (D-056, D-103). Tanpa DOM.
// Nilai tak sah menjadi null (angka) atau "" (teks). Kolom Keterangan, nama responden, dan alamat tidak disimpan.

import { parseAngka, parseRupiah, RIBUAN, splitJumlah } from "../../../lib/angka.ts";
import type { BlCell, BlData, BlRow, BulanBl, RtDoc } from "./types.ts";

export type { BlCell, BlData, BlLembar, BlRow, BulanBl } from "./types.ts";

export const BL_COLUMNS = Object.freeze([
  "tgl", "no", "kode", "nama", "jumlah", "satuan", "harga", "nilai", "cara", "pasar",
] as const);
export type BlColumn = (typeof BL_COLUMNS)[number];

const MAX_ROWS = 200;
const MAX_LEMBAR = 999;
const MAX_SATUAN = 20;
const MAX_NAMA = 120;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isBulan = (value: unknown): value is BulanBl => value === 1 || value === 2;
const isLembar = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_LEMBAR;

const textOf = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");

// ---------- pengurai teks ----------

/** Spasi, titik, dan koma adalah pemisah ribuan. */
export function parseInteger(text: unknown): BlCell {
  const clean = textOf(text).replace(/[\s.,]/g, "");
  if (clean === "") return null;
  const value = Number(clean);
  return /^\d+$/.test(clean) && Number.isSafeInteger(value) ? value : "?";
}

/** Titik ribuan dibaca seperti splitJumlah (D-111); selain itu satu titik atau koma adalah pemisah desimal. */
export function parseJumlah(text: unknown): BlCell {
  const clean = textOf(text).replace(/\s/g, "");
  if (clean === "") return null;
  if (!RIBUAN.test(clean) && !/^\d+([.,]\d+)?$/.test(clean)) return "?";
  const value = parseAngka(clean);
  return Number.isFinite(value) ? value : "?";
}

export function parseKode(text: unknown): string {
  const clean = textOf(text).replace(/\s/g, "");
  return /^\d*$/.test(clean) ? clean : "?";
}

/** Huruf besar, maks 20; teks tanpa satu huruf pun menjadi "". */
export function normalizeSatuan(text: unknown): string {
  if (typeof text !== "string") return "";
  const clean = text.trim().replace(/\s+/g, " ").toUpperCase();
  return /[A-Z]/.test(clean) ? clean.slice(0, MAX_SATUAN).trimEnd() : "";
}

/** Harga dan nilai: kosong null, tak terbaca "?". Dipakai toBlRows dan setBlCell. */
function parseRupiahCell(text: string): BlCell {
  return text.trim() === "" ? null : (parseRupiah(text) ?? "?");
}

// ---------- baris ----------

export const createBlRow = (): BlRow => ({
  tgl: null,
  no: null,
  kode: "",
  nama: "",
  jumlah: null,
  satuan: "",
  harga: null,
  nilai: null,
  cara: null,
  pasar: null,
});

const integerCell = (value: unknown): BlCell =>
  value === "?" || (Number.isSafeInteger(value) && (value as number) >= 0) ? (value as BlCell) : null;
const decimalCell = (value: unknown): BlCell =>
  value === "?" || (typeof value === "number" && Number.isFinite(value) && value >= 0) ? value : null;

export function normalizeBlRow(raw: unknown): BlRow {
  if (!isPlainObject(raw)) return createBlRow();
  const { kode, nama } = raw;
  return {
    tgl: integerCell(raw.tgl),
    no: integerCell(raw.no),
    kode: typeof kode === "string" && /^(\d{10}|\?)$/.test(kode) ? kode : "",
    nama: typeof nama === "string" ? nama.slice(0, MAX_NAMA) : "",
    jumlah: decimalCell(raw.jumlah),
    satuan: normalizeSatuan(raw.satuan),
    harga: integerCell(raw.harga),
    nilai: integerCell(raw.nilai),
    cara: integerCell(raw.cara),
    pasar: integerCell(raw.pasar),
  };
}

export const nilaiHitung = (row: BlRow): number | null =>
  typeof row.jumlah === "number" && typeof row.harga === "number" ? Math.round(row.jumlah * row.harga) : null;

export const splitKode = (kode: string): { kom: string; kual: string } | null =>
  /^\d{10}$/.test(kode) ? { kom: kode.slice(0, 7), kual: kode.slice(7) } : null;

/** `pasar` kosong berarti 1 (Pasar Tradisional); nilai tersimpan tidak diubah. */
export const pasarEfektif = (row: BlRow): number | "?" => row.pasar ?? 1;

// ---------- lembar ----------

export const blKey = (bulan: BulanBl, lembar: number) => `${bulan}-${lembar}`;

/** Membentuk ulang data tak tepercaya: kunci dihitung dari isi, urut bulan lalu lembar, entri tak sah dibuang. */
export function normalizeBlData(raw: unknown): BlData {
  if (!isPlainObject(raw)) return {};
  const entries = Object.values(raw).flatMap((item) => {
    if (!isPlainObject(item)) return [];
    const { bulan, lembar, diubah, rows } = item;
    if (!isBulan(bulan) || !isLembar(lembar) || !Array.isArray(rows)) return [];
    const stamp = typeof diubah === "string" && !Number.isNaN(Date.parse(diubah)) ? diubah : "";
    return [{ bulan, lembar, diubah: stamp, rows: rows.slice(0, MAX_ROWS).map(normalizeBlRow) }];
  });
  entries.sort((a, b) => a.bulan - b.bulan || a.lembar - b.lembar);
  return Object.fromEntries(entries.map((entry) => [blKey(entry.bulan, entry.lembar), entry]));
}

const dicekTanpaLembar = (dicek: string[], bulan: BulanBl, lembar: number) =>
  dicek.filter((key) => !key.startsWith(`BL${blKey(bulan, lembar)}/`));

/** Mengganti satu lembar; baris lebih dari 200 dipotong dan tanda "sudah dicek" lembar itu dihapus. */
export function setBlLembar(
  rt: RtDoc,
  bulan: BulanBl,
  lembar: number,
  rows: BlRow[],
  now: () => Date = () => new Date(),
): RtDoc {
  if (!isBulan(bulan)) throw new RangeError("Bulan BL harus 1 atau 2.");
  if (!isLembar(lembar)) throw new RangeError(`Nomor lembar BL harus 1 sampai ${MAX_LEMBAR}.`);
  const entry = { bulan, lembar, diubah: now().toISOString(), rows };
  return {
    ...rt,
    bl: normalizeBlData({ ...rt.bl, [blKey(bulan, lembar)]: entry }),
    dicek: dicekTanpaLembar(rt.dicek, bulan, lembar),
  };
}

export function removeBlLembar(rt: RtDoc, bulan: BulanBl, lembar: number): RtDoc {
  const bl = normalizeBlData(rt.bl);
  delete bl[blKey(bulan, lembar)];
  return { ...rt, bl, dicek: dicekTanpaLembar(rt.dicek, bulan, lembar) };
}

/** Mengurai isian teks untuk satu kolom; nilai bukan teks diteruskan apa adanya lalu divalidasi. */
function parseCellValue(col: BlColumn, value: unknown): unknown {
  if (typeof value !== "string" || col === "nama" || col === "satuan") return value;
  if (col === "kode") return parseKode(value);
  if (col === "harga" || col === "nilai") return parseRupiahCell(value);
  return col === "jumlah" ? parseJumlah(value) : parseInteger(value);
}

export function setBlCell(
  rt: RtDoc,
  bulan: BulanBl,
  lembar: number,
  row: number,
  col: BlColumn,
  value: unknown,
): RtDoc {
  const bl = normalizeBlData(rt.bl);
  const key = blKey(bulan, lembar);
  const entry = bl[key];
  if (!entry) throw new RangeError(`Lembar BL ${key} tidak ada.`);
  if (!Number.isInteger(row) || row < 0 || row >= entry.rows.length) {
    throw new RangeError(`Baris BL ${String(row)} tidak ada.`);
  }
  if (!BL_COLUMNS.includes(col)) throw new RangeError(`Kolom ${String(col)} bukan kolom BL.`);
  const rows = entry.rows.map((current, index) =>
    index === row ? normalizeBlRow({ ...current, [col]: parseCellValue(col, value) }) : current,
  );
  return { ...rt, bl: { ...bl, [key]: { ...entry, rows } } };
}

export function nextBlLembarNumber(bl: BlData, bulan: BulanBl): number {
  const nomor = Object.values(normalizeBlData(bl))
    .filter((entry) => entry.bulan === bulan)
    .map((entry) => entry.lembar);
  return Math.max(0, ...nomor) + 1;
}

/** Menghapus semua lembar bulan itu beserta tanda dicek-nya, lalu menulis lembar 1. */
export function replaceBlBulan(
  rt: RtDoc,
  bulan: BulanBl,
  rows: BlRow[],
  now: () => Date = () => new Date(),
): RtDoc {
  const kosong = Object.values(normalizeBlData(rt.bl))
    .filter((entry) => entry.bulan === bulan)
    .reduce((doc, entry) => removeBlLembar(doc, bulan, entry.lembar), rt);
  return setBlLembar(kosong, bulan, 1, rows, now);
}

// ---------- baris scan ----------

type ScanBlRow = {
  tgl?: string;
  no?: string;
  kode?: string | null;
  jenis?: string;
  kualitas?: string;
  jumlah?: string;
  harga?: string;
  nilai?: string;
  cara?: string;
  pasar?: string;
};

/** Baris yang seluruh isinya kosong dibuang, lalu dibatasi 200 baris. */
export function toBlRows(rows: readonly ScanBlRow[]): BlRow[] {
  return rows
    .filter((row) =>
      [row.tgl, row.no, row.kode, row.jenis, row.kualitas, row.jumlah, row.harga, row.nilai, row.cara, row.pasar]
        .some((value) => value?.trim()),
    )
    .slice(0, MAX_ROWS)
    .map((row) => {
      const teksJumlah = row.jumlah?.trim() ?? "";
      const { jumlah, satuan } = splitJumlah(teksJumlah);
      return normalizeBlRow({
        tgl: parseInteger(row.tgl),
        no: parseInteger(row.no),
        kode: parseKode(row.kode),
        nama: [row.jenis?.trim(), row.kualitas?.trim()].filter(Boolean).join(" "),
        jumlah: jumlah ?? (teksJumlah ? "?" : null),
        satuan,
        harga: parseRupiahCell(row.harga ?? ""),
        nilai: parseRupiahCell(row.nilai ?? ""),
        cara: parseInteger(row.cara),
        pasar: parseInteger(row.pasar),
      });
    });
}

export const listBlLembar = (rt: RtDoc): { bulan: BulanBl; lembar: number; jumlahBaris: number }[] =>
  Object.values(normalizeBlData(rt.bl)).map(({ bulan, lembar, rows }) => ({ bulan, lembar, jumlahBaris: rows.length }));
