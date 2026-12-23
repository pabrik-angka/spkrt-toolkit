// Klien RPC main-thread ke src/services/db/db-worker.ts (D-004, D-016).
//
// Protokol pesan: kirim { id, type, payload }, terima { id, ok, result | error }.
//  - init   : buka DB yang sudah ada di OPFS; balasan { backend, needsBuffer, meta }.
//  - import : impor ArrayBuffer DB (hanya diminta bila init melapor needsBuffer).
//  - reload : ganti isi DB dengan ArrayBuffer baru (dipakai Sync Manager).
//  - query  : jalankan { sql, params }, balasan berupa array baris (objek).
// Buffer DB (5 MB) hanya diminta lewat bufferProvider bila benar-benar perlu,
// jadi sesi berikutnya dengan OPFS-SAHPool tidak mengunduh/menyalin ulang DB.

import {
  buildDrilldownKomoditasQuery,
  buildKomoditasDetailQuery,
  buildKomoditasSearchQuery,
  buildKualitasCandidateQuery,
  buildKualitasSearchQuery,
  buildMetaQuery,
  normalizeCodeQuery,
} from "./db-queries.ts";

const KOMODITAS_FIELDS = [
  "kode_kom",
  "nama",
  "hal_lk_min",
  "hal_lk_max",
  "method_lk",
  "hal_s_min",
  "hal_s_max",
  "method_s",
];

const NOT_READY = "DB belum siap: panggil init() dulu";

// Kata kunci kode murni sepanjang ini atau lebih hanya mencari komoditas (D-051 butir 3).
const MIN_CODE_DIGITS = 3;

/**
 *   `workerFactory` memudahkan unit test di Node; tanpa itu dibuat Worker modul
 *   dari `workerUrl` (default: db-worker.ts di samping file ini, aman untuk subpath).
 */
export type KomoditasRow = {
  id: number;
  kode_kom: string;
  nama: string;
  hal_lk_min: number | null;
  hal_lk_max: number | null;
  method_lk: string;
  hal_s_min: number | null;
  hal_s_max: number | null;
  method_s: string;
};
export type KualitasRow = Omit<KomoditasRow, "id"> & {
  komoditas_id: number;
  kualitas_id: number;
  kode_kual: string;
  nama_kual: string;
};
export type KualitasItem = { id: number; kode_kual: string; nama_kual: string };
export type SearchHit = KomoditasRow & { matchedKualitas: KualitasItem[] };
export type WorkerReply = { id?: number; ok?: boolean; result?: unknown; error?: string };
// `onmessage`/`onerror` bertipe unknown agar Worker asli dan tiruan tes sama-sama cocok.
export type WorkerLike = {
  postMessage(message: { id: number; type: string; payload: unknown }): void;
  terminate?(): void;
  onmessage: unknown;
  onerror: unknown;
};
export type DbClientOptions = { workerUrl?: string | URL; workerFactory?: () => WorkerLike };
type OpenReply = { backend: string; needsBuffer?: boolean; meta?: Record<string, string> | null };
type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

export function createDbClient({ workerUrl, workerFactory }: DbClientOptions = {}) {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  let initPromise: Promise<{ backend: string; meta: Record<string, string> | null }> | null = null;
  let ready = false;
  let reloadPromise: Promise<OpenReply> | null = null;
  const pending = new Map<number, Pending>();

  function rejectAllPending(error: Error) {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function spawn() {
    worker = workerFactory
      ? workerFactory()
      : workerUrl
        ? new Worker(workerUrl, { type: "module" })
        : new Worker(new URL("./db-worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: { data?: WorkerReply }) => {
      const { id, ok, result, error } = event.data ?? {};
      const entry = pending.get(id as number);
      if (!entry) return;
      pending.delete(id as number);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error ?? "Worker error"));
    };
    worker.onerror = (event: { message?: string } | null | undefined) => {
      rejectAllPending(new Error(event?.message || "Worker error"));
    };
  }

  function teardown() {
    ready = false;
    initPromise = null;
    reloadPromise = null;
    if (worker) {
      worker.terminate?.();
      worker = null;
    }
    rejectAllPending(new Error("DB ditutup"));
  }

  function call<T>(type: string, payload: unknown): Promise<T> {
    if (!worker) return Promise.reject(new Error(NOT_READY));
    const target = worker;
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve: resolve as Pending["resolve"], reject });
      target.postMessage({ id, type, payload });
    });
  }

  function query<T>({ sql, params }: { sql: string; params: unknown[] }): Promise<T[]> {
    return waitForReload().then(() => call<T[]>("query", { sql, params }));
  }

  // Query menunggu reload yang sedang berjalan (juga reload berantai) agar tidak
  // menabrak DB yang sedang diganti di worker.
  async function waitForReload() {
    while (reloadPromise) {
      await reloadPromise.catch(() => {});
    }
  }

  async function runInit(bufferProvider?: () => Promise<ArrayBuffer>) {
    spawn();
    let result = await call<OpenReply>("init", {});
    if (result.needsBuffer) {
      if (typeof bufferProvider !== "function") {
        throw new Error("DB belum tersimpan dan bufferProvider tidak diberikan");
      }
      const buffer = await bufferProvider();
      result = await call<OpenReply>("import", { buffer });
    }
    ready = true;
    return { backend: result.backend, meta: result.meta ?? null };
  }

  return {
    /** Single-flight: pemanggil bersamaan berbagi satu worker dan satu proses init. */
    init(bufferProvider?: () => Promise<ArrayBuffer>) {
      if (!initPromise) {
        initPromise = runInit(bufferProvider).catch((error) => {
          teardown();
          throw error;
        });
      }
      return initPromise;
    },

    isReady() {
      return ready;
    },

    /**
     * Cari komoditas + kualitas. Hasil kualitas dikelompokkan per komoditas_id dan
     * ditempel sebagai `matchedKualitas`; komoditas yang hanya cocok lewat kualitas
     * tetap muncul (setelah hasil yang cocok lewat nama/kode).
     */
    async search(rawTerm: unknown, limit = 50) {
      const komQuery = buildKomoditasSearchQuery(rawTerm, limit);
      const kualQuery = buildKualitasSearchQuery(rawTerm, limit);
      if (!ready) throw new Error(NOT_READY);

      const [komRows, kualRows] = await Promise.all([
        query<KomoditasRow>(komQuery),
        query<KualitasRow>(kualQuery),
      ]);

      const byId = new Map<number, SearchHit>();
      for (const row of komRows) {
        byId.set(row.id, { ...row, matchedKualitas: [] });
      }
      for (const row of kualRows) {
        let item = byId.get(row.komoditas_id);
        if (!item) {
          const source: Record<string, unknown> = row;
          const fields = Object.fromEntries(KOMODITAS_FIELDS.map((field) => [field, source[field]]));
          item = { id: row.komoditas_id, matchedKualitas: [], ...fields } as unknown as SearchHit;
          byId.set(row.komoditas_id, item);
        }
        item.matchedKualitas.push({
          id: row.kualitas_id,
          kode_kual: row.kode_kual,
          nama_kual: row.nama_kual,
        });
      }
      return [...byId.values()];
    },

    /**
     * Kandidat hasil cari (D-051): baris kualitas dan baris komoditas apa adanya, tanpa
     * penggabungan; pengurutan dan perakitan ada di src/features/search/domain/rank.ts. Kata kunci kode
     * murni (>= 3 digit) hanya menghasilkan komoditas.
     */
    async searchCandidates(rawTerm: unknown, limit = 1000) {
      const komQuery = buildKomoditasSearchQuery(rawTerm, limit);
      const code = normalizeCodeQuery(rawTerm);
      const codeOnly = code !== null && code.length >= MIN_CODE_DIGITS;
      const kualQuery = codeOnly ? null : buildKualitasCandidateQuery(rawTerm, limit);
      if (!ready) throw new Error(NOT_READY);

      const [komoditas, kualitas] = await Promise.all([
        query<KomoditasRow>(komQuery),
        kualQuery ? query<KualitasRow>(kualQuery) : Promise.resolve([] as KualitasRow[]),
      ]);
      return { kualitas, komoditas };
    },

    listByKelas(kodeKl: string | number): Promise<KomoditasRow[]> {
      if (!ready) return Promise.reject(new Error(NOT_READY));
      return query<KomoditasRow>(buildDrilldownKomoditasQuery(kodeKl));
    },

    getKualitas(komoditasId: number): Promise<KualitasItem[]> {
      if (!ready) return Promise.reject(new Error(NOT_READY));
      return query<KualitasItem>(buildKomoditasDetailQuery(komoditasId));
    },

    async getMeta() {
      if (!ready) throw new Error(NOT_READY);
      const rows = await query<{ key: string; value: string }>(buildMetaQuery());
      return Object.fromEntries(rows.map((row) => [row.key, row.value])) as Record<string, string>;
    },

    /** Ganti isi DB (mis. setelah excel_sha256 berubah). Query lain menunggu sampai selesai. */
    async reload(arrayBuffer: ArrayBuffer) {
      if (!ready) throw new Error(NOT_READY);
      const previous: Promise<unknown> = reloadPromise ?? Promise.resolve();
      const current = previous
        .catch(() => {})
        .then(() => call<OpenReply>("reload", { buffer: arrayBuffer }));
      reloadPromise = current;
      try {
        return await current;
      } finally {
        if (reloadPromise === current) reloadPromise = null;
      }
    },

    close() {
      teardown();
    },
  };
}
