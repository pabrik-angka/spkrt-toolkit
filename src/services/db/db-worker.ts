// Web Worker (modul) untuk @sqlite.org/sqlite-wasm (D-004, D-016).
//
// Storage tunggal:
//  - Primary  : VFS `opfs-sahpool` (tidak butuh COOP/COEP, cocok GitHub Pages).
//  - Fallback : DB in-memory lewat sqlite3_deserialize bila OPFS-SAHPool gagal
//               (mis. tab lain memegang pool, private browsing, browser lama).
//               Biner DB lalu disediakan klien dari Cache API (src/services/sync/sync.ts).
//
// Protokol (lihat src/services/db/db.ts): { id, type, payload } -> { id, ok, result | error }.
// Versi sqlite-wasm dipin; app shell/service worker meng-cache URL yang sama.

import sqlite3InitModule from "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs";
import type {
  Database, SAHPoolUtil, Sqlite3Static,
} from "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/sqlite3.mjs";

const CDN_BASE =
  "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/";
const DB_PATH = "/master-komoditas.sqlite";
const POOL_NAME = "spkrt-sahpool";
const POOL_DIRECTORY = "/spkrt-sahpool";

type Payload = { buffer: ArrayBuffer | Uint8Array; sql: string; params?: unknown[] };

let sqlite3: Sqlite3Static | null = null;
let poolUtil: SAHPoolUtil | null = null;
let db: Database | null = null;
let backend: string | null = null;
let opfsError: string | null = null;

const errorText = (error: unknown) => String((error as { message?: unknown } | null | undefined)?.message ?? error);

async function loadSqlite() {
  if (!sqlite3) {
    sqlite3 = await sqlite3InitModule({
      locateFile: (file: string) => `${CDN_BASE}${file}`,
      print: console.log,
      printErr: console.error,
    });
  }
  return sqlite3;
}

function readMeta(conn: Database) {
  const rows = conn.exec({
    sql: "SELECT key, value FROM meta",
    rowMode: "object",
    returnValue: "resultRows",
  }) as { key: string; value: string }[];
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function closeDb() {
  if (db) {
    try {
      db.close();
    } finally {
      db = null;
    }
  }
}

/** Pasang koneksi baru setelah memastikan DB terbaca (tabel meta ada); read-only secara logis. */
function adoptDb(conn: Database) {
  try {
    conn.exec("PRAGMA query_only = ON");
    const meta = readMeta(conn);
    db = conn;
    return meta;
  } catch (error) {
    conn.close();
    throw error;
  }
}

function openDeserialized(bytes: Uint8Array) {
  const conn = new sqlite3!.oo1.DB();
  try {
    const ptr = sqlite3!.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3!.capi.sqlite3_deserialize(
      conn.pointer,
      "main",
      ptr,
      bytes.length,
      bytes.length,
      sqlite3!.capi.SQLITE_DESERIALIZE_FREEONCLOSE,
    );
    conn.checkRc(rc);
  } catch (error) {
    conn.close();
    throw error;
  }
  return adoptDb(conn);
}

/** Cek integritas satu koneksi: tabel `meta` terbaca dan `PRAGMA quick_check` = `ok`. Melempar error bila gagal. */
function assertIntegrity(conn: Database) {
  readMeta(conn);
  const rows = conn.exec({
    sql: "PRAGMA quick_check",
    rowMode: "array",
    returnValue: "resultRows",
  }) as unknown[][];
  if (rows.length !== 1 || rows[0][0] !== "ok") {
    throw new Error(`quick_check gagal: ${rows.map((row) => row[0]).join("; ")}`);
  }
}

/**
 * Validasi buffer di koneksi in-memory sementara SEBELUM menyentuh DB aktif atau file OPFS
 * (cek integritas: lihat `assertIntegrity`). Melempar error bila gagal.
 */
function validateBuffer(bytes: Uint8Array) {
  const conn = new sqlite3!.oo1.DB();
  try {
    const ptr = sqlite3!.wasm.allocFromTypedArray(bytes);
    const rc = sqlite3!.capi.sqlite3_deserialize(
      conn.pointer,
      "main",
      ptr,
      bytes.length,
      bytes.length,
      sqlite3!.capi.SQLITE_DESERIALIZE_FREEONCLOSE,
    );
    conn.checkRc(rc);
    assertIntegrity(conn);
  } finally {
    conn.close();
  }
}

/**
 * Buka kembali DB lama dari OPFS setelah importDb gagal; true bila berhasil.
 * `importDb` menimpa file di tempat, jadi kegagalan di tengah tulis bisa meninggalkan file separuh
 * yang masih lolos `readMeta`: DB yang dibuka ulang wajib lolos `assertIntegrity` juga.
 */
function reopenPoolDb() {
  let conn: Database | null = null;
  try {
    conn = new poolUtil!.OpfsSAHPoolDb(DB_PATH);
    assertIntegrity(conn);
    adoptDb(conn);
    return true;
  } catch {
    // adoptDb sudah menutup koneksinya sendiri; close ganda aman diabaikan.
    try {
      conn?.close();
    } catch {
      // diabaikan
    }
    return false;
  }
}

async function openFromBuffer(buffer: ArrayBuffer | Uint8Array) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  // Buffer korup berhenti di sini: DB aktif dan file OPFS belum disentuh.
  validateBuffer(bytes);

  if (backend === "opfs-sahpool" && poolUtil) {
    closeDb();
    let imported = false;
    try {
      await poolUtil.importDb(DB_PATH, bytes);
      imported = true;
    } catch (error) {
      opfsError = errorText(error);
      // DB lama masih utuh (lolos cek integritas): tetap hidup, reload dilaporkan gagal.
      if (reopenPoolDb()) throw error;
      // OPFS penuh/terkunci atau file separuh: tetap berjalan dari buffer tervalidasi di memori.
      poolUtil = null;
      backend = "memory";
    }

    if (imported) {
      try {
        return adoptDb(new poolUtil!.OpfsSAHPoolDb(DB_PATH));
      } catch (error) {
        // File OPFS SUDAH berisi DB baru, jadi reload tidak boleh dilaporkan gagal:
        // lanjut dari buffer tervalidasi di memori (sesi berikutnya membuka file OPFS lagi).
        opfsError = errorText(error);
        poolUtil = null;
        backend = "memory";
      }
    }
  }

  // Koneksi baru dipasang dulu, koneksi lama ditutup sesudahnya (tidak ada jeda tanpa DB).
  const previous = db;
  const meta = openDeserialized(bytes);
  if (previous) previous.close();
  return meta;
}

const handlers: Record<string, (payload: Payload) => unknown> = {
  async init() {
    await loadSqlite();
    if (db) return { backend, needsBuffer: false, meta: readMeta(db), opfsError };

    try {
      poolUtil = await sqlite3!.installOpfsSAHPoolVfs({
        name: POOL_NAME,
        directory: POOL_DIRECTORY,
      });
      backend = "opfs-sahpool";
    } catch (error) {
      poolUtil = null;
      backend = "memory";
      opfsError = errorText(error);
    }

    if (poolUtil && poolUtil.getFileNames().includes(DB_PATH)) {
      try {
        const meta = adoptDb(new poolUtil.OpfsSAHPoolDb(DB_PATH));
        return { backend, needsBuffer: false, meta, opfsError };
      } catch (error) {
        // File rusak/sebagian: minta buffer baru, importDb akan menimpanya.
        opfsError = errorText(error);
      }
    }
    return { backend, needsBuffer: true, meta: null, opfsError };
  },

  async import({ buffer }) {
    await loadSqlite();
    const meta = await openFromBuffer(buffer);
    return { backend, needsBuffer: false, meta, opfsError };
  },

  async reload({ buffer }) {
    await loadSqlite();
    const meta = await openFromBuffer(buffer);
    return { backend, meta, opfsError };
  },

  query({ sql, params }) {
    if (!db) throw new Error("DB belum dibuka");
    return db.exec({
      sql,
      bind: params ?? [],
      rowMode: "object",
      returnValue: "resultRows",
    });
  },
};

self.onmessage = async (event) => {
  const { id, type, payload } = event.data ?? {};
  try {
    const handler = Object.hasOwn(handlers, type) ? handlers[type] : undefined;
    if (!handler) throw new Error(`Pesan worker tidak dikenal: ${type}`);
    const result = await handler(payload ?? {});
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({ id, ok: false, error: errorText(error) });
  }
};
