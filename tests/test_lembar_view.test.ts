import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createMemoryBackend, createFallbackBackend, createRtStore, normalizeRt } from "../src/features/lembar/data/rt-store.ts";
import { applyDismissed, evaluate, summarize, validateRuleSet } from "../src/features/lembar/domain/rules.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

test("pages/lembar/dokumen-s.js dan tests/browser/lembar_check.html dihapus; folder pages/ bersih", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "pages/lembar/dokumen-s.js")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "tests/browser/lembar_check.html")), false);
  const pagesDir = path.join(ROOT, "pages");
  if (fs.existsSync(pagesDir)) {
    const remaining = fs
      .readdirSync(pagesDir, { recursive: true })
      .map((f) => String(f).replaceAll("\\", "/"))
      .filter((f) => /\.(js|ts|tsx|jsx|html)$/i.test(f));
    assert.deepEqual(remaining, []);
  }
});

test("native-select.tsx terpasang dengan tinggi >= 44 px dan ikon ChevronDownIcon dari lucide-react", () => {
  const selectPath = path.join(ROOT, "src/components/ui/native-select.tsx");
  assert.equal(fs.existsSync(selectPath), true);
  const src = fs.readFileSync(selectPath, "utf8");
  assert.match(src, /from ["']lucide-react["']/);
  assert.match(src, /\bChevronDownIcon\b/);
  // Hanya kelas dasar <select>: utilitas berawalan varian (data-[size=sm]:h-11) tidak dihitung.
  const selectTag = src.slice(src.indexOf("<select"), src.indexOf("<ChevronDownIcon"));
  const baseClasses = (selectTag.match(/className="([^"]*)"/)?.[1] ?? "").split(/\s+/);
  assert.ok(baseClasses.includes("h-11"), "kelas dasar select tanpa h-11");
  assert.ok(baseClasses.includes("min-h-11"), "kelas dasar select tanpa min-h-11");
});

test("berkas fitur lembar (src/features/lembar/) ada, bebas innerHTML/CDN/space-x-y, dan menjaga hook data-role", () => {
  const requiredFiles = [
    "src/features/lembar/index.ts",
    "src/features/lembar/ui/KeteranganArt.tsx",
    "src/features/lembar/ui/Ringkasan.tsx",
    "src/features/lembar/ui/FindingBadges.tsx",
    "src/features/lembar/ui/Cadangan.tsx",
    "src/features/lembar/ui/ArtTable.tsx",
    "src/features/lembar/ui/SaveStatus.tsx",
    "src/features/lembar/ui/PeriodeDashboard.tsx",
    "src/features/lembar/ui/LembarProvider.tsx",
  ];
  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `hilang: ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, "src/components/common/SplitNav.tsx")), true, "hilang: SplitNav.tsx");

  const lembarFiles = fs
    .readdirSync(path.join(ROOT, "src/features/lembar"), { recursive: true })
    .map((f) => String(f).replaceAll("\\", "/"))
    .filter((f) => /\.[jt]sx?$/.test(f));
  for (const rel of lembarFiles) {
    const src = fs.readFileSync(path.join(ROOT, "src/features/lembar", rel), "utf8");
    assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/, rel);
    assert.doesNotMatch(src, /https?:\/\/|space-[xy]-/, rel);
  }

  const combinedUi = [
    "src/features/lembar/ui/KeteranganArt.tsx",
    "src/features/lembar/ui/Cadangan.tsx",
    "src/features/lembar/ui/ArtTable.tsx",
    "src/features/lembar/ui/SaveStatus.tsx",
    "src/features/lembar/ui/PeriodeDashboard.tsx",
    "src/features/lembar/ui/TambahRutaDialog.tsx",
    "src/features/lembar/ui/LembarProvider.tsx",
    "src/components/common/SplitNav.tsx",
    "src/app/AppDrawer.tsx",
  ]
    .map((rel) => fs.readFileSync(path.join(ROOT, rel), "utf8"))
    .join("\n");

  for (const role of [
    "s-store-status",
    "s-fail-download",
    "s-fail-copy",
    "s-fail-retry",
    "s-fail-note",
    "dash-triwulan",
    "nav-ruta-nomor",
    "nav-ruta-add",
    "nav-ruta-list",
    "nav-ruta",
    "nav-cadangan",
    "s-export",
    "s-import",
    "s-detail",
    "s-rt-title",
    "s-summary",
    "s-rules-error",
    "s-art-list",
    "s-art-row",
    "s-art-add",
    "s-art-remove",
    "s-cell-",
    "s-rekap",
    "s-rekap-item",
    "s-findings",
    "s-finding",
    "s-finding-dismiss",
  ]) {
    assert.ok(combinedUi.includes(role), `data-role tidak ditemukan: ${role}`);
  }
  assert.match(combinedUi, /beforeunload/);
});

test("App.tsx mengimpor halaman RUTA dari @/features/lembar dan menyediakan window.__lembar", () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "src/app/App.tsx"), "utf8");
  assert.match(appSrc, /from ["']@\/features\/lembar["']/);
  assert.match(appSrc, /<KeteranganArt\b/);
  assert.match(appSrc, /<PeriodeDashboard\b/);
  assert.match(appSrc, /<Ringkasan\b/);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/lembar/ui/DokumenS.tsx")), false);
  assert.match(appSrc, /window\.__lembar\s*=/);
  assert.match(appSrc, /window\.__search\s*=/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "src/app/AppDrawer.tsx"), "utf8"), /nav-periode/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "src/features/lembar/ui/KeteranganArt.tsx"), "utf8"), /s-triwulan/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "src/features/lembar/ui/LembarProvider.tsx"), "utf8"), /spkrt-periode/);
});

test("T-077 putaran 2: dialog Tambah RUTA dipakai bersama, toast status, judul halaman, Scan Dokumen", () => {
  const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
  for (const rel of ["src/app/AppDrawer.tsx", "src/features/lembar/ui/PeriodeDashboard.tsx"]) {
    assert.match(read(rel), /<TambahRutaDialog\b/, rel);
  }
  assert.doesNotMatch(read("src/app/AppDrawer.tsx"), /nav-ruta-dialog/);
  assert.match(read("src/features/lembar/ui/SaveStatus.tsx"), /s-store-close/);
  assert.match(read("src/app/App.tsx"), /dokumen-scan/);
  assert.match(read("src/app/App.tsx"), /app-header-bar/);
});

test("T-090: komponen tooltip terpasang berlatar primary dan teks kolom ART disimpan di art-model", () => {
  const tooltip = fs.readFileSync(path.join(ROOT, "src/components/ui/tooltip.tsx"), "utf8");
  assert.match(tooltip, /bg-primary/);
  assert.match(tooltip, /text-primary-foreground/);
  assert.match(fs.readFileSync(path.join(ROOT, "src/features/lembar/domain/art-model.ts"), "utf8"), /ART_COLUMN_LABELS/);
});

test("kompatibilitas RT format lama T-038: terbaca utuh beserta dicek dan dipulihkan oleh heal", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  const legacyIdbDoc = {
    id: "2027-T2-09",
    tahun: 2027,
    triwulan: 2,
    nomorRt: "09",
    art: [
      { k3: 1, k4: 1, k5: 30, k6: 2, k7: 1, k8: null, k9: null, k10: null, k11: null, k12: 2, k13: null, k14: null, k15: null },
      { k3: 2, k4: 2, k5: 10, k6: 1, k7: 2, k8: 4, k9: 3, k10: 1, k11: 1, k12: 2, k13: null, k14: null, k15: null },
    ],
    dicek: ["S4-JENJANG-UMUR#1"],
    dibuat: "2026-12-18T10:00:00.000Z",
    diubah: "2026-12-18T10:05:00.000Z",
  };
  const legacyLsDoc = {
    id: "2027-T2-10",
    tahun: 2027,
    triwulan: 2,
    nomorRt: "10",
    art: [{ k3: 1, k4: 1, k5: 25, k6: 2, k7: 1, k12: 2 }],
    dicek: [],
    dibuat: "2026-12-18T10:00:00.000Z",
    diubah: "2026-12-18T10:06:00.000Z",
  };
  await primary.put(legacyIdbDoc);
  await secondary.put(legacyLsDoc);

  const backend = createFallbackBackend(primary, secondary);
  assert.equal(await backend.heal(), 1);
  assert.equal((await secondary.getAll()).length, 0);

  const store = createRtStore(backend);
  const rts = await store.list({ tahun: 2027, triwulan: 2 });
  assert.equal(rts.length, 2);
  assert.equal(rts[0].id, "2027-T2-09");
  assert.deepEqual(rts[0].dicek, ["S4-JENJANG-UMUR#1"]);

  const rawRules = JSON.parse(fs.readFileSync(path.join(ROOT, "public/rules/blok-iv1.json"), "utf8"));
  const ruleSet = validateRuleSet(rawRules);
  const findings = applyDismissed(evaluate(ruleSet, normalizeRt(rts[0])), rts[0].dicek);
  assert.deepEqual(summarize(findings), { error: 0, warning: 0 });
});
