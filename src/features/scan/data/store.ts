// src/features/scan/data/store.ts — API key dan draf di perangkat (D-032 butir 2). Akses storage dibungkus try/catch.
import { normalizeRow } from "../domain/rows.ts";
import type { ScanRow } from "../domain/types.ts";
import { createKeyStore, type KeyValueStorage } from "../../../services/gemini/key-store.ts";

export { KEY_NAME } from "../../../services/gemini/key-store.ts";
export type { KeyValueStorage };
export const DRAFT_NAME = "spkrt-scan-draft";

const isPlainObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

export function createStore(storage: KeyValueStorage) {
  const read = (name: string) => {
    try {
      return storage.getItem(name);
    } catch {
      return null;
    }
  };
  const write = (name: string, value: string | null) => {
    try {
      if (value === null) storage.removeItem(name);
      else storage.setItem(name, value);
      return true;
    } catch {
      return false;
    }
  };
  return {
    getKey: createKeyStore(storage).getKey,
    setKey: createKeyStore(storage).setKey,
    loadDraft() {
      try {
        const rows: unknown = JSON.parse(read(DRAFT_NAME) as string);
        return Array.isArray(rows) ? rows.filter(isPlainObject).map((row) => ({ ...normalizeRow(row), candidates: [] })) : [];
      } catch {
        return [];
      }
    },
    saveDraft: (rows: (Partial<ScanRow> | object)[]) =>
      write(DRAFT_NAME, rows.length
        ? JSON.stringify((rows as Partial<ScanRow>[]).map(({ candidates: _c, ...rest }) => rest))
        : null),
  };
}
