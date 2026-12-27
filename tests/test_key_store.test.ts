import assert from "node:assert/strict";
import test from "node:test";
import { createStore, KEY_NAME as SCAN_KEY_NAME } from "../src/features/scan/data/store.ts";
import { createKeyStore, KEY_NAME } from "../src/services/gemini/key-store.ts";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (name: string) => map.get(name) ?? null,
    setItem: (name: string, value: string) => void map.set(name, value),
    removeItem: (name: string) => void map.delete(name),
  };
}

test("nama simpan API key tetap spkrt-gemini-key untuk kedua fitur", () => {
  assert.equal(KEY_NAME, "spkrt-gemini-key");
  assert.equal(SCAN_KEY_NAME, KEY_NAME);
});

test("key yang disimpan satu pihak terbaca pihak lain", () => {
  const storage = memoryStorage();
  assert.equal(createKeyStore(storage).setKey("  k-uji "), true);
  assert.equal(storage.map.get(KEY_NAME), "k-uji");
  assert.equal(createStore(storage).getKey(), "k-uji");
});

test("key kosong menghapus simpanan", () => {
  const storage = memoryStorage();
  const store = createKeyStore(storage);
  store.setKey("k");
  store.setKey("   ");
  assert.equal(storage.map.has(KEY_NAME), false);
  assert.equal(store.getKey(), "");
});

test("storage yang melempar tidak membuat galat", () => {
  const fail = () => {
    throw new Error("diblokir");
  };
  const store = createKeyStore({ getItem: fail, setItem: fail, removeItem: fail });
  assert.equal(store.getKey(), "");
  assert.equal(store.setKey("k"), false);
});
