// src/features/scan/data/store.ts — API key dan draf di perangkat (D-032 butir 2). Akses storage dibungkus try/catch.
import { normalizeRow } from "../domain/rows.ts";
import type { ScanRow } from "../domain/types.ts";

export const KEY_NAME = "spkrt-gemini-key";
export const DRAFT_NAME = "spkrt-scan-draft";

const isPlainObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

export type KeyValueStorage = {
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
  removeItem(name: string): void;
};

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
    getKey: () => read(KEY_NAME) ?? "",
    setKey: (key: unknown) => write(KEY_NAME, String(key ?? "").trim() || null),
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
