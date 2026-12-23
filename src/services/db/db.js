// Klien RPC main-thread ke js/db-worker.js (D-004, D-016).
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
} from "./db-queries.js";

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
 * @param {{ workerUrl?: string | URL, workerFactory?: () => Worker }} [options]
 *   `workerFactory` memudahkan unit test di Node; tanpa itu dibuat Worker modul
 *   dari `workerUrl` (default: db-worker.js di samping file ini, aman untuk subpath).
 */
export function createDbClient({ workerUrl, workerFactory } = {}) {
  let worker = null;
  let nextId = 1;
  let initPromise = null;
  let ready = false;
  let reloadPromise = null;
  const pending = new Map();

  function rejectAllPending(error) {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  }

  function spawn() {
    worker = workerFactory
      ? workerFactory()
      : workerUrl
        ? new Worker(workerUrl, { type: "module" })
        : new Worker(new URL("./db-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (event) => {
      const { id, ok, result, error } = event.data ?? {};
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error ?? "Worker error"));
    };
    worker.onerror = (event) => {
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

  function call(type, payload) {
    if (!worker) return Promise.reject(new Error(NOT_READY));
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, type, payload });
    });
  }

  function query({ sql, params }) {
    return waitForReload().then(() => call("query", { sql, params }));
  }

  // Query menunggu reload yang sedang berjalan (juga reload berantai) agar tidak
  // menabrak DB yang sedang diganti di worker.
  async function waitForReload() {
    while (reloadPromise) {
      await reloadPromise.catch(() => {});
    }
  }

  async function runInit(bufferProvider) {
    spawn();
    let result = await call("init", {});
    if (result.needsBuffer) {
      if (typeof bufferProvider !== "function") {
        throw new Error("DB belum tersimpan dan bufferProvider tidak diberikan");
      }
      const buffer = await bufferProvider();
      result = await call("import", { buffer });
    }
    ready = true;
    return { backend: result.backend, meta: result.meta ?? null };
  }

  return {
    /** Single-flight: pemanggil bersamaan berbagi satu worker dan satu proses init. */
    init(bufferProvider) {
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
    async search(rawTerm, limit = 50) {
      const komQuery = buildKomoditasSearchQuery(rawTerm, limit);
      const kualQuery = buildKualitasSearchQuery(rawTerm, limit);
      if (!ready) throw new Error(NOT_READY);

      const [komRows, kualRows] = await Promise.all([
        query(komQuery),
        query(kualQuery),
      ]);

      const byId = new Map();
      for (const row of komRows) {
        byId.set(row.id, { ...row, matchedKualitas: [] });
      }
      for (const row of kualRows) {
        let item = byId.get(row.komoditas_id);
        if (!item) {
          item = { id: row.komoditas_id, matchedKualitas: [] };
          for (const field of KOMODITAS_FIELDS) item[field] = row[field];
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
     * penggabungan; pengurutan dan perakitan ada di pages/search/rank.js. Kata kunci kode
     * murni (>= 3 digit) hanya menghasilkan komoditas.
     * @returns {Promise<{ kualitas: object[], komoditas: object[] }>}
     */
    async searchCandidates(rawTerm, limit = 1000) {
      const komQuery = buildKomoditasSearchQuery(rawTerm, limit);
      const code = normalizeCodeQuery(rawTerm);
      const codeOnly = code !== null && code.length >= MIN_CODE_DIGITS;
      const kualQuery = codeOnly ? null : buildKualitasCandidateQuery(rawTerm, limit);
      if (!ready) throw new Error(NOT_READY);

      const [komoditas, kualitas] = await Promise.all([
        query(komQuery),
        kualQuery ? query(kualQuery) : Promise.resolve([]),
      ]);
      return { kualitas, komoditas };
    },

    listByKelas(kodeKl) {
      if (!ready) return Promise.reject(new Error(NOT_READY));
      return query(buildDrilldownKomoditasQuery(kodeKl));
    },

    getKualitas(komoditasId) {
      if (!ready) return Promise.reject(new Error(NOT_READY));
      return query(buildKomoditasDetailQuery(komoditasId));
    },

    async getMeta() {
      if (!ready) throw new Error(NOT_READY);
      const rows = await query(buildMetaQuery());
      return Object.fromEntries(rows.map((row) => [row.key, row.value]));
    },

    /** Ganti isi DB (mis. setelah excel_sha256 berubah). Query lain menunggu sampai selesai. */
    async reload(arrayBuffer) {
      if (!ready) throw new Error(NOT_READY);
      const previous = reloadPromise ?? Promise.resolve();
      const current = previous
        .catch(() => {})
        .then(() => call("reload", { buffer: arrayBuffer }));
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
