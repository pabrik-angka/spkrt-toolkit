import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  formatCommodityCard,
  formatKodeKual,
  formatPageBadge,
} from "../src/lib/format.ts";
import { createHierarchyNavigator } from "../src/features/search/domain/drilldown.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

type TreeNode = { kode: string; kode_kom: string; nama: string; level: string; children: TreeNode[] };
type NavNode = NonNullable<ReturnType<ReturnType<typeof createHierarchyNavigator>["getNode"]>>;

const node = (kode: string, level: string, children: TreeNode[] = []): TreeNode => ({
  kode,
  kode_kom: kode.padEnd(7, "0"),
  nama: `N${kode}`,
  level,
  children,
});

const sampleDoc = {
  items: [
    node("01", "KELOMPOK", [
      node("011", "SUBKELOMPOK", [node("0111", "KELAS")]),
    ]),
  ],
};

// 1
test("formatPageBadge distinguishes exact, fallback_kelas, derived, and none", () => {
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 2, hal_lk_max: 2, method_lk: "exact" }, "lk"),
    { label: "Hal. 2", badge: "exact", badgeText: "Pasti", isRange: false, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 10, hal_lk_max: 32, method_lk: "fallback_kelas" }, "lk"),
    { label: "Perkiraan Hal. 10–32", badge: "fallback_kelas", badgeText: "Rentang Kelas", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_s_min: 5, hal_s_max: 19, method_s: "derived" }, "s"),
    { label: "Rentang Hal. 5–19", badge: "derived", badgeText: "Rentang Kategori", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: null, hal_lk_max: null, method_lk: "none" }, "lk"),
    { label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true },
  );
});

// 2
test("formatPageBadge shows adjacent exact pages as a range and a one-page fallback without range", () => {
  assert.deepEqual(
    formatPageBadge({ hal_s_min: 3, hal_s_max: 4, method_s: "exact" }, "s"),
    { label: "Hal. 3–4", badge: "exact", badgeText: "Pasti", isRange: true, isEmpty: false },
  );
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: 10, hal_lk_max: 10, method_lk: "fallback_kelas" }, "lk"),
    { label: "Perkiraan Hal. 10", badge: "fallback_kelas", badgeText: "Rentang Kelas", isRange: false, isEmpty: false },
  );
});

// 3
test("formatPageBadge treats missing pages as none even when method claims otherwise", () => {
  const none = { label: "Tidak tercetak", badge: "none", badgeText: "Kosong", isRange: false, isEmpty: true };
  assert.deepEqual(
    formatPageBadge({ hal_lk_min: null, hal_lk_max: null, method_lk: "exact" }, "lk"),
    none,
  );
  assert.deepEqual(formatPageBadge({}, "s"), none);
});

// 4
test("formatPageBadge rejects an unknown side and an unknown method with pages", () => {
  assert.throws(
    () => formatPageBadge({ hal_lk_min: 1, hal_lk_max: 1, method_lk: "exact" }, "x" as "lk"),
    /side/i,
  );
  assert.throws(
    () => formatPageBadge({ hal_lk_min: 1, hal_lk_max: 1, method_lk: "manual" }, "lk"),
    /method/i,
  );
});

// 5
test("formatCommodityCard flags hasAnyPage false when both LK and S are none", () => {
  const card = formatCommodityCard({
    id: 7, kode_kom: "0139001", nama: "ARAK", level: "KOMODITAS",
    hal_lk_min: null, hal_lk_max: null, method_lk: "none",
    hal_s_min: null, hal_s_max: null, method_s: "none",
  });
  assert.equal(card.hasAnyPage, false);
  assert.equal(card.lk.isEmpty, true);
  assert.equal(card.s.isEmpty, true);
  assert.equal(card.id, 7);
  assert.equal(card.kode, null);
  assert.equal(card.kode_kom, "0139001");
  assert.equal(card.nama, "ARAK");
  assert.equal(card.level, "KOMODITAS");
});

// 6
test("formatCommodityCard keeps hasAnyPage true when only one questionnaire has pages", () => {
  const card = formatCommodityCard({
    id: 10, kode_kom: "0111001", nama: "BERAS LOKAL", level: "KOMODITAS",
    hal_lk_min: null, hal_lk_max: null, method_lk: "none",
    hal_s_min: 5, hal_s_max: 5, method_s: "exact",
  });
  assert.equal(card.hasAnyPage, true);
  assert.equal(card.lk.isEmpty, true);
  assert.equal(card.s.label, "Hal. 5");
});

// 7
test("formatCommodityCard accepts a hierarchy node and carries kode for drill-down", () => {
  const card = formatCommodityCard({
    kode: "01", kode_kom: "0100000", nama: "MAKANAN", level: "KELOMPOK",
    hal_lk_min: 2, hal_lk_max: 88, method_lk: "derived",
    hal_s_min: null, hal_s_max: null, method_s: "none", children: [],
  });
  assert.equal(card.kode, "01");
  assert.equal(card.id, null);
  assert.equal(card.lk.badgeText, "Rentang Kategori");
  assert.equal(card.lk.label, "Rentang Hal. 2–88");
  assert.equal(card.s.isEmpty, true);
});

// 8
test("createHierarchyNavigator resolves roots, children, and breadcrumbs", () => {
  const nav = createHierarchyNavigator(sampleDoc);
  assert.equal(nav.getRoots().length, 1);
  assert.equal(nav.getNode("011")!.nama, "N011");
  assert.equal(nav.getChildren("01")[0].kode, "011");
  assert.deepEqual(nav.getBreadcrumbs("0111").map((n) => n.kode), ["01", "011", "0111"]);
  assert.deepEqual(nav.getBreadcrumbs("01").map((n) => n.kode), ["01"]);
});

// 9
test("createHierarchyNavigator returns empty results for unknown, null, or leaf codes", () => {
  const nav = createHierarchyNavigator(sampleDoc);
  assert.equal(nav.getNode("9999"), null);
  assert.equal(nav.getNode(null), null);
  assert.deepEqual(nav.getChildren("9999"), []);
  assert.deepEqual(nav.getChildren("0111"), []);
  assert.deepEqual(nav.getBreadcrumbs("9999"), []);
  assert.deepEqual(nav.getBreadcrumbs(undefined), []);
});

// 10
test("createHierarchyNavigator keeps roots in document order and returns copies", () => {
  const nav = createHierarchyNavigator({
    items: [node("02", "KELOMPOK"), node("01", "KELOMPOK"), node("10", "KELOMPOK")],
  });
  assert.deepEqual(nav.getRoots().map((n) => n.kode), ["02", "01", "10"]);
  nav.getRoots().pop();
  assert.equal(nav.getRoots().length, 3);
});

// 11
test("real data/hierarchy.json satisfies the D-010 contract through navigator and formatter", () => {
  const doc = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "data", "hierarchy.json"), "utf8"),
  );
  const nav = createHierarchyNavigator(doc);
  const depth = { KELOMPOK: 1, SUBKELOMPOK: 2, KELAS: 3 };
  const seen = new Set();
  const visit = (n: NavNode) => {
    assert.ok(!seen.has(n.kode), `kode ganda: ${n.kode}`);
    seen.add(n.kode);
    assert.ok(n.level! in depth, `level tak dikenal: ${n.level}`);
    const trail = nav.getBreadcrumbs(n.kode);
    assert.equal(trail.length, depth[n.level as keyof typeof depth], `panjang breadcrumb ${n.kode}`);
    assert.equal(trail.at(-1), nav.getNode(n.kode));
    if (n.level === "KELAS") assert.deepEqual(nav.getChildren(n.kode), []);
    assert.ok(["derived", "none"].includes(n.method_lk as string), `method_lk ${n.kode}`);
    assert.ok(["derived", "none"].includes(n.method_s as string), `method_s ${n.kode}`);
    const card = formatCommodityCard(n);
    assert.equal(card.lk.badge, n.method_lk, `badge lk ${n.kode}`);
    assert.equal(card.s.badge, n.method_s, `badge s ${n.kode}`);
    nav.getChildren(n.kode).forEach(visit);
  };
  const roots = nav.getRoots();
  assert.ok(roots.length > 0);
  assert.ok(roots.every((n) => n.level === "KELOMPOK"));
  roots.forEach(visit);
  assert.ok(seen.size >= roots.length);
});

// 12
test("format.js and drilldown.js stay free of imports, DOM, and Node-only APIs", () => {
  for (const file of ["src/lib/format.ts", "src/features/search/domain/drilldown.ts"]) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    assert.doesNotMatch(src, /^\s*import\s/m, `${file}: tidak boleh import`);
    assert.doesNotMatch(
      src,
      /\b(?:document|window)\.|\blocalStorage\b|\brequire\(/,
      `${file}: tidak boleh memakai DOM atau API Node`,
    );
  }
});

// 13 (T-014, D-024)
test("formatKodeKual pads one- and two-digit kualitas codes to three digits", () => {
  assert.equal(formatKodeKual("5"), "005");
  assert.equal(formatKodeKual("14"), "014");
  assert.equal(formatKodeKual("0"), "000");
  assert.equal(formatKodeKual(5), "005");
});

// 14
test("formatKodeKual keeps three-digit codes unchanged and is idempotent", () => {
  assert.equal(formatKodeKual("605"), "605");
  assert.equal(formatKodeKual("005"), "005");
  assert.equal(formatKodeKual(formatKodeKual("5")), "005");
});

// 15
test("formatKodeKual trims and leaves non-numeric or longer codes unchanged", () => {
  assert.equal(formatKodeKual(" 5 "), "005");
  assert.equal(formatKodeKual("A1"), "A1");
  assert.equal(formatKodeKual("5A"), "5A");
  assert.equal(formatKodeKual("1234"), "1234");
  assert.equal(formatKodeKual("1 2"), "1 2");
});

// 16
test("formatKodeKual returns an empty string for null, undefined, and blank values", () => {
  assert.equal(formatKodeKual(null), "");
  assert.equal(formatKodeKual(undefined), "");
  assert.equal(formatKodeKual(""), "");
  assert.equal(formatKodeKual("   "), "");
});
