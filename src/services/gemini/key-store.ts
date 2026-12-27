// src/services/gemini/key-store.ts — API key Gemini di perangkat (D-032 butir 2), dipakai Scan Dokumen dan Dokumen S.
// Akses storage dibungkus try/catch.

export const KEY_NAME = "spkrt-gemini-key";

export type KeyValueStorage = {
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
  removeItem(name: string): void;
};

export function createKeyStore(storage: KeyValueStorage) {
  return {
    getKey() {
      try {
        return storage.getItem(KEY_NAME) ?? "";
      } catch {
        return "";
      }
    },
    setKey(key: unknown) {
      const value = String(key ?? "").trim();
      try {
        if (value) storage.setItem(KEY_NAME, value);
        else storage.removeItem(KEY_NAME);
        return true;
      } catch {
        return false;
      }
    },
  };
}
