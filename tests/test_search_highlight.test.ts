import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { highlightMatch } from "../src/features/search/domain/highlight.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const joined = (segments: ReadonlyArray<{ text: string }>) => segments.map((s) => s.text).join("");

// 1
test("highlightMatch marks a case-insensitive match and keeps the rest as plain text", () => {
  assert.deepEqual(highlightMatch("BERAS LOKAL", "beras"), [
    { text: "BERAS", match: true },
    { text: " LOKAL", match: false },
  ]);
});

// 2
test("highlightMatch marks every token, longest first, without overlap", () => {
  assert.deepEqual(highlightMatch("BERAS SUPER 118 SUPER", "super 118"), [
    { text: "BERAS ", match: false },
    { text: "SUPER", match: true },
    { text: " ", match: false },
    { text: "118", match: true },
    { text: " ", match: false },
    { text: "SUPER", match: true },
  ]);
  assert.deepEqual(highlightMatch("BERAS", "ber beras"), [
    { text: "BERAS", match: true },
  ]);
});

// 3
test("highlightMatch returns one plain segment for blank or unmatched queries and none for empty text", () => {
  const plain = [{ text: "BERAS", match: false }];
  assert.deepEqual(highlightMatch("BERAS", ""), plain);
  assert.deepEqual(highlightMatch("BERAS", "   "), plain);
  assert.deepEqual(highlightMatch("BERAS", null), plain);
  assert.deepEqual(highlightMatch("BERAS", "xyz"), plain);
  assert.deepEqual(highlightMatch("", "beras"), []);
  assert.deepEqual(highlightMatch(null, "beras"), []);
});

// 4
test("highlightMatch treats regex and FTS punctuation literally", () => {
  assert.deepEqual(highlightMatch("JASA (JASTIP BARANG)", "(jastip"), [
    { text: "JASA ", match: false },
    { text: "(JASTIP", match: true },
    { text: " BARANG)", match: false },
  ]);
  assert.deepEqual(highlightMatch('KUALITAS 77" A+B', '77" a+b'), [
    { text: "KUALITAS ", match: false },
    { text: '77"', match: true },
    { text: " ", match: false },
    { text: "A+B", match: true },
  ]);
  assert.doesNotThrow(() => highlightMatch("X", "[*\\"));
});

// 5
test("highlightMatch also marks the normalized 7-digit code for a dotted or spaced code query", () => {
  assert.deepEqual(highlightMatch("0111001", "01.11.001"), [
    { text: "0111001", match: true },
  ]);
  assert.deepEqual(highlightMatch("0111001", "011 1001"), [
    { text: "0111001", match: true },
  ]);
  assert.deepEqual(highlightMatch("0111001", "0111"), [
    { text: "0111", match: true },
    { text: "001", match: false },
  ]);
  assert.deepEqual(highlightMatch("KUALITAS 77", "77"), [
    { text: "KUALITAS ", match: false },
    { text: "77", match: true },
  ]);
});

// 6
test("highlightMatch segments always concatenate back to the original text", () => {
  const cases = [
    ["BERAS LOKAL", "lok ber"],
    ["İSTANBUL KOTA", "kota"],
    ["A&B <C>", "<c>"],
    ["", "x"],
    ["AAAA", "aa"],
  ];
  for (const [text, query] of cases) {
    assert.equal(joined(highlightMatch(text, query)), text, `${text} / ${query}`);
  }
});

// 7
test("highlightMatch keeps offsets right when lowercasing changes length and merges adjacent matches", () => {
  assert.deepEqual(highlightMatch("İSTANBUL KOTA", "kota"), [
    { text: "İSTANBUL ", match: false },
    { text: "KOTA", match: true },
  ]);
  assert.deepEqual(highlightMatch("AAAA", "aa"), [{ text: "AAAA", match: true }]);
});

// 8
test("highlightMatch returns markup-like text unchanged, and highlight.js stays DOM-free", () => {
  assert.deepEqual(highlightMatch("<img src=x onerror=alert(1)> BERAS", "beras"), [
    { text: "<img src=x onerror=alert(1)> ", match: false },
    { text: "BERAS", match: true },
  ]);
  const src = fs.readFileSync(path.join(ROOT, "src/features/search/domain/highlight.ts"), "utf8");
  assert.doesNotMatch(src, /\b(?:document|window)\b|\blocalStorage\b|\binnerHTML\b/);
  const imports = [...src.matchAll(/^\s*import\s[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["../../../services/db/db-queries.ts"]);
});
