// Pencocokan baris hasil baca ke kode 10 digit (D-032). Tanpa DOM; db = createDbClient().
import { formatCommodityCard } from "../../../lib/format.ts";
import { buildKode } from "../../../lib/kode.ts";
import type { Candidate, MatchDb, MatchRow } from "./types.ts";

export const normalize = (value: unknown) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function bigrams(text: string) {
  const map = new Map<string, number>();
  for (let i = 0; i < text.length - 1; i += 1) {
    const g = text.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

/** Kemiripan Dice 0..1 atas bigram teks ternormalisasi. */
export function similarity(a: unknown, b: unknown) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const bx = bigrams(x);
  let hit = 0;
  for (const [g, n] of bigrams(y)) hit += Math.min(n, bx.get(g) ?? 0);
  return (2 * hit) / (x.length - 1 + (y.length - 1));
}

const words = (value: unknown) => String(value ?? "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
const GENERIC = ["SEGAR", "BAIK", "PUTIH"]; // kualitas yang terlalu umum untuk menjadi satu-satunya petunjuk
const MIN_NAME = 0.35;

/** Kemiripan nama; semua kata `jenis` ada di nama komoditas dinaikkan ke >= 0,7. */
export function nameScore(nama: unknown, jenis: unknown) {
  const dice = similarity(nama, jenis);
  const have = words(nama);
  const want = words(jenis);
  return want.length && dice < 1 && want.every((w) => have.includes(w)) ? 0.7 + 0.3 * dice : dice;
}

export async function findCandidates(db: MatchDb, { jenis, kualitas }: { jenis?: string; kualitas?: string }) {
  const name = String(jenis ?? "").trim();
  const brand = String(kualitas ?? "").trim();
  const parts = (text: string) => text.split(/\s+/).filter((w) => w.length >= 3);
  const terms = [...new Set([name, ...parts(name), brand, ...parts(brand)].filter(Boolean))];

  const byId = new Map<number, MatchRow>();
  for (const term of terms) {
    for (const row of await db.search(term, 1000)) {
      const known = byId.get(row.id);
      if (!known) byId.set(row.id, { ...row });
      else known.matchedKualitas = [...(known.matchedKualitas ?? []), ...(row.matchedKualitas ?? [])];
    }
  }

  const wanted = normalize(brand);
  const hasBrand = (row: MatchRow) =>
    wanted !== "" && (row.matchedKualitas ?? []).some((q) => normalize(q.nama_kual) === wanted);
  const rank = (row: MatchRow) => nameScore(row.nama, name) + (hasBrand(row) ? 0.5 : 0);
  const shortlist = [...byId.values()]
    .sort((a, b) => rank(b) - rank(a))
    .filter((row) => nameScore(row.nama, name) >= MIN_NAME || (!GENERIC.includes(wanted) && hasBrand(row)));

  const candidates: Candidate[] = [];
  for (const row of shortlist) {
    const card = formatCommodityCard(row);
    for (const q of await db.getKualitas(row.id)) {
      const kode = buildKode(row.kode_kom, q.kode_kual);
      if (!kode) continue;
      candidates.push({
        kode,
        nama: row.nama,
        namaKual: q.nama_kual ?? "",
        lk: card.lk,
        s: card.s,
        score: 0.75 * nameScore(row.nama, name) + 0.25 * similarity(q.nama_kual, brand),
        exact: normalize(row.nama) === normalize(name) && wanted !== "" && normalize(q.nama_kual) === wanted,
      });
    }
  }
  candidates.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score || a.kode.localeCompare(b.kode));
  return candidates;
}

/**
 * Memeriksa kode 10 digit yang terbaca dari formulir terhadap DB (spec scan simpan 5.1).
 * `auto` hanya bila ada kata (>= 3 huruf) pada `jenis` yang ada di nama atau kualitas, atau `jenis` kosong;
 * bila bertentangan, calonnya dikembalikan di `extra` tanpa pengisian otomatis.
 */
export async function verifyScannedCode(
  db: MatchDb,
  kodeTerbaca: string,
  jenis: string,
): Promise<{ auto: Candidate | null; extra: Candidate[] }> {
  const none = { auto: null, extra: [] };
  if (!/^\d{10}$/.test(kodeTerbaca)) return none;
  for (const row of await db.search(kodeTerbaca.slice(0, 7), 20)) {
    for (const q of await db.getKualitas(row.id)) {
      if (buildKode(row.kode_kom, q.kode_kual) !== kodeTerbaca) continue;
      const namaKual = q.nama_kual ?? "";
      const have = words(`${row.nama} ${namaKual}`);
      const match = !jenis.trim() || words(jenis).some((w) => w.length >= 3 && have.includes(w));
      const card = formatCommodityCard(row);
      const candidate: Candidate = {
        kode: kodeTerbaca,
        nama: row.nama,
        namaKual,
        lk: card.lk,
        s: card.s,
        score: nameScore(row.nama, jenis),
        exact: false,
      };
      return match ? { auto: candidate, extra: [] } : { auto: null, extra: [candidate] };
    }
  }
  return none;
}

/** Saring daftar calon: tiap kata harus muncul di kode, nama, atau namaKual (tanpa beda huruf besar). */
export function filterCandidates<T extends Partial<Candidate>>(candidates: T[], query: unknown): T[] {
  const tokens = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return candidates;
  return candidates.filter((c) => {
    const hay = `${c.kode ?? ""} ${c.nama ?? ""} ${c.namaKual ?? ""}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

/** Kode diisi otomatis hanya bila tepat satu calon cocok persis. */
export function pickAuto<T extends Partial<Candidate>>(candidates: T[]): T | null {
  const exact = candidates.filter((c) => c.exact);
  return exact.length === 1 ? exact[0] : null;
}
