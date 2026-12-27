// Controller layar Cari Kode (T-009, D-020, D-021): mesin status tanpa DOM.
// Menyatukan hierarki (loadHierarchy), pembukaan DB (openDatabase), pencarian, daftar KELAS,
// variasi kualitas, dan status sync. Semua method async TIDAK PERNAH reject: galat masuk ke state.
// Tampilan ada di pages/search/search.js; modul ini diuji di Node dengan syncManager/dbClient palsu.
import { createHierarchyNavigator } from "./drilldown.ts";
import { formatCommodityCard } from "../../../lib/format.ts";
import { buildResultItems } from "./rank.ts";
import type { CommodityCard, ControllerDeps, SearchSnapshot, SearchState } from "./types.ts";

const IDLE_SYNC: Readonly<SearchState["sync"]> = Object.freeze({
  state: "idle",
  backend: null,
  dbSha256: null,
  remoteSha256: null,
  hierarchySha256: null,
  buildUtc: null,
  progress: null,
  error: null,
});

const errorMessage = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error);

const copySync = (status: SearchState["sync"]): SearchState["sync"] => ({
  ...status,
  progress: status?.progress ? { ...status.progress } : null,
});

/**
 * `resultLimit`: batas jumlah baris hasil yang ditampilkan (D-051 butir 5).
 * `fetchLimit`: batas jumlah baris per kelompok yang diambil dari DB.
 */
export function createSearchController({ syncManager, dbClient, resultLimit = 500, fetchLimit = 1000 }: ControllerDeps) {
  const state: SearchState = {
    hierarchyState: "loading",
    hierarchyError: null,
    currentKode: null,
    breadcrumbs: [],
    nodes: [],
    komoditasState: "idle",
    komoditasError: null,
    komoditasItems: [],
    query: "",
    searchState: "idle",
    searchError: null,
    results: [],
    resultsTruncated: false,
    dbError: null,
    sync: copySync(IDLE_SYNC),
    detail: null,
  };

  const listeners = new Set<(snapshot: SearchSnapshot) => void>();
  // id komoditas -> Kualitas[] (satu panggilan per id per sesi)
  const kualitasCache = new Map<number, Awaited<ReturnType<ControllerDeps["dbClient"]["getKualitas"]>>>();
  let navigator: ReturnType<typeof createHierarchyNavigator> | null = null;
  let dbOpenPromise: ReturnType<ControllerDeps["syncManager"]["openDatabase"]> | null = null;
  let openToken = 0;
  let searchToken = 0;
  let komoditasToken = 0;
  let detailToken = 0;
  let unsubscribeSync: (() => void) | null = null;
  let bootstrapPromise: Promise<void> | null = null;
  let destroyed = false;

  function getState(): SearchSnapshot {
    return { ...state, dbReady: dbClient.isReady() };
  }

  function emit() {
    if (destroyed) return;
    const snapshot = getState();
    for (const listener of [...listeners]) {
      try {
        listener(snapshot);
      } catch {
        // Pendengar yang melempar tidak boleh merusak controller.
      }
    }
  }

  // ---------- Hierarki ----------

  /** Hitung nodes + breadcrumbs untuk `kode` (null = akar) dari navigator yang aktif. */
  function computeView(kode: string | null) {
    if (!navigator) return { nodes: [], breadcrumbs: [], isKelas: false };
    if (kode === null) {
      return { nodes: navigator.getRoots().map(formatCommodityCard), breadcrumbs: [], isKelas: false };
    }
    const node = navigator.getNode(kode);
    const isKelas = node?.level === "KELAS";
    return {
      nodes: isKelas ? [] : navigator.getChildren(kode).map(formatCommodityCard),
      breadcrumbs: navigator.getBreadcrumbs(kode),
      isKelas,
    };
  }

  function applyView(kode: string | null) {
    const view = computeView(kode);
    state.currentKode = kode;
    state.nodes = view.nodes;
    state.breadcrumbs = view.breadcrumbs;
    return view;
  }

  async function loadHierarchyInto() {
    try {
      const { data } = await syncManager.loadHierarchy();
      if (destroyed) return;
      navigator = createHierarchyNavigator(data);
      state.hierarchyState = "ready";
      state.hierarchyError = null;
      applyView(state.currentKode !== null && navigator.getNode(state.currentKode) ? state.currentKode : null);
    } catch (error) {
      if (destroyed) return;
      state.hierarchyState = "error";
      state.hierarchyError = errorMessage(error);
      state.nodes = [];
      state.breadcrumbs = [];
    }
    emit();
  }

  /** Sesudah DB diperbarui: muat ulang hierarki, pertahankan tampilan bila node-nya masih ada (D-018 butir 4). */
  async function refreshHierarchyAfterUpdate() {
    let data;
    try {
      ({ data } = await syncManager.loadHierarchy());
    } catch {
      return; // hierarki lama tetap dipakai; kegagalan ini bukan galat tampilan
    }
    if (destroyed) return;
    try {
      navigator = createHierarchyNavigator(data);
      const keep =
        state.currentKode !== null && navigator.getNode(state.currentKode) ? state.currentKode : null;
      if (keep !== state.currentKode) {
        komoditasToken += 1;
        state.komoditasState = "idle";
        state.komoditasError = null;
        state.komoditasItems = [];
      }
      applyView(keep);
      state.hierarchyState = "ready";
      state.hierarchyError = null;
    } catch (error) {
      state.hierarchyState = "error";
      state.hierarchyError = errorMessage(error);
    }
    emit();
  }

  // ---------- Database ----------

  function runBackgroundSync() {
    Promise.resolve()
      .then(() => syncManager.syncDatabase(dbClient))
      .then((result) => {
        if (destroyed) return undefined;
        if (result?.updated === true && result?.state === "ready") return refreshHierarchyAfterUpdate();
        return undefined;
      })
      .catch(() => {
        // Galat sync tidak fatal: DB lokal tetap dipakai dan status tampil lewat subscribe.
      });
  }

  function startOpen(): ReturnType<ControllerDeps["syncManager"]["openDatabase"]> {
    const token = (openToken += 1);
    let promise: ReturnType<ControllerDeps["syncManager"]["openDatabase"]>;
    try {
      promise = Promise.resolve(syncManager.openDatabase(dbClient));
    } catch (error) {
      promise = Promise.reject(error);
    }
    dbOpenPromise = promise;
    // Handler ini juga menandai penolakan sebagai tertangani; pemanggil ensureDb tetap menerima galatnya.
    promise.then(
      () => {
        if (destroyed || token !== openToken) return;
        state.dbError = null;
        emit();
        runBackgroundSync();
      },
      (error) => {
        if (destroyed || token !== openToken) return;
        state.dbError = errorMessage(error);
        emit();
      },
    );
    return promise;
  }

  function ensureDb() {
    return dbOpenPromise ?? startOpen();
  }

  // ---------- Daftar KELAS ----------

  async function loadKelas(kode: string, token: number) {
    state.komoditasState = "loading";
    state.komoditasError = null;
    state.komoditasItems = [];
    emit();
    try {
      await ensureDb();
      const rows = await dbClient.listByKelas(kode);
      if (token !== komoditasToken) return;
      state.komoditasItems = rows.map(formatCommodityCard);
      state.komoditasState = "ready";
    } catch (error) {
      if (token !== komoditasToken) return;
      state.komoditasState = "error";
      state.komoditasError = errorMessage(error);
    }
    emit();
  }

  // ---------- Pencarian ----------

  async function runSearch(query: string, token: number) {
    state.searchState = "loading";
    state.searchError = null;
    state.results = [];
    state.resultsTruncated = false;
    emit();
    try {
      await ensureDb();
      const found = await dbClient.searchCandidates(query, fetchLimit);
      if (token !== searchToken) return;
      const { items, truncated } = buildResultItems(found, query, { resultLimit, fetchLimit });
      state.results = items;
      state.resultsTruncated = truncated;
      state.searchState = "ready";
    } catch (error) {
      if (token !== searchToken) return;
      state.searchState = "error";
      state.searchError = errorMessage(error);
      state.results = [];
      state.resultsTruncated = false;
    }
    emit();
  }

  // ---------- API publik ----------

  function bootstrap() {
    // Sesudah destroy (cleanup effect StrictMode), mulai ulang dari awal (D-084).
    if (destroyed) {
      destroyed = false;
      bootstrapPromise = null;
    }
    bootstrapPromise ??= (async () => {
      state.sync = copySync(syncManager.getStatus());
      unsubscribeSync = syncManager.subscribe((status) => {
        if (destroyed) return;
        state.sync = copySync(status);
        emit();
      });
      // loadHierarchy dimulai lebih dulu; DB dibuka bersamaan tanpa ditunggu (D-018, D-019 butir 4).
      const hierarchyDone = loadHierarchyInto();
      startOpen();
      await hierarchyDone;
    })();
    return bootstrapPromise;
  }

  async function retryHierarchy() {
    state.hierarchyState = "loading";
    state.hierarchyError = null;
    emit();
    await loadHierarchyInto();
  }

  async function retryDatabase() {
    state.dbError = null;
    emit();
    try {
      await startOpen();
    } catch {
      return; // dbError sudah diisi oleh handler startOpen
    }
    if (destroyed) return;
    const jobs: Promise<void>[] = [];
    if (state.query !== "") jobs.push(runSearch(state.query, (searchToken += 1)));
    if (state.komoditasState === "error" && state.currentKode !== null) {
      jobs.push(loadKelas(state.currentKode, (komoditasToken += 1)));
    }
    await Promise.all(jobs);
  }

  async function selectHierarchy(kode: string | null | undefined) {
    const target = kode ?? null;
    if (target !== null && !(navigator && navigator.getNode(target))) return; // kode tak dikenal: abaikan
    const token = (komoditasToken += 1);
    let view: ReturnType<typeof applyView>;
    try {
      view = applyView(target);
    } catch (error) {
      state.hierarchyState = "error";
      state.hierarchyError = errorMessage(error);
      emit();
      return;
    }
    if (view.isKelas) {
      await loadKelas(target as string, token);
      return;
    }
    state.komoditasState = "idle";
    state.komoditasError = null;
    state.komoditasItems = [];
    emit();
  }

  async function searchQuery(text: unknown) {
    const query = String(text ?? "").trim();
    state.query = query;
    const token = (searchToken += 1);
    if (query === "") {
      state.searchState = "idle";
      state.searchError = null;
      state.results = [];
      state.resultsTruncated = false;
      emit();
      return;
    }
    await runSearch(query, token);
  }

  async function openKualitas(card: CommodityCard | null | undefined) {
    if (!card || card.id === null || card.id === undefined) return;
    const id = card.id as number;
    const token = (detailToken += 1);
    if (kualitasCache.has(id)) {
      state.detail = { item: card, state: "ready", kualitas: kualitasCache.get(id)!, error: null };
      emit();
      return;
    }
    state.detail = { item: card, state: "loading", kualitas: [], error: null };
    emit();
    try {
      const kualitas = await dbClient.getKualitas(id);
      kualitasCache.set(id, kualitas);
      if (token !== detailToken) return;
      state.detail = { item: card, state: "ready", kualitas, error: null };
    } catch (error) {
      if (token !== detailToken) return;
      state.detail = { item: card, state: "error", kualitas: [], error: errorMessage(error) };
    }
    emit();
  }

  function closeKualitas() {
    detailToken += 1; // respons yang masih jalan tidak boleh membuka modal lagi
    if (state.detail === null) return;
    state.detail = null;
    emit();
  }

  function subscribe(listener: (snapshot: SearchSnapshot) => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function destroy() {
    destroyed = true;
    listeners.clear();
    if (unsubscribeSync) unsubscribeSync();
    unsubscribeSync = null;
  }

  return {
    bootstrap,
    retryHierarchy,
    retryDatabase,
    selectHierarchy,
    searchQuery,
    openKualitas,
    closeKualitas,
    getState,
    subscribe,
    destroy,
  };
}
