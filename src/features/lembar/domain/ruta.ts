// src/features/lembar/domain/ruta.ts — nomor ruta dan periode default Lembar Bantu (D-086). Tanpa DOM.

export const TAHUN = 2027;

export type Triwulan = 1 | 2 | 3 | 4;

/** Mengurai input nomor ruta baru (hanya angka 1–10); tidak sah mengembalikan null. */
export function parseNomorRuta(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

/** Memformat nomor ruta menjadi minimal dua digit ("01", ..., "10", "25"). */
export function formatNomorRuta(nomor: number): string {
  return String(nomor).padStart(2, "0");
}

/** Menentukan triwulan bawaan untuk tahun 2027 berdasarkan tanggal saat ini. */
export function defaultTriwulan(now: Date = new Date()): Triwulan {
  const year = now.getFullYear();
  if (year < TAHUN) return 1;
  if (year > TAHUN) return 4;
  return (Math.floor(now.getMonth() / 3) + 1) as Triwulan;
}
