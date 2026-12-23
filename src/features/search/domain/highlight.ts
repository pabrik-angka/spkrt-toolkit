// Sorotan kata cocok untuk hasil cari (T-009, D-020 butir 4).
// Fungsi murni: teks + kueri menjadi segmen { text, match }. Tanpa DOM; pemanggil membangun
// elemen dengan createElement/textContent sehingga data tidak pernah dibaca sebagai markup.
import { normalizeCodeQuery } from "../../../services/db/db-queries.ts";

// Sama dengan MIN_FTS_LEN di src/services/db/db-queries.ts: kode ternormalisasi lebih pendek tidak ikut disorot.
const MIN_CODE_LEN = 3;

const escapeRegExp = (token: string) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Token kueri (dipecah spasi) ditambah bentuk kode 7 digit bila kueri berupa kode bertitik/berspasi. */
function collectTokens(query: unknown) {
  if (typeof query !== "string") return [];
  const trimmed = query.trim();
  if (trimmed === "") return [];
  const tokens = new Set(trimmed.split(/\s+/).filter(Boolean));
  const code = normalizeCodeQuery(trimmed);
  if (code !== null && code.length >= MIN_CODE_LEN) tokens.add(code);
  return [...tokens];
}

/**
 * @param {string | null | undefined} text teks yang ditampilkan
 * @param {string | null | undefined} query kueri pengguna apa adanya
 * @returns {Array<{ text: string, match: boolean }>} segmen yang bila digabung = `text`
 */
export function highlightMatch(text: string | null | undefined, query: string | null | undefined) {
  if (typeof text !== "string" || text === "") return [];
  const tokens = collectTokens(query);
  if (tokens.length === 0) return [{ text, match: false }];

  // Terpanjang dulu agar "beras" menang atas "ber"; satu RegExp = tanpa tumpang tindih.
  tokens.sort((a, b) => b.length - a.length);
  const pattern = new RegExp(tokens.map(escapeRegExp).join("|"), "giu");

  const segments: { text: string; match: boolean }[] = [];
  const push = (value: string, match: boolean) => {
    if (value === "") return;
    const last = segments[segments.length - 1];
    if (last && last.match === match) last.text += value;
    else segments.push({ text: value, match });
  };

  // Iterasi pada teks ASLI (bukan hasil toLowerCase) agar indeks tidak bergeser untuk huruf
  // yang panjangnya berubah saat diubah ke huruf kecil.
  let cursor = 0;
  for (const found of text.matchAll(pattern)) {
    push(text.slice(cursor, found.index), false);
    push(found[0], true);
    cursor = found.index + found[0].length;
  }
  push(text.slice(cursor), false);
  return segments;
}
