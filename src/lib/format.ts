// Formatter badge halaman kuesioner (T-008, D-016 butir 1).
// Modul murni: tanpa import, tanpa DOM, tanpa DB. Pemetaan ke warna/markup ada di T-009.

const SIDES = ["lk", "s"];

const EMPTY_BADGE = Object.freeze({
  label: "Tidak tercetak",
  badge: "none",
  badgeText: "Kosong",
  isRange: false,
  isEmpty: true,
});

// method -> awalan label dan teks badge (nilai persis D-016 butir 1).
const METHODS = {
  exact: { prefix: "Hal.", badgeText: "Pasti" },
  fallback_kelas: { prefix: "Perkiraan Hal.", badgeText: "Rentang Kelas" },
  derived: { prefix: "Rentang Hal.", badgeText: "Rentang Kategori" },
};

const isMissing = (value: unknown) => value === null || value === undefined;

/**
 * @param {object} row baris `komoditas` DB atau node `hierarchy.json`
 * @param {"lk" | "s"} side kuesioner yang diformat
 * @returns {{label: string, badge: string, badgeText: string, isRange: boolean, isEmpty: boolean}}
 */
export function formatPageBadge(row: Record<string, unknown>, side: "lk" | "s") {
  if (!SIDES.includes(side)) {
    throw new Error(`side tidak dikenal: ${String(side)}`);
  }
  const min = row[`hal_${side}_min`];
  const max = row[`hal_${side}_max`];
  const method = row[`method_${side}`] as keyof typeof METHODS | "none";

  if (method === "none" || isMissing(min) || isMissing(max)) {
    return { ...EMPTY_BADGE };
  }

  const spec = Object.hasOwn(METHODS, method) ? METHODS[method] : undefined;
  if (!spec) {
    throw new Error(`method halaman tidak dikenal: ${String(method)}`);
  }

  const isRange = min !== max;
  const pages = isRange ? `${min}–${max}` : `${min}`;
  return {
    label: `${spec.prefix} ${pages}`,
    badge: method,
    badgeText: spec.badgeText,
    isRange,
    isEmpty: false,
  };
}

/**
 * View-model kartu untuk baris `komoditas` (membawa `id`) maupun node hierarki (membawa `kode`).
 * Field yang tidak ada pada sumbernya bernilai null. `row` tidak diubah.
 */
export function formatCommodityCard(row: Record<string, unknown>) {
  const lk = formatPageBadge(row, "lk");
  const s = formatPageBadge(row, "s");
  return {
    id: row.id ?? null,
    kode: row.kode ?? null,
    kode_kom: row.kode_kom,
    nama: row.nama,
    level: row.level ?? null,
    lk,
    s,
    hasAnyPage: !lk.isEmpty || !s.isEmpty,
  };
}

// D-024: kode kualitas tampil 3 digit (hanya tampilan; DB tetap menyimpan apa adanya, D-010).
// Hanya-digit dengan panjang < 3 diberi nol kiri; selain itu hasil trim apa adanya; kosong menjadi "".
/**
 * @param {string | number | null | undefined} value
 * @returns {string}
 */
export function formatKodeKual(value: string | number | null | undefined) {
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) && text.length < 3 ? text.padStart(3, "0") : text;
}
