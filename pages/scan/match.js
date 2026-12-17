// Pencocokan baris hasil baca ke kode 10 digit (D-032). Tanpa DOM; db = createDbClient().
import { formatCommodityCard, formatKodeKual } from "../search/format.js";

export const normalize = (value) => String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function bigrams(text) {
  const map = new Map();
  for (let i = 0; i < text.length - 1; i += 1) {
    const g = text.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

/** Kemiripan Dice 0..1 atas bigram teks ternormalisasi. */
export function similarity(a, b) {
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

const words = (value) => String(value ?? "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
const GENERIC = ["SEGAR", "BAIK", "PUTIH"]; // kualitas yang terlalu umum untuk menjadi satu-satunya petunjuk
const MIN_NAME = 0.35;

/** Kemiripan nama; semua kata `jenis` ada di nama komoditas dinaikkan ke >= 0,7. */
export function nameScore(nama, jenis) {
  const dice = similarity(nama, jenis);
  const have = words(nama);
  const want = words(jenis);
  return want.length && dice < 1 && want.every((w) => have.includes(w)) ? 0.7 + 0.3 * dice : dice;
}

/** 7 digit komoditas + 3 digit kualitas; null bila salah satunya bukan digit penuh. */
export function buildKode(kodeKom, kodeKual) {
  const kode = `${kodeKom ?? ""}${formatKodeKual(kodeKual)}`;
  return /^\d{10}$/.test(kode) ? kode : null;
}

export async function findCandidates(db, { jenis, kualitas }) {
  const name = String(jenis ?? "").trim();
  const brand = String(kualitas ?? "").trim();
  const parts = (text) => text.split(/\s+/).filter((w) => w.length >= 3);
  const terms = [...new Set([name, ...parts(name), brand, ...parts(brand)].filter(Boolean))];

  const byId = new Map();
  for (const term of terms) {
    for (const row of await db.search(term, 1000)) {
      const known = byId.get(row.id);
      if (!known) byId.set(row.id, { ...row });
      else known.matchedKualitas = [...(known.matchedKualitas ?? []), ...(row.matchedKualitas ?? [])];
    }
  }

  const wanted = normalize(brand);
  const hasBrand = (row) => wanted !== "" && (row.matchedKualitas ?? []).some((q) => normalize(q.nama_kual) === wanted);
  const rank = (row) => nameScore(row.nama, name) + (hasBrand(row) ? 0.5 : 0);
  const shortlist = [...byId.values()]
    .sort((a, b) => rank(b) - rank(a))
    .filter((row) => nameScore(row.nama, name) >= MIN_NAME || (!GENERIC.includes(wanted) && hasBrand(row)));

  const candidates = [];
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

/** Saring daftar calon: tiap kata harus muncul di kode, nama, atau namaKual (tanpa beda huruf besar). */
export function filterCandidates(candidates, query) {
  const tokens = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return candidates;
  return candidates.filter((c) => {
    const hay = `${c.kode ?? ""} ${c.nama ?? ""} ${c.namaKual ?? ""}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

/** Kode diisi otomatis hanya bila tepat satu calon cocok persis. */
export function pickAuto(candidates) {
  const exact = candidates.filter((c) => c.exact);
  return exact.length === 1 ? exact[0] : null;
}
