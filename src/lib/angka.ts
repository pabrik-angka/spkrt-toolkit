// src/lib/angka.ts — parser angka dan satuan bersama fitur lembar dan scan (D-112). Fungsi murni.

const MAX_SATUAN = 20;

const SINONIM = new Map([
  ["kilogram", "kg"],
  ["gram", "g"],
  ["gr", "g"],
  ["liter", "l"],
  ["ltr", "l"],
]);

/** Huruf kecil tanpa titik di akhir, maks 20; teks tanpa satu huruf pun menjadi "". */
export function normalizeSatuan(text: string): string {
  if (typeof text !== "string") return "";
  const clean = text.trim().replace(/\s+/g, " ").replace(/\.+$/, "").toLowerCase();
  if (!/[a-z]/.test(clean)) return "";
  return SINONIM.get(clean) ?? clean.slice(0, MAX_SATUAN).trimEnd();
}

/** Seperti normalizeSatuan, tetapi teks berangka tanpa huruf (mis. "1-2") tidak dibuang. */
export function teksSatuan(text: string): string {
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
