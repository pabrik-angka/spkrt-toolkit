// pages/lembar/rt-store.js — penyimpanan bertingkat dokumen RT Lembar Bantu (D-054, D-055). Tanpa DOM.
// Satu dokumen per RT per triwulan: { id, tahun, triwulan, nomorRt, art, dicek, dibuat, diubah }.
// Tingkat simpan: IndexedDB `spkrt-lembar` (utama), localStorage `spkrt-lembar-rt:<id>` (cadangan), lalu
// alternatif manual di layar. Status simpan ("utama" | "cadangan" | "gagal") selalu bisa dibaca, dan galat
// simpan tidak pernah ditelan. Hanya kode angka dan metadata RT yang disimpan: tidak ada nama atau alamat.

import { ART_COLUMNS, createArtRow, normalizeArtRow } from "../domain/art-model.js";

const DB_NAME = "spkrt-lembar";
const DB_VERSION = 1;
const STORE_NAME = "rt";
const LS_PREFIX = "spkrt-lembar-rt:";
const EXPORT_APP = "spkrt-toolkit";
const EXPORT_FORMAT = "lembar-bantu";
const EXPORT_VERSION = 1;

export class StoreUnavailableError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "StoreUnavailableError";
  }
}

export class ImportError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "ImportError";
  }
}

// ---------- pembantu murni ----------

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isTahun = (value) => Number.isInteger(value) && value >= 2000 && value <= 2100;
const isTriwulan = (value) => Number.isInteger(value) && value >= 1 && value <= 4;
const isNomorRt = (value) => typeof value === "string" && /^\d{1,3}$/.test(value);

/** Waktu dalam milidetik dari teks tanggal; teks yang tidak sah dihitung paling lama (0). */
const timeOf = (iso) => {
  const time = typeof iso === "string" ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? 0 : time;
};

/** Teks tanggal sah dipertahankan; selain itu teks kosong. */
const isoOrEmpty = (value) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : "");

const unavailable = (what, cause) =>
  new StoreUnavailableError(`${what}${cause?.message ? `: ${cause.message}` : ""}`, { cause });

/** Mengembalikan { ok, value } atau { ok: false, error } agar dua tingkat bisa dicoba tanpa saling menelan. */
async function settle(fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Dokumen yang `diubah`-nya lebih baru; seri memilih `a`. */
const newer = (a, b) => (timeOf(b?.diubah) > timeOf(a?.diubah) ? b : a);

const compareRt = (a, b) =>
  a.tahun - b.tahun ||
  a.triwulan - b.triwulan ||
  Number(a.nomorRt) - Number(b.nomorRt) ||
  (a.nomorRt < b.nomorRt ? -1 : a.nomorRt > b.nomorRt ? 1 : 0);

// ---------- model RT ----------

export const rtId = (tahun, triwulan, nomorRt) => `${tahun}-T${triwulan}-${nomorRt}`;

/** Membuat dokumen RT kosong. Melempar RangeError bila identitasnya tidak sah. */
export function createRt({ tahun, triwulan, nomorRt, now = () => new Date() } = {}) {
  if (!isTahun(tahun)) throw new RangeError("Tahun harus bilangan bulat 2000-2100.");
  if (!isTriwulan(triwulan)) throw new RangeError("Triwulan harus 1 sampai 4.");
  if (!isNomorRt(nomorRt)) throw new RangeError("Nomor RT harus teks 1-3 digit.");
  const stamp = now().toISOString();
  return { id: rtId(tahun, triwulan, nomorRt), tahun, triwulan, nomorRt, art: [], dicek: [], dibuat: stamp, diubah: stamp };
}

/**
 * Membentuk ulang data tak tepercaya menjadi dokumen RT utuh, atau null bila identitasnya tidak sah.
 * `id` selalu dihitung ulang; kunci selain model dibuang; sel ART dinormalkan oleh normalizeArtRow.
 */
export function normalizeRt(raw) {
  if (!isPlainObject(raw)) return null;
  const { tahun, triwulan, nomorRt } = raw;
  if (!isTahun(tahun) || !isTriwulan(triwulan) || !isNomorRt(nomorRt)) return null;
  return {
    id: rtId(tahun, triwulan, nomorRt),
    tahun,
    triwulan,
    nomorRt,
    art: Array.isArray(raw.art) ? raw.art.map(normalizeArtRow) : [],
    dicek: Array.isArray(raw.dicek) ? raw.dicek.filter((key) => typeof key === "string") : [],
    dibuat: isoOrEmpty(raw.dibuat),
    diubah: isoOrEmpty(raw.diubah),
  };
}

const rowsOf = (rt) => (Array.isArray(rt?.art) ? rt.art : []);

function assertRow(rt, row) {
  if (!Number.isInteger(row) || row < 0 || row >= rowsOf(rt).length) {
    throw new RangeError(`Baris ART ${String(row)} tidak ada.`);
  }
}

/** Mengganti satu sel; mengembalikan salinan baru, RT lama tidak berubah. Nilai tak sah menjadi null. */
export function setCell(rt, row, col, value) {
  assertRow(rt, row);
  if (!ART_COLUMNS.includes(col)) throw new RangeError(`Kolom ${String(col)} bukan kolom ART.`);
  const art = rowsOf(rt).map((current, index) => (index === row ? normalizeArtRow({ ...current, [col]: value }) : current));
  return { ...rt, art };
}

/** Menambah satu baris ART kosong di akhir; mengembalikan salinan baru. */
export const addArtRow = (rt) => ({ ...rt, art: [...rowsOf(rt), createArtRow()] });

// Nomor baris pada kunci temuan adalah angka sesudah tanda `#` terakhir (D-057 butir 3): berlaku untuk
// `<ruleId>#<baris>` dan `TAK-TERBACA:<kolom>#<baris>`. Kunci tingkat RT (`#-`) tidak punya nomor baris.
const ROW_KEY = /^(.*#)(\d+)$/s;

/**
 * Menghapus satu baris ART. Kunci `dicek` baris itu dibuang dan kunci baris sesudahnya diturunkan satu,
 * supaya tanda "sudah dicek" tidak pindah ke ART lain. Mengembalikan salinan baru.
 */
export function removeArtRow(rt, row) {
  assertRow(rt, row);
  const dicek = (Array.isArray(rt.dicek) ? rt.dicek : []).flatMap((key) => {
    const match = ROW_KEY.exec(key);
    if (!match) return [key];
    const index = Number(match[2]);
    if (!Number.isSafeInteger(index)) return [key];
    if (index === row) return [];
    return index > row ? [`${match[1]}${index - 1}`] : [key];
  });
  return { ...rt, art: rowsOf(rt).filter((_, index) => index !== row), dicek };
}

// ---------- backend ----------
// Backend = { getAll(), get(id), put(obj), delete(id) }, semuanya Promise.

export function createMemoryBackend() {
  const docs = new Map();
  return {
    async getAll() {
      return [...docs.values()].map((value) => structuredClone(value));
    },
    async get(id) {
      return docs.has(id) ? structuredClone(docs.get(id)) : null;
    },
    async put(obj) {
      docs.set(obj.id, structuredClone(obj));
    },
    async delete(id) {
      docs.delete(id);
    },
  };
}

/** Membuka IndexedDB `spkrt-lembar`. Menolak dengan StoreUnavailableError bila tidak ada, diblokir, atau gagal. */
export function openIdbBackend(indexedDB = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!indexedDB || typeof indexedDB.open !== "function") {
      reject(new StoreUnavailableError("IndexedDB tidak tersedia di peramban ini."));
      return;
    }
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(unavailable("IndexedDB tidak bisa dibuka", error));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(wrapIdb(request.result));
    request.onerror = () => reject(unavailable("IndexedDB gagal dibuka", request.error));
    request.onblocked = () => reject(new StoreUnavailableError("IndexedDB diblokir oleh tab lain yang masih terbuka."));
  });
}

function wrapIdb(db) {
  // Tab lain yang menaikkan versi tidak boleh tertahan oleh sambungan ini.
  db.onversionchange = () => db.close();

  // Hasil baru dikembalikan sesudah transaksi selesai, jadi penulisan yang gagal tidak terlihat seperti sukses.
  const run = (mode, make) =>
    new Promise((resolve, reject) => {
      let transaction;
      let request;
      try {
        transaction = db.transaction(STORE_NAME, mode);
        request = make(transaction.objectStore(STORE_NAME));
      } catch (error) {
        reject(unavailable("Transaksi IndexedDB gagal", error));
        return;
      }
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(unavailable("Transaksi IndexedDB gagal", transaction.error ?? request.error));
      transaction.onabort = () => reject(unavailable("Transaksi IndexedDB dibatalkan", transaction.error ?? request.error));
    });

  return {
    async getAll() {
      return ((await run("readonly", (store) => store.getAll())) ?? []).filter(isPlainObject);
    },
    async get(id) {
      const value = await run("readonly", (store) => store.get(id));
      return isPlainObject(value) ? value : null;
    },
    async put(obj) {
      await run("readwrite", (store) => store.put(obj));
    },
    async delete(id) {
      await run("readwrite", (store) => store.delete(id));
    },
  };
}

/** Cadangan di localStorage: satu kunci per RT (`prefix + id`), nilai JSON. Galat storage menjadi StoreUnavailableError. */
export function createLocalStorageBackend(storage, prefix = LS_PREFIX) {
  const guard = (fn) => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof StoreUnavailableError) throw error;
      throw unavailable("localStorage tidak bisa dipakai", error);
    }
  };
  const parse = (text) => {
    try {
      const value = JSON.parse(text);
      return isPlainObject(value) ? value : null;
    } catch {
      return null;
    }
  };
  return {
    async getAll() {
      return guard(() => {
        const keys = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (typeof key === "string" && key.startsWith(prefix)) keys.push(key);
        }
        return keys.map((key) => parse(storage.getItem(key))).filter(Boolean);
      });
    },
    async get(id) {
      return guard(() => {
        const text = storage.getItem(prefix + id);
        return text === null ? null : parse(text);
      });
    },
    async put(obj) {
      guard(() => storage.setItem(prefix + obj.id, JSON.stringify(obj)));
    },
    async delete(id) {
      guard(() => storage.removeItem(prefix + id));
    },
  };
}

/**
 * Backend bertingkat: tulis ke `primary`; bila gagal, tulis ke `secondary`; bila keduanya gagal, tolak.
 * `primary` boleh null (IndexedDB tidak bisa dibuka). Penulisan primer yang berhasil menghapus salinan
 * sekunder dengan id sama. Baca dari kedua sisi dan pilih `diubah` terbaru (seri: primer).
 * `status()` mengikuti hasil penulisan terakhir; `heal()` memulihkan salinan sekunder ke primer.
 */
export function createFallbackBackend(primary, secondary) {
  let status = primary ? "utama" : "cadangan";
  const sides = () => [primary, secondary].filter(Boolean);

  return {
    status: () => status,

    async getAll() {
      const results = await Promise.all(sides().map((side) => settle(() => side.getAll())));
      const healthy = results.filter((result) => result.ok);
      if (healthy.length === 0) {
        throw unavailable("Tidak ada penyimpanan yang bisa dibaca", results[0]?.error);
      }
      const merged = new Map();
      for (const result of healthy) {
        for (const item of result.value) {
          if (typeof item?.id !== "string") continue;
          const current = merged.get(item.id);
          merged.set(item.id, current ? newer(current, item) : item);
        }
      }
      return [...merged.values()];
    },

    async get(id) {
      const results = await Promise.all(sides().map((side) => settle(() => side.get(id))));
      const healthy = results.filter((result) => result.ok);
      if (healthy.length === 0) {
        throw unavailable("Tidak ada penyimpanan yang bisa dibaca", results[0]?.error);
      }
      return healthy.map((result) => result.value).filter(Boolean).reduce((best, item) => (best ? newer(best, item) : item), null);
    },

    async put(obj) {
      if (primary) {
        const first = await settle(() => primary.put(obj));
        if (first.ok) {
          status = "utama";
          // Salinan cadangan yang lama dibuang; galatnya tidak membatalkan simpan yang sudah berhasil.
          await settle(() => secondary.delete(obj.id));
          return;
        }
      }
      const second = await settle(() => secondary.put(obj));
      if (second.ok) {
        status = "cadangan";
        return;
      }
      status = "gagal";
      throw unavailable("Data tidak bisa disimpan ke IndexedDB maupun localStorage", second.error);
    },

    async delete(id) {
      const results = await Promise.all(sides().map((side) => settle(() => side.delete(id))));
      const failed = results.find((result) => !result.ok);
      if (failed) throw unavailable("Data belum terhapus dari semua penyimpanan", failed.error);
    },

    /** Menyalin dokumen yang hanya ada atau lebih baru di sekunder ke primer lalu menghapusnya dari sekunder. */
    async heal() {
      if (!primary) return 0;
      const [fromPrimary, fromSecondary] = await Promise.all([settle(() => primary.getAll()), settle(() => secondary.getAll())]);
      if (!fromPrimary.ok || !fromSecondary.ok) return 0;
      const inPrimary = new Map(fromPrimary.value.map((item) => [item.id, item]));
      let healed = 0;
      for (const item of fromSecondary.value) {
        if (typeof item?.id !== "string") continue;
        const existing = inPrimary.get(item.id);
        if (existing && timeOf(item.diubah) <= timeOf(existing.diubah)) continue;
        const copied = await settle(() => primary.put(item));
        if (!copied.ok) continue;
        await settle(() => secondary.delete(item.id));
        healed += 1;
      }
      if (healed > 0) status = "utama";
      return healed;
    },
  };
}

// ---------- ekspor dan impor ----------

/** Teks berkas cadangan untuk RT yang diberikan (murni; dipakai exportAll dan layar untuk RT yang sedang dibuka). */
export function buildExport(rts, now = () => new Date()) {
  const normalized = (Array.isArray(rts) ? rts : []).map(normalizeRt).filter(Boolean);
  return JSON.stringify(
    { app: EXPORT_APP, format: EXPORT_FORMAT, versi: EXPORT_VERSION, diekspor: now().toISOString(), rts: normalized },
    null,
    2,
  );
}

/** Mengurai teks berkas cadangan; melempar ImportError bila bukan berkas Lembar Bantu versi yang didukung. */
function parseImport(text) {
  if (typeof text !== "string") throw new ImportError("Berkas cadangan harus berupa teks JSON.");
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ImportError("Berkas bukan JSON yang sah.", { cause: error });
  }
  if (!isPlainObject(data)) throw new ImportError("Isi berkas bukan cadangan Lembar Bantu.");
  if (data.app !== EXPORT_APP || data.format !== EXPORT_FORMAT) {
    throw new ImportError("Berkas ini bukan cadangan Lembar Bantu SPKRT Toolkit.");
  }
  if (data.versi !== EXPORT_VERSION) {
    throw new ImportError(`Versi berkas cadangan (${String(data.versi)}) tidak didukung oleh aplikasi ini.`);
  }
  if (!Array.isArray(data.rts)) throw new ImportError("Berkas cadangan tidak memuat daftar RT.");
  return data.rts;
}

// ---------- penyimpanan RT ----------

export function createRtStore(backend, { now = () => new Date() } = {}) {
  const readAll = async () => (await backend.getAll()).map(normalizeRt).filter(Boolean);

  async function list({ tahun, triwulan } = {}) {
    const all = await readAll();
    return all
      .filter((rt) => (tahun === undefined || rt.tahun === tahun) && (triwulan === undefined || rt.triwulan === triwulan))
      .sort(compareRt);
  }

  return {
    list,

    async get(id) {
      const rt = normalizeRt(await backend.get(id));
      return rt && rt.id === id ? rt : null;
    },

    /** Menormalkan, mengisi `diubah` (dan `dibuat` bila kosong), lalu menyimpan. Galat backend diteruskan. */
    async save(rt) {
      const normalized = normalizeRt(rt);
      if (!normalized) throw new RangeError("Data RT tidak sah: tahun, triwulan, atau nomor RT salah.");
      const stamp = now().toISOString();
      const saved = { ...normalized, dibuat: normalized.dibuat || stamp, diubah: stamp };
      await backend.put(saved);
      return saved;
    },

    async remove(id) {
      await backend.delete(id);
    },

    async exportAll() {
      return buildExport(await list(), now);
    },

    /**
     * Menambah RT baru, mengganti yang `diubah`-nya lebih baru, melewati yang sama atau lebih lama, dan menolak
     * RT tak sah. Berkas rusak, format salah, atau versi asing menolak seluruh impor (ImportError) tanpa mengubah data.
     */
    async importAll(text) {
      const incoming = parseImport(text);
      const counts = { ditambah: 0, diganti: 0, dilewati: 0, ditolak: 0 };
      for (const raw of incoming) {
        const rt = normalizeRt(raw);
        if (!rt) {
          counts.ditolak += 1;
          continue;
        }
        const existing = normalizeRt(await backend.get(rt.id));
        if (!existing) {
          await backend.put(rt);
          counts.ditambah += 1;
        } else if (timeOf(rt.diubah) > timeOf(existing.diubah)) {
          await backend.put(rt);
          counts.diganti += 1;
        } else {
          counts.dilewati += 1;
        }
      }
      return counts;
    },

    status: () => (typeof backend.status === "function" ? backend.status() : "utama"),
  };
}

/** Meminta penyimpanan persisten; tidak pernah melempar. */
export async function requestPersistence(storageManager = globalThis.navigator?.storage) {
  try {
    if (typeof storageManager?.persist !== "function") return false;
    return (await storageManager.persist()) === true;
  } catch {
    return false;
  }
}
