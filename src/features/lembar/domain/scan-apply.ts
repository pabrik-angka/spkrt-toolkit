// src/features/lembar/domain/scan-apply.ts — menerapkan hasil scan ke dokumen RT (D-089, D-110). Tanpa DOM.

import { nextBlLembarNumber, replaceBlBulan, setBlLembar } from "./bl-model.ts";
import { MAX_ENTRI_HARI, normalizeLk } from "./hr-model.ts";
import type { RtDoc, SaveScanPayload } from "./types.ts";

/** Mengembalikan salinan baru. RangeError bila payload kosong atau melewati batas; `rt` asal tidak berubah. */
export function applyScanPayload(rt: RtDoc, payload: SaveScanPayload, now: () => Date = () => new Date()): RtDoc {
  const baris = payload.source === "hr" ? payload.entries : payload.rows;
  // Replace dengan payload kosong akan menghapus data tersimpan (D-110).
  if (baris.length === 0) throw new RangeError("Tidak ada baris untuk disimpan.");

  if (payload.source === "bl") {
    const { bulan, rows } = payload;
    return payload.mode === "append"
      ? setBlLembar(rt, bulan, nextBlLembarNumber(rt.bl, bulan), rows, now)
      : replaceBlBulan(rt, bulan, rows, now);
  }

  const lk = normalizeLk(rt.lk);
  const lama = payload.mode === "append" ? (lk.hari[payload.hari] ?? []) : [];
  const entries = [...lama, ...payload.entries];
  // normalizeLk memotong kelebihan baris diam-diam, jadi ditolak di sini.
  if (entries.length > MAX_ENTRI_HARI) {
    throw new RangeError(`Hari ${payload.hari} melebihi ${MAX_ENTRI_HARI} baris.`);
  }
  return { ...rt, lk: normalizeLk({ ...lk, hari: { ...lk.hari, [payload.hari]: entries } }) };
}
