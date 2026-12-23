// Pure SQL builders untuk data master komoditas (D-010, D-016).
// Tanpa DOM dan tanpa Worker: hanya mengembalikan { sql, params } (+ mode untuk pencarian).
//
// Aturan pencarian (D-008, D-013, D-016):
//  - FTS5 trigram butuh >= 3 karakter per token, jadi token < 3 karakter memakai LIKE.
//  - Token >= 3 karakter dikutip sebagai frasa FTS5 ("tok") dan digabung dengan AND.
//  - Input angka bertitik/spasi dinormalisasi (01.11.001 -> 0111001).

const MIN_FTS_LEN = 3;
const DEFAULT_LIMIT = 50;
const CANDIDATE_LIMIT = 1000;

const KOMODITAS_COLUMNS =
  "k.id, k.kode_kom, k.nama, k.hal_lk_min, k.hal_lk_max, k.method_lk, " +
  "k.hal_s_min, k.hal_s_max, k.method_s";

const KUALITAS_COLUMNS =
  "k.id AS komoditas_id, k.kode_kom, k.nama, k.hal_lk_min, k.hal_lk_max, k.method_lk, " +
  "k.hal_s_min, k.hal_s_max, k.method_s, " +
  "q.id AS kualitas_id, q.kode_kual, q.nama_kual";

/** Kutip `term` sebagai satu frasa FTS5; tanda kutip ganda di dalamnya digandakan. */
export function escapeFtsPhrase(term: unknown) {
  const trimmed = String(term ?? "").trim();
  if (trimmed.length === 0) throw new Error("Kata kunci kosong");
  return `"${trimmed.replaceAll('"', '""')}"`;
}

/** "01.11.001" -> "0111001"; null jika setelah titik/spasi dibuang bukan digit murni. */
export function normalizeCodeQuery(rawTerm: unknown) {
  const stripped = String(rawTerm ?? "").replace(/[\s.]+/g, "");
  return /^\d+$/.test(stripped) ? stripped : null;
}

/** Escape wildcard LIKE (\, %, _) agar input pengguna dibaca apa adanya. */
function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, "\\$&");
}

function requireTerm(rawTerm: unknown) {
  const trimmed = String(rawTerm ?? "").trim();
  if (trimmed.length === 0) throw new Error("Kata kunci kosong");
  return trimmed;
}

function requireLimit(limit: number) {
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error("limit harus bilangan bulat positif");
  }
  return limit;
}

function splitTokens(trimmed: string) {
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  return {
    long: tokens.filter((t) => t.length >= MIN_FTS_LEN),
    short: tokens.filter((t) => t.length < MIN_FTS_LEN),
  };
}

/** Ekspresi MATCH FTS5: token >= 3 karakter, tiap token dikutip, digabung AND. */
export function buildFtsAndMatch(rawTerm: unknown) {
  const { long } = splitTokens(requireTerm(rawTerm));
  if (long.length === 0) {
    throw new Error("Tidak ada kata dengan minimal 3 karakter untuk FTS5");
  }
  return long.map(escapeFtsPhrase).join(" AND ");
}

export function buildKomoditasSearchQuery(rawTerm: unknown, limit = DEFAULT_LIMIT) {
  const trimmed = requireTerm(rawTerm);
  requireLimit(limit);

  const code = normalizeCodeQuery(trimmed);
  if (code !== null && code.length >= MIN_FTS_LEN) {
    return {
      mode: "code",
      sql:
        `SELECT ${KOMODITAS_COLUMNS} FROM komoditas k ` +
        "WHERE k.level = 'KOMODITAS' AND k.kode_kom LIKE ? ESCAPE '\\' " +
        "ORDER BY k.kode_kom LIMIT ?",
      params: [`${code}%`, limit],
    };
  }

  const { long, short } = splitTokens(trimmed);
  if (long.length === 0) {
    const like = escapeLike(trimmed);
    return {
      mode: "like",
      sql:
        `SELECT ${KOMODITAS_COLUMNS} FROM komoditas k ` +
        "WHERE k.level = 'KOMODITAS' " +
        "AND (k.kode_kom LIKE ? ESCAPE '\\' OR k.nama LIKE ? ESCAPE '\\') " +
        "ORDER BY k.kode_kom LIMIT ?",
      params: [`${like}%`, `%${like}%`, limit],
    };
  }

  const shortFilters = short.map(() => " AND k.nama LIKE ? ESCAPE '\\'").join("");
  return {
    mode: "fts",
    sql:
      `SELECT ${KOMODITAS_COLUMNS} FROM komoditas_fts ` +
      "JOIN komoditas k ON k.id = komoditas_fts.rowid " +
      `WHERE komoditas_fts MATCH ? AND k.level = 'KOMODITAS'${shortFilters} ` +
      "ORDER BY bm25(komoditas_fts), k.kode_kom LIMIT ?",
    params: [
      long.map(escapeFtsPhrase).join(" AND "),
      ...short.map((t) => `%${escapeLike(t)}%`),
      limit,
    ],
  };
}

export function buildKualitasSearchQuery(rawTerm: unknown, limit = DEFAULT_LIMIT) {
  // Tanpa filter komoditas.level: tabel kualitas hanya berisi baris KOMODITAS (D-010), dan
  // filter itu membuat planner memulai dari komoditas sehingga idx_kual_nama terlewat.
  const trimmed = requireTerm(rawTerm);
  requireLimit(limit);

  const { long, short } = splitTokens(trimmed);
  if (long.length === 0) {
    // Memakai idx_kual_nama (COLLATE NOCASE) lewat LIKE 'q%'; FTS trigram tidak dipakai.
    return {
      mode: "like",
      sql:
        `SELECT ${KUALITAS_COLUMNS} FROM kualitas q ` +
        "JOIN komoditas k ON k.id = q.komoditas_id " +
        "WHERE q.nama_kual LIKE ? ESCAPE '\\' " +
        "ORDER BY k.kode_kom, q.id LIMIT ?",
      params: [`${escapeLike(trimmed)}%`, limit],
    };
  }

  const shortFilters = short.map(() => " AND q.nama_kual LIKE ? ESCAPE '\\'").join("");
  return {
    mode: "fts",
    sql:
      `SELECT ${KUALITAS_COLUMNS} FROM kualitas_fts ` +
      "JOIN kualitas q ON q.id = kualitas_fts.rowid " +
      "JOIN komoditas k ON k.id = q.komoditas_id " +
      `WHERE kualitas_fts MATCH ?${shortFilters} ` +
      "ORDER BY bm25(kualitas_fts), k.kode_kom, q.id LIMIT ?",
    params: [
      long.map(escapeFtsPhrase).join(" AND "),
      ...short.map((t) => `%${escapeLike(t)}%`),
      limit,
    ],
  };
}

/** Pecah kata kunci menjadi token huruf kecil tanpa duplikat; urutan kemunculan pertama dipertahankan. */
export function tokenizeKeyword(rawTerm: unknown) {
  const tokens = String(rawTerm ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return [...new Set(tokens)];
}

/**
 * Kandidat baris KUALITAS untuk kata kunci gabungan (D-051 butir 3): tiap token harus ada di
 * nama komoditas ATAU nama kualitas (substring tanpa beda huruf besar), dan minimal satu token
 * harus ada di nama kualitas. Memakai LIKE '%tok%' sehingga maknanya sama dengan substring FTS
 * trigram untuk token >= 3 karakter, tetapi token pendek ikut terlayani. Tanpa filter
 * komoditas.level: tabel kualitas hanya berisi baris KOMODITAS (D-010).
 */
export function buildKualitasCandidateQuery(rawTerm: unknown, limit = CANDIDATE_LIMIT) {
  requireTerm(rawTerm);
  requireLimit(limit);

  const patterns = tokenizeKeyword(rawTerm).map((t) => `%${escapeLike(t)}%`);
  const everyToken = patterns
    .map(() => "(k.nama LIKE ? ESCAPE '\\' OR q.nama_kual LIKE ? ESCAPE '\\')")
    .join(" AND ");
  const anyInKualitas = patterns.map(() => "q.nama_kual LIKE ? ESCAPE '\\'").join(" OR ");

  return {
    mode: "candidate",
    sql:
      `SELECT ${KUALITAS_COLUMNS} FROM kualitas q ` +
      "JOIN komoditas k ON k.id = q.komoditas_id " +
      `WHERE ${everyToken} AND (${anyInKualitas}) ` +
      "ORDER BY k.kode_kom, q.id LIMIT ?",
    params: [...patterns.flatMap((p) => [p, p]), ...patterns, limit],
  };
}

/** Semua KOMODITAS di bawah satu KELAS (kode kumulatif 4 digit). */
export function buildDrilldownKomoditasQuery(kodeKl: string | number) {
  return {
    sql:
      `SELECT ${KOMODITAS_COLUMNS} FROM komoditas k ` +
      "WHERE k.level = 'KOMODITAS' AND k.kode_kl = ? ORDER BY k.kode_kom",
    params: [String(kodeKl)],
  };
}

/** Variasi kualitas satu komoditas. */
export function buildKomoditasDetailQuery(komoditasId: number) {
  return {
    sql:
      "SELECT id, kode_kual, nama_kual FROM kualitas WHERE komoditas_id = ? ORDER BY id",
    params: [komoditasId],
  };
}

export function buildMetaQuery() {
  return { sql: "SELECT key, value FROM meta", params: [] };
}
