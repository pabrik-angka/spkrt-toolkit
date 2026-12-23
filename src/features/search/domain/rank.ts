// Pengurutan dan perakitan hasil cari kandidat (D-051). Modul murni: tanpa DOM, tanpa DB.
// Masukan dari dbClient.searchCandidates; keluaran dipakai controller untuk ditampilkan.
import { tokenizeKeyword } from "../../../services/db/db-queries.ts";
import { buildKode } from "../../../lib/kode.ts";
import { formatCommodityCard, formatKodeKual } from "../../../lib/format.ts";
import type { KomoditasRow, KualitasItem, KualitasRow } from "../../../services/db/db.ts";
import type { KomoditasResult, KualitasResult, ResultOptions, SearchFound } from "./types.ts";

const DEFAULT_RESULT_LIMIT = 500;
const DEFAULT_FETCH_LIMIT = 1000;

/** Pecahan huruf kecil teks pada karakter selain a-z dan 0-9. */
const wordsOf = (text: unknown) =>
  String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Token dihitung "kata utuh" bila seluruh pecahannya ada di himpunan kata (jadi "(lokal)" cocok dengan "lokal"). */
const wholeWordHits = (tokens: string[], wordSet: Set<string>) =>
  tokens.filter((token) => {
    const pieces = wordsOf(token);
    return pieces.length > 0 && pieces.every((piece) => wordSet.has(piece));
  }).length;

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Urutkan baris kualitas dari yang paling mendekati kata kunci. Kriteria (D-051 butir 4):
 * (1) token yang menjadi substring nama kualitas, menurun; (2) token yang sama dengan satu kata
 * utuh di nama kualitas atau nama komoditas, menurun; (3) jumlah kata nama kualitas, menaik;
 * (4) kode_kom + kode kualitas 3 digit sebagai teks, menaik; (5) kualitas_id, menaik.
 * Mengembalikan larik baru; masukan tidak diubah.
 */
export function rankKualitas<T extends Partial<KualitasRow>>(rows: T[], keyword: unknown): T[] {
  const tokens = tokenizeKeyword(keyword);
  return rows
    .map((row) => {
      const namaKual = String(row.nama_kual ?? "").toLowerCase();
      const kualWords = wordsOf(row.nama_kual);
      const wordSet = new Set([...kualWords, ...wordsOf(row.nama)]);
      return {
        row,
        inKual: tokens.filter((token) => namaKual.includes(token)).length,
        whole: wholeWordHits(tokens, wordSet),
        length: kualWords.length,
        kode: `${row.kode_kom ?? ""}${formatKodeKual(row.kode_kual)}`,
      };
    })
    .sort(
      (a, b) =>
        b.inKual - a.inKual ||
        b.whole - a.whole ||
        a.length - b.length ||
        compareText(a.kode, b.kode) ||
        (a.row.kualitas_id ?? 0) - (b.row.kualitas_id ?? 0),
    )
    .map((entry) => entry.row);
}

/**
 * Urutkan baris komoditas dari yang paling mendekati kata kunci. Kriteria (D-051 butir 4):
 * (1) token yang sama dengan satu kata utuh di nama, menurun; (2) jumlah kata nama, menaik;
 * (3) kode_kom, menaik; id menaik sebagai pemutus seri terakhir (kode komoditas bisa ganda).
 * Mengembalikan larik baru; masukan tidak diubah.
 */
export function rankKomoditas<T extends Partial<KomoditasRow>>(rows: T[], keyword: unknown): T[] {
  const tokens = tokenizeKeyword(keyword);
  return rows
    .map((row) => {
      const words = wordsOf(row.nama);
      return {
        row,
        whole: wholeWordHits(tokens, new Set(words)),
        length: words.length,
        kode: String(row.kode_kom ?? ""),
      };
    })
    .sort(
      (a, b) =>
        b.whole - a.whole ||
        a.length - b.length ||
        compareText(a.kode, b.kode) ||
        (a.row.id ?? 0) - (b.row.id ?? 0),
    )
    .map((entry) => entry.row);
}

function kualitasItem(row: KualitasRow): KualitasResult {
  const kodeLengkap = buildKode(row.kode_kom, row.kode_kual);
  return {
    ...formatCommodityCard({ ...row, id: row.komoditas_id }),
    type: "kualitas",
    kualitas_id: row.kualitas_id,
    kode_kual: row.kode_kual,
    nama_kual: row.nama_kual,
    kodeLengkap,
    kodeTampil: kodeLengkap ?? `${row.kode_kom} ${formatKodeKual(row.kode_kual) || "-"}`,
  };
}

function komoditasItem(row: KomoditasRow, matchedKualitas: KualitasItem[]): KomoditasResult {
  return { ...formatCommodityCard(row), type: "komoditas", matchedKualitas };
}

/**
 * Rakit daftar hasil: SEMUA baris kualitas di atas SEMUA baris komoditas, masing-masing menurut
 * peringkatnya, dipotong ke `resultLimit`. `truncated` benar bila ada item terpotong atau salah
 * satu kelompok hasil ambil sudah mencapai `fetchLimit` (kemungkinan masih ada yang tidak terambil).
 * `matchedKualitas` tiap komoditas dikumpulkan dari SELURUH kualitas hasil ambil (sebelum dipotong).
 */
export function buildResultItems(found: SearchFound | null | undefined, keyword: unknown, options: ResultOptions = {}) {
  const resultLimit = options.resultLimit ?? DEFAULT_RESULT_LIMIT;
  const fetchLimit = options.fetchLimit ?? DEFAULT_FETCH_LIMIT;

  const kualitas = rankKualitas(found?.kualitas ?? [], keyword);
  const komoditas = rankKomoditas(found?.komoditas ?? [], keyword);

  const matchedByKomoditas = new Map<number, KualitasItem[]>();
  for (const row of kualitas) {
    const list = matchedByKomoditas.get(row.komoditas_id) ?? [];
    list.push({ id: row.kualitas_id, kode_kual: row.kode_kual, nama_kual: row.nama_kual });
    matchedByKomoditas.set(row.komoditas_id, list);
  }

  const entries = [
    ...kualitas.map((row) => () => kualitasItem(row)),
    ...komoditas.map((row) => () => komoditasItem(row, matchedByKomoditas.get(row.id) ?? [])),
  ];
  return {
    items: entries.slice(0, resultLimit).map((make) => make()),
    truncated:
      entries.length > resultLimit || kualitas.length >= fetchLimit || komoditas.length >= fetchLimit,
  };
}
