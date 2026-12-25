import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { formatPageBadge } from "../src/lib/format.ts";
import { badgeView } from "../src/lib/badge.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const lk = (row: Parameters<typeof formatPageBadge>[0]) => badgeView(formatPageBadge(row, "lk"));

// 1
test("badgeView memetakan empat status halaman ke varian shadcn/ui Badge dan teks terlihat (D-020, D-073)", () => {
  assert.deepEqual(lk({ hal_lk_min: 2, hal_lk_max: 2, method_lk: "exact" }), {
    variant: "success",
    text: "Pasti",
    detail: "Hal. 2",
  });
  assert.deepEqual(lk({ hal_lk_min: 10, hal_lk_max: 32, method_lk: "fallback_kelas" }), {
    variant: "warning",
    text: "Rentang Kelas",
    detail: "Perkiraan Hal. 10–32",
  });
  assert.deepEqual(lk({ hal_lk_min: 5, hal_lk_max: 19, method_lk: "derived" }), {
    variant: "secondary",
    text: "Rentang Kategori",
    detail: "Rentang Hal. 5–19",
  });
  assert.deepEqual(lk({ hal_lk_min: null, hal_lk_max: null, method_lk: "none" }), {
    variant: "outline",
    text: "Tidak tercetak",
    detail: "",
  });
});

// 2
test("berkas fitur pencarian (src/features/search/) bebas innerHTML dan CDN eksternal; search.js lama terhapus", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "pages/search/search.js")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "tests/browser/search_check.html")), false);
  const searchFiles = fs
    .readdirSync(path.join(ROOT, "src/features/search"), { recursive: true })
    .map((f) => String(f).replaceAll("\\", "/"))
    .filter((f) => /\.[jt]sx?$/.test(f));
  assert.ok(searchFiles.includes("index.ts"));
  for (const rel of searchFiles) {
    const src = fs.readFileSync(path.join(ROOT, "src/features/search", rel), "utf8");
    assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/, rel);
    assert.doesNotMatch(src, /https?:\/\/|space-[xy]-/, rel);
  }
});
