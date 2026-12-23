import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { formatPageBadge } from "../src/lib/format.ts";
import { badgeView } from "../src/lib/badge.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const lk = (row: Parameters<typeof formatPageBadge>[0]) => badgeView(formatPageBadge(row, "lk"));

// 1
test("badgeView maps the four page kinds to DaisyUI classes and visible text (D-020 butir 7)", () => {
  assert.deepEqual(lk({ hal_lk_min: 2, hal_lk_max: 2, method_lk: "exact" }), {
    className: "badge-success",
    text: "Pasti",
    detail: "Hal. 2",
  });
  assert.deepEqual(lk({ hal_lk_min: 10, hal_lk_max: 32, method_lk: "fallback_kelas" }), {
    className: "badge-warning",
    text: "Rentang Kelas",
    detail: "Perkiraan Hal. 10–32",
  });
  assert.deepEqual(lk({ hal_lk_min: 5, hal_lk_max: 19, method_lk: "derived" }), {
    className: "badge-ghost",
    text: "Rentang Kategori",
    detail: "Rentang Hal. 5–19",
  });
  assert.deepEqual(lk({ hal_lk_min: null, hal_lk_max: null, method_lk: "none" }), {
    className: "badge-ghost",
    text: "Tidak tercetak",
    detail: "",
  });
});

// 2
test("search.js loads in Node without a DOM and re-exports the controller", async () => {
  const view = await import("../pages/search/search.js");
  const controller = await import("../src/features/search/domain/controller.ts");
  assert.equal(typeof view.mountSearchPage, "function");
  assert.equal(view.createSearchController, controller.createSearchController);
});

// 3
test("search.js builds no markup from data and css/app.css is light-only with the corporate theme", () => {
  const src = fs.readFileSync(path.join(ROOT, "pages/search/search.js"), "utf8");
  assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/);
  const css = fs.readFileSync(path.join(ROOT, "css/app.css"), "utf8");
  assert.match(css, /color-scheme\s*:\s*light/);
  assert.match(css, /\[data-theme=["']?corporate["']?\]/);
  assert.doesNotMatch(css, /prefers-color-scheme\s*:\s*dark/);
  assert.doesNotMatch(css, /\[data-theme=["']?(?!corporate)\w+/);
  assert.doesNotMatch(css, /theme-controller|@font-face/);
});
