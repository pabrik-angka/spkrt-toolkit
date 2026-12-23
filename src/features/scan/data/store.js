// pages/scan/store.js — API key dan draf di perangkat (D-032 butir 2). Akses storage dibungkus try/catch.
import { normalizeRow } from "../domain/rows.js";

export const KEY_NAME = "spkrt-gemini-key";
export const DRAFT_NAME = "spkrt-scan-draft";

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export function createStore(storage) {
  const read = (name) => {
    try {
      return storage.getItem(name);
    } catch {
      return null;
    }
  };
  const write = (name, value) => {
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
    setKey: (key) => write(KEY_NAME, String(key ?? "").trim() || null),
    loadDraft() {
      try {
        const rows = JSON.parse(read(DRAFT_NAME));
        return Array.isArray(rows) ? rows.filter(isPlainObject).map((row) => ({ ...normalizeRow(row), candidates: [] })) : [];
      } catch {
        return [];
      }
    },
    saveDraft: (rows) =>
      write(DRAFT_NAME, rows.length ? JSON.stringify(rows.map(({ candidates: _c, ...rest }) => rest)) : null),
  };
}
