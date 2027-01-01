// src/features/lembar/domain/hr-model.ts — model entri HR per hari (LK) dan pembacaan angka (D-086, D-105). Tanpa DOM.
// Yang disimpan hanya entri HR; kolom LK dihitung ulang di tempat lain. Nilai tak sah menjadi null atau "".

import type { Hari, HrEntry, LkData } from "./types.ts";

export type { Hari, HrEntry, LkData } from "./types.ts";

const HARI: readonly Hari[] = [1, 2, 3, 4, 5, 6, 7];
export const MAX_ENTRI_HARI = 200;
const MAX_SATUAN = 20;
const MAX_NAMA = 120;

const SINONIM = new Map([
  ["kilogram", "kg"],
  ["gram", "g"],
  ["gr", "g"],
  ["liter", "l"],
  ["ltr", "l"],
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// ---------- pengurai teks ----------

/** Huruf kecil tanpa titik di akhir, maks 20; teks tanpa satu huruf pun menjadi "". */
export function normalizeSatuan(text: string): string {
  if (typeof text !== "string") return "";
  const clean = text.trim().replace(/\s+/g, " ").replace(/\.+$/, "").toLowerCase();
  if (!/[a-z]/.test(clean)) return "";
  return SINONIM.get(clean) ?? clean.slice(0, MAX_SATUAN).trimEnd();
}

/** Seperti normalizeSatuan, tetapi teks berangka tanpa huruf (mis. "1-2") tidak dibuang. */
function teksSatuan(text: string): string {
  const satuan = normalizeSatuan(text);
  if (satuan || !/\d/.test(text)) return satuan;
  return text.trim().replace(/\s+/g, " ").slice(0, MAX_SATUAN).trimEnd();
}

// Angka lain di teks satuan: berdiri sendiri, atau sesudah pengali "x". Angka pada "m3" tidak termasuk.
const ANGKA_GANDA = /(^|[^a-z0-9])\d|(^|[^a-z])x\s*\d/i;

// Titik ribuan hanya bila angka depannya bukan 0, supaya "0.500" tetap desimal.
export const RIBUAN = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/;

export function parseAngka(text: string): number {
  const baku = RIBUAN.test(text) ? text.replace(/\./g, "") : text;
  return Number(baku.replace(",", "."));
}

// Angka (boleh pecahan atau campuran "1 1/2"), lalu satuan yang diawali huruf.
const JUMLAH = /^(?:(\d+)\s+(?=\d+\s*\/))?(\d+(?:[.,]\d+)*)(?:\s*\/\s*(\d+))?\s*([a-z].*)?$/i;

/** Isian yang tidak pasti memberi `jumlah` null; teksnya tetap ada di `satuan` untuk dikoreksi. */
export function splitJumlah(text: string): { jumlah: number | null; satuan: string } {
  const clean = typeof text === "string" ? text.trim() : "";
  const match = JUMLAH.exec(clean);
  if (match) {
    const [, utuh, angka, penyebut, satuan] = match;
    const bagian = parseAngka(angka);
    const jumlah = Number(utuh ?? 0) + (penyebut === undefined ? bagian : bagian / Number(penyebut));
    if (Number.isFinite(jumlah) && !ANGKA_GANDA.test(satuan ?? "")) {
      return { jumlah, satuan: normalizeSatuan(satuan ?? "") };
    }
  }
  return { jumlah: null, satuan: teksSatuan(clean) };
}

/** Rupiah bulat: "Rp", ",-", ",00", dan pemisah ribuan (satu jenis) dibuang; selain itu null. */
export function parseRupiah(text: string): number | null {
  if (typeof text !== "string") return null;
  const clean = text
    .replace(/\s/g, "")
    .replace(/^rp\.?/i, "")
    .replace(/[.,](-|00)$/, "");
  if (!/^(\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+|\d+)$/.test(clean)) return null;
  const value = Number(clean.replace(/[.,]/g, ""));
  return Number.isSafeInteger(value) ? value : null;
}

// ---------- normalisasi ----------

export const createEmptyLk = (): LkData => ({ hari: {}, konversi: {}, pasar: {} });

const nama = (value: unknown) => (typeof value === "string" ? value.slice(0, MAX_NAMA) : "");

function normalizeEntry(raw: Record<string, unknown>): HrEntry {
  const { kode, jumlah, nilai, cara, pasar } = raw;
  const jumlahSah = typeof jumlah === "number" && Number.isFinite(jumlah) && jumlah >= 0 ? jumlah : null;
  return {
    kode: typeof kode === "string" && /^\d{10}$/.test(kode) ? kode : null,
    nama: nama(raw.nama),
    namaKual: nama(raw.namaKual),
    jumlah: jumlahSah,
    satuan: typeof raw.satuan !== "string" ? "" : (jumlahSah === null ? teksSatuan : normalizeSatuan)(raw.satuan),
    nilai: Number.isSafeInteger(nilai) && (nilai as number) >= 0 ? (nilai as number) : null,
    cara: cara === 1 || cara === 2 ? cara : null,
    pasar: pasar === 1 || pasar === 2 || pasar === 3 || pasar === 4 || pasar === 5 ? pasar : null,
  };
}

/** Kunci diurutkan agar isi yang sama selalu menghasilkan teks JSON yang sama (dipakai cek bentrok). */
function angkaPerKunci(raw: unknown, sah: (key: string, value: number) => boolean): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const entries = Object.keys(raw)
    .sort()
    .flatMap((key) => {
      const value = raw[key];
      return typeof value === "number" && Number.isFinite(value) && sah(key, value) ? [[key, value] as const] : [];
    });
  return Object.fromEntries(entries);
}

/** Membentuk ulang data tak tepercaya: hanya hari 1-7 yang berisi, kunci di luar model dibuang. */
export function normalizeLk(raw: unknown): LkData {
  const lk = createEmptyLk();
  if (!isPlainObject(raw)) return lk;
  const hari = isPlainObject(raw.hari) ? raw.hari : {};
  for (const nomor of HARI) {
    const list = hari[nomor];
    if (!Array.isArray(list)) continue;
    const entries = list.filter(isPlainObject).slice(0, MAX_ENTRI_HARI).map(normalizeEntry);
    if (entries.length > 0) lk.hari[nomor] = entries;
  }
  lk.konversi = angkaPerKunci(raw.konversi, (key, value) => /^\d{10}\|./.test(key) && value > 0);
  lk.pasar = angkaPerKunci(
    raw.pasar,
    (key, value) => /^\d{10}\|[12]$/.test(key) && Number.isInteger(value) && value >= 1 && value <= 5,
  );
  return lk;
}

// ---------- baris scan ----------

type ScanHrRow = {
  kode?: string | null;
  masterNama?: string;
  masterKual?: string;
  jenis?: string;
  kualitas?: string;
  jumlah?: string;
  nilai?: string;
  cara?: string;
  pasar?: string;
};

const angkaBulat = (text = "") => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null);

/** Baris yang seluruh isinya kosong dibuang, lalu dibatasi MAX_ENTRI_HARI. */
export function toHrEntries(rows: readonly ScanHrRow[]): HrEntry[] {
  return rows
    .filter((row) =>
      [row.kode, row.masterNama, row.masterKual, row.jenis, row.kualitas, row.jumlah, row.nilai, row.cara, row.pasar]
        .some((value) => value?.trim()),
    )
    .slice(0, MAX_ENTRI_HARI)
    .map((row) =>
      normalizeEntry({
        ...splitJumlah(row.jumlah ?? ""),
        kode: row.kode,
        nama: row.masterNama || row.jenis,
        namaKual: row.masterKual || row.kualitas,
        nilai: parseRupiah(row.nilai ?? ""),
        cara: angkaBulat(row.cara),
        pasar: angkaBulat(row.pasar),
      }),
    );
}
