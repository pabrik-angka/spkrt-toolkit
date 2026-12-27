import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createSearchController } from "../src/features/search/domain/controller.ts";
import type { CommodityCard, ControllerDeps, KualitasResult } from "../src/features/search/domain/types.ts";
import type { HierarchyData, HierarchyNode } from "../src/services/sync/sync.ts";

type Impl = {
  open: () => Promise<unknown>;
  sync: () => Promise<unknown>;
  searchCandidates: (term: string, limit: number) => Promise<unknown>;
  listByKelas: (kl: string) => Promise<unknown>;
  getKualitas: (id: number) => Promise<unknown>;
};
type FakeOptions = {
  hierarchy?: HierarchyData | (() => HierarchyData);
  open?: Impl["open"];
  sync?: Impl["sync"];
};

const ROOT = path.resolve(import.meta.dirname, "..");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function deferred() {
  let resolve!: (value?: unknown) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const node = (kode: string, level: string, extra: object = {}, children: HierarchyNode[] = []): HierarchyNode => ({
  kode,
  kode_kom: kode.padEnd(7, "0"),
  nama: `N${kode}`,
  level,
  hal_lk_min: null,
  hal_lk_max: null,
  method_lk: "none",
  hal_s_min: null,
  hal_s_max: null,
  method_s: "none",
  children,
  ...extra,
});

const doc: HierarchyData = {
  excel_sha256: "sha-1",
  items: [
    node("01", "KELOMPOK", {}, [
      node("011", "SUBKELOMPOK", {}, [node("0111", "KELAS")]),
    ]),
    node("02", "KELOMPOK"),
  ],
};

const row = (id: number, kode_kom: string, nama: string, extra: object = {}) => ({
  id,
  kode_kom,
  nama,
  hal_lk_min: 2,
  hal_lk_max: 2,
  method_lk: "exact",
  hal_s_min: null,
  hal_s_max: null,
  method_s: "none",
  matchedKualitas: [],
  ...extra,
});

const kual = (
  komoditas_id: number,
  kode_kom: string,
  nama: string,
  kualitas_id: number,
  kode_kual: string,
  nama_kual: string,
  extra: object = {},
) => ({
  komoditas_id,
  kode_kom,
  nama,
  hal_lk_min: 2,
  hal_lk_max: 2,
  method_lk: "exact",
  hal_s_min: null,
  hal_s_max: null,
  method_s: "none",
  kualitas_id,
  kode_kual,
  nama_kual,
  ...extra,
});

const found = (kualitas: object[] = [], komoditas: object[] = []) => ({ kualitas, komoditas });
// Kartu tiruan: controller hanya memakai id, kode_kom, dan nama.
const card = (id: number, kode_kom: string, nama: string) => ({ id, kode_kom, nama }) as unknown as CommodityCard;

function makeFakes({ hierarchy = doc, open, sync }: FakeOptions = {}) {
  const calls: string[] = [];
  const listeners = new Set<(status: unknown) => void>();
  const impl: Impl = {
    open: open ?? (async () => ({ backend: "memory", dbSha256: "sha-1", downloaded: false })),
    sync: sync ?? (async () => ({ state: "ready", updated: false })),
    searchCandidates: async () => found(),
    listByKelas: async () => [],
    getKualitas: async () => [],
  };
  let ready = false;
  const syncManager = {
    async loadHierarchy() {
      calls.push("loadHierarchy");
      return { data: typeof hierarchy === "function" ? hierarchy() : hierarchy, source: "cache" };
    },
    async openDatabase() {
      calls.push("openDatabase");
      const result = await impl.open();
      ready = true;
      return result;
    },
    async syncDatabase() {
      calls.push("syncDatabase");
      return impl.sync();
    },
    getStatus: () => ({ state: "idle", progress: null, error: null }),
    subscribe(listener: (status: unknown) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const dbClient = {
    isReady: () => ready,
    async searchCandidates(term: string, limit: number) {
      calls.push(`searchCandidates:${term}:${limit}`);
      return impl.searchCandidates(term, limit);
    },
    async listByKelas(kl: string) {
      calls.push(`listByKelas:${kl}`);
      return impl.listByKelas(kl);
    },
    async getKualitas(id: number) {
      calls.push(`getKualitas:${id}`);
      return impl.getKualitas(id);
    },
  };
  return { syncManager, dbClient, impl, calls, emitStatus: (s: unknown) => listeners.forEach((l) => l(s)) };
}

const ctrlOf = (f: ReturnType<typeof makeFakes>, extra: { resultLimit?: number; fetchLimit?: number } = {}) =>
  createSearchController({
    syncManager: f.syncManager as unknown as ControllerDeps["syncManager"],
    dbClient: f.dbClient as unknown as ControllerDeps["dbClient"],
    ...extra,
  });

// 1
test("bootstrap shows the roots without waiting for the database", async () => {
  const gate = deferred();
  const f = makeFakes({ open: () => gate.promise });
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  const s = ctrl.getState();
  assert.equal(s.hierarchyState, "ready");
  assert.deepEqual(s.nodes.map((n) => n.kode), ["01", "02"]);
  assert.equal(s.dbReady, false);
  assert.deepEqual(f.calls, ["loadHierarchy", "openDatabase"]);
  gate.resolve({});
});

// 2
test("syncDatabase starts in the background only after openDatabase and never blocks searching", async () => {
  const gateOpen = deferred();
  const gateSync = deferred();
  const f = makeFakes({ open: () => gateOpen.promise, sync: () => gateSync.promise });
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  assert.ok(!f.calls.includes("syncDatabase"));
  gateOpen.resolve({});
  await tick();
  assert.deepEqual(f.calls, ["loadHierarchy", "openDatabase", "syncDatabase"]);
  assert.equal(ctrl.getState().dbReady, true);
  f.impl.searchCandidates = async () => found([], [row(1, "0111001", "BERAS")]);
  await ctrl.searchQuery("beras");
  assert.ok(f.calls.includes("searchCandidates:beras:1000"));
  assert.equal(ctrl.getState().results.length, 1);
  gateSync.resolve({ state: "ready", updated: false });
});

// 3
test("a failed first open sets dbError, keeps browsing, and retryDatabase reopens and re-runs the query", async () => {
  let attempts = 0;
  const f = makeFakes({
    open: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("unduhan macet");
      return {};
    },
  });
  f.impl.searchCandidates = async () => found([], [row(1, "0111001", "BERAS")]);
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await tick();
  assert.equal(ctrl.getState().dbError, "unduhan macet");
  assert.equal(ctrl.getState().nodes.length, 2);
  await ctrl.searchQuery("beras");
  assert.equal(ctrl.getState().searchState, "error");
  assert.match(ctrl.getState().searchError!, /unduhan macet/);
  await ctrl.retryDatabase();
  const s = ctrl.getState();
  assert.equal(s.dbError, null);
  assert.equal(s.searchState, "ready");
  assert.equal(s.results.length, 1);
  assert.equal(f.calls.filter((c) => c === "openDatabase").length, 2);
});

// 4
test("selectHierarchy walks KELOMPOK and SUBKELOMPOK from the hierarchy alone and sets breadcrumbs", async () => {
  const gate = deferred();
  const f = makeFakes({ open: () => gate.promise });
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.selectHierarchy("01");
  assert.deepEqual(ctrl.getState().nodes.map((n) => n.kode), ["011"]);
  assert.deepEqual(ctrl.getState().breadcrumbs.map((n) => n.kode), ["01"]);
  assert.equal(ctrl.getState().currentKode, "01");
  await ctrl.selectHierarchy(null);
  assert.deepEqual(ctrl.getState().nodes.map((n) => n.kode), ["01", "02"]);
  assert.deepEqual(ctrl.getState().breadcrumbs, []);
  assert.ok(f.calls.every((c) => !c.startsWith("listByKelas")));
  gate.resolve({});
});

// 5
test("selecting a KELAS waits for the database, then lists its komoditas as cards", async () => {
  const gate = deferred();
  const f = makeFakes({ open: () => gate.promise });
  f.impl.listByKelas = async () => [
    row(10, "0111001", "BERAS LOKAL"),
    row(11, "0111002", "BERAS IMPOR", { hal_lk_min: null, hal_lk_max: null, method_lk: "none" }),
  ];
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  const pending = ctrl.selectHierarchy("0111");
  await tick();
  assert.equal(ctrl.getState().komoditasState, "loading");
  assert.deepEqual(ctrl.getState().breadcrumbs.map((n) => n.kode), ["01", "011", "0111"]);
  assert.ok(!f.calls.includes("listByKelas:0111"));
  gate.resolve({});
  await pending;
  const s = ctrl.getState();
  assert.equal(s.komoditasState, "ready");
  assert.deepEqual(s.komoditasItems.map((c) => c.kode_kom), ["0111001", "0111002"]);
  assert.equal(s.komoditasItems[0].id, 10);
  assert.equal(s.komoditasItems[0].lk.badge, "exact");
  assert.equal(s.komoditasItems[1].lk.isEmpty, true);
  assert.deepEqual(s.nodes, []);
});

// 6
test("selectHierarchy ignores an unknown or stale kode and keeps the current view", async () => {
  const f = makeFakes();
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.selectHierarchy("01");
  const before = ctrl.getState().nodes;
  await ctrl.selectHierarchy("9999");
  assert.equal(ctrl.getState().currentKode, "01");
  assert.deepEqual(ctrl.getState().nodes, before);
});

// 7
test("a blank query returns to browsing, clears results, and does not query again", async () => {
  const f = makeFakes();
  f.impl.searchCandidates = async () => found([], [row(1, "0111001", "BERAS")]);
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.searchQuery("beras");
  assert.equal(ctrl.getState().results.length, 1);
  await ctrl.searchQuery("   ");
  const s = ctrl.getState();
  assert.equal(s.query, "");
  assert.equal(s.searchState, "idle");
  assert.deepEqual(s.results, []);
  assert.equal(s.resultsTruncated, false);
  assert.equal(f.calls.filter((c) => c.startsWith("searchCandidates:")).length, 1);
});

// 8
test("searchQuery waits for the database, sends the trimmed term and fetchLimit, ranks kualitas before komoditas, and flags truncation", async () => {
  const gate = deferred();
  const f = makeFakes({ open: () => gate.promise });
  f.impl.searchCandidates = async () =>
    found(
      [
        kual(10, "0117171", "TEMPE", 1, "17", "MURNI MALANG"),
        kual(10, "0117171", "TEMPE", 2, "28", "TEMPE MURNI"),
      ],
      [row(11, "0117172", "TEMPE MURNI LAIN")],
    );
  const ctrl = ctrlOf(f, { resultLimit: 2, fetchLimit: 10 });
  await ctrl.bootstrap();
  const pending = ctrl.searchQuery("  tempe murni  ");
  await tick();
  assert.equal(ctrl.getState().searchState, "loading");
  assert.equal(ctrl.getState().query, "tempe murni");
  assert.ok(!f.calls.some((c) => c.startsWith("searchCandidates:")));
  gate.resolve({});
  await pending;
  assert.ok(f.calls.includes("searchCandidates:tempe murni:10"));
  const s = ctrl.getState();
  assert.equal(s.searchState, "ready");
  assert.deepEqual(s.results.map((r) => r.type), ["kualitas", "kualitas"]);
  assert.deepEqual(s.results.map((r) => (r as KualitasResult).kodeLengkap), ["0117171028", "0117171017"]);
  assert.equal(s.results[0].lk.badge, "exact");
  assert.equal(s.resultsTruncated, true);

  f.impl.searchCandidates = async () =>
    found(
      [kual(10, "0117171", "TEMPE", 2, "28", "TEMPE MURNI")],
      [row(11, "0117172", "TEMPE KEDELAI")],
    );
  const ctrlAll = ctrlOf(f, { resultLimit: 5, fetchLimit: 10 });
  await ctrlAll.bootstrap();
  await ctrlAll.searchQuery("tempe");
  const all = ctrlAll.getState();
  assert.deepEqual(all.results.map((r) => r.type), ["kualitas", "komoditas"]);
  assert.equal((all.results[0] as KualitasResult).kodeLengkap, "0117171028");
  assert.equal(all.results[1].kode_kom, "0117172");
  assert.equal(all.resultsTruncated, false);
});

// 9
test("the latest searchQuery wins, and a blank query discards an in-flight response", async () => {
  const slow = deferred();
  const f = makeFakes();
  f.impl.searchCandidates = (term) =>
    term === "ber" ? slow.promise : Promise.resolve(found([], [row(2, "0111001", "BERAS")]));
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  const first = ctrl.searchQuery("ber");
  await tick();
  await ctrl.searchQuery("beras");
  slow.resolve(found([], [row(1, "0211001", "BERBAGAI")]));
  await first;
  assert.equal(ctrl.getState().query, "beras");
  assert.deepEqual(ctrl.getState().results.map((r) => r.kode_kom), ["0111001"]);
  assert.equal(ctrl.getState().searchState, "ready");

  const slow2 = deferred();
  f.impl.searchCandidates = () => slow2.promise;
  const third = ctrl.searchQuery("kopi");
  await tick();
  await ctrl.searchQuery("");
  slow2.resolve(found([], [row(9, "0311001", "KOPI")]));
  await third;
  assert.deepEqual(ctrl.getState().results, []);
  assert.equal(ctrl.getState().searchState, "idle");
});

// 10
test("a failing search sets searchError and the next query recovers", async () => {
  const f = makeFakes();
  f.impl.searchCandidates = async (term) => {
    if (term === "(") throw new Error("fts5: syntax error");
    return found([], [row(1, "0111001", "BERAS")]);
  };
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.searchQuery("(");
  assert.equal(ctrl.getState().searchState, "error");
  assert.match(ctrl.getState().searchError!, /syntax error/);
  assert.deepEqual(ctrl.getState().results, []);
  await ctrl.searchQuery("beras");
  assert.equal(ctrl.getState().searchState, "ready");
  assert.equal(ctrl.getState().searchError, null);
});

// 11
test("openKualitas loads once per komoditas, ignores a stale response, and closeKualitas clears the detail", async () => {
  const slowA = deferred();
  const f = makeFakes();
  f.impl.getKualitas = (id) =>
    id === 10 ? slowA.promise : Promise.resolve([{ id: 7, kode_kual: "01", nama_kual: "LOKAL" }]);
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  const a = ctrl.openKualitas(card(10, "0111001", "BERAS LOKAL"));
  await tick();
  assert.equal(ctrl.getState().detail!.state, "loading");
  await ctrl.openKualitas(card(11, "0111002", "BERAS IMPOR"));
  slowA.resolve([{ id: 99, kode_kual: "99", nama_kual: "TERLAMBAT" }]);
  await a;
  const detail = ctrl.getState().detail!;
  assert.equal(detail.item.id, 11);
  assert.deepEqual(detail.kualitas.map((k) => k.nama_kual), ["LOKAL"]);
  ctrl.closeKualitas();
  assert.equal(ctrl.getState().detail, null);
  await ctrl.openKualitas(card(11, "0111002", "BERAS IMPOR"));
  assert.equal(ctrl.getState().detail!.state, "ready");
  assert.equal(f.calls.filter((c) => c === "getKualitas:11").length, 1);
});

// 12
test("openKualitas reports a komoditas without variations as ready-and-empty and a failure as error", async () => {
  const f = makeFakes();
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.openKualitas(card(12, "0111003", "BERAS KETAN"));
  assert.equal(ctrl.getState().detail!.state, "ready");
  assert.deepEqual(ctrl.getState().detail!.kualitas, []);
  f.impl.getKualitas = async () => {
    throw new Error("DB ditutup");
  };
  await ctrl.openKualitas(card(13, "0111004", "BERAS HITAM"));
  assert.equal(ctrl.getState().detail!.state, "error");
  assert.match(ctrl.getState().detail!.error!, /DB ditutup/);
});

// 13
test("a hierarchy load failure sets hierarchyError, searching still works, and retryHierarchy recovers", async () => {
  let fail = true;
  const f = makeFakes({
    hierarchy: () => {
      if (fail) throw new Error("Failed to fetch");
      return doc;
    },
  });
  f.impl.searchCandidates = async () => found([], [row(1, "0111001", "BERAS")]);
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  assert.equal(ctrl.getState().hierarchyState, "error");
  assert.match(ctrl.getState().hierarchyError!, /Failed to fetch/);
  assert.deepEqual(ctrl.getState().nodes, []);
  await ctrl.searchQuery("beras");
  assert.equal(ctrl.getState().results.length, 1);
  fail = false;
  await ctrl.retryHierarchy();
  assert.equal(ctrl.getState().hierarchyState, "ready");
  assert.equal(ctrl.getState().hierarchyError, null);
  assert.equal(ctrl.getState().nodes.length, 2);
});

// 14
test("sync status and progress are mirrored into state until destroy", async () => {
  const f = makeFakes();
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  f.emitStatus({ state: "downloading", progress: { loaded: 10, total: 100 }, error: null });
  assert.equal(ctrl.getState().sync.state, "downloading");
  assert.deepEqual(ctrl.getState().sync.progress, { loaded: 10, total: 100 });
  ctrl.destroy();
  f.emitStatus({ state: "ready", progress: null, error: null });
  assert.equal(ctrl.getState().sync.state, "downloading");
});

// 15
test("after a database update the hierarchy is reloaded and the current view is kept", async () => {
  let version = 1;
  const gate = deferred();
  const f = makeFakes({
    hierarchy: () =>
      version === 1 ? doc : { ...doc, items: [...doc.items, node("03", "KELOMPOK")] },
    sync: async () => {
      await gate.promise;
      version = 2;
      return { state: "ready", updated: true };
    },
  });
  const ctrl = ctrlOf(f);
  await ctrl.bootstrap();
  await ctrl.selectHierarchy("01");
  gate.resolve();
  await tick();
  await tick();
  assert.equal(f.calls.filter((c) => c === "loadHierarchy").length, 2);
  assert.equal(ctrl.getState().currentKode, "01");
  await ctrl.selectHierarchy(null);
  assert.deepEqual(ctrl.getState().nodes.map((n) => n.kode), ["01", "02", "03"]);
});

// 17: StrictMode menjalankan effect, cleanup, lalu effect lagi pada controller yang sama.
test("bootstrap after destroy restarts the controller and emits to new listeners", async () => {
  const f = makeFakes();
  const ctrl = ctrlOf(f);
  const first = ctrl.bootstrap();
  ctrl.destroy();
  const seen: boolean[] = [];
  ctrl.subscribe((s) => seen.push(s.dbReady));
  const second = ctrl.bootstrap();
  await Promise.all([first, second]);
  await tick();
  assert.ok(seen.length > 0);
  assert.equal(seen.at(-1), true);
});

// 18
test("destroy without a new bootstrap emits nothing to listeners", async () => {
  const gate = deferred();
  const f = makeFakes({ open: () => gate.promise });
  const ctrl = ctrlOf(f);
  const first = ctrl.bootstrap();
  ctrl.destroy();
  let emits = 0;
  ctrl.subscribe(() => (emits += 1));
  gate.resolve({});
  await first;
  await tick();
  f.emitStatus({ state: "ready", progress: null, error: null });
  assert.equal(emits, 0);
});

// 16
test("controller.js stays free of DOM, storage, and network APIs and imports only drilldown, format, and rank", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/features/search/domain/controller.ts"), "utf8");
  assert.doesNotMatch(src, /\b(?:document|window)\b|\blocalStorage\b|\bfetch\(/);
  const imports = [...src.matchAll(/^\s*import\s[^;]*from\s+"([^"]+)"/gm)].map((m) => m[1]).sort();
  // types.ts hanya `import type` (hilang saat dijalankan), jadi controller tetap murni.
  assert.deepEqual(imports, ["../../../lib/format.ts", "./drilldown.ts", "./rank.ts", "./types.ts"]);
});
