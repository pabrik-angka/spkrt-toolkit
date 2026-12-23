import { formatKodeKual } from "./format.ts";

/** 7 digit komoditas + 3 digit kualitas; null bila salah satunya bukan digit penuh. */
export function buildKode(kodeKom: string | number | null | undefined, kodeKual: string | number | null | undefined) {
  const kode = `${kodeKom ?? ""}${formatKodeKual(kodeKual)}`;
  return /^\d{10}$/.test(kode) ? kode : null;
}