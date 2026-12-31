// src/features/lembar/data/rt-store.ts — penyimpanan bertingkat dokumen RT Lembar Bantu (D-054, D-055). Tanpa DOM.
// Satu dokumen per RT per triwulan: { id, tahun, triwulan, nomorRt, art, dicek, dibuat, diubah }.
// Juga `bl` (D-103) dan `lk`, entri HR per hari (D-105).
// Tingkat simpan: IndexedDB `spkrt-lembar` (utama), localStorage `spkrt-lembar-rt:<id>` (cadangan), lalu
// alternatif manual di layar. Status simpan ("utama" | "cadangan" | "gagal") selalu bisa dibaca, dan galat
// simpan tidak pernah ditelan. Hanya kode angka dan metadata RT yang disimpan: tidak ada nama atau alamat.

import { ART_COLUMNS, createArtRow, normalizeArtRow } from "../domain/art-model.ts";
import { normalizeBlData } from "../domain/bl-model.ts";
import { createEmptyLk, normalizeLk } from "../domain/hr-model.ts";
import { formatNomorRuta } from "../domain/ruta.ts";
import type { ArtCell, ArtColumn, ArtRow, RtDoc } from "../domain/types.ts";

/** `tanpaUtama` menandai salinan cadangan yang dibuat saat penyimpanan utama tidak bisa dibuka (D-058). */
type StoredDoc = {
  id: string;
  nomorRt?: unknown;
  diubah?: string;
  art?: unknown;
  bl?: unknown;
  lk?: unknown;
  dicek?: unknown;
  tanpaUtama?: boolean;
};

export type ConflictChoice = "utama" | "cadangan";
export type Conflict<T = StoredDoc> = { id: string; utama: T; cadangan: T };

export interface Backend {
  getAll(): Promise<StoredDoc[]>;
  get(id: string): Promise<StoredDoc | null>;
  put(obj: StoredDoc): Promise<void>;
  delete(id: string): Promise<void>;
}

type TieredBackend = Backend & {
  status?: () => string;
  conflicts?: () => Promise<Conflict[]>;
  resolve?: (id: string, pilihan: ConflictChoice) => Promise<void>;
  acknowledge?: (id: string) => void;
  hasPrimary?: () => boolean;
  move?: (fromId: string, doc: StoredDoc) => Promise<boolean>;
};
type Clock = () => Date;

const DB_NAME = "spkrt-lembar";
const DB_VERSION = 1;
const STORE_NAME = "rt";
const LS_PREFIX = "spkrt-lembar-rt:";
const EXPORT_APP = "spkrt-toolkit";
const EXPORT_FORMAT = "lembar-bantu";
const EXPORT_VERSION = 2;
/** Versi 1 (tanpa `bl`) tetap bisa diimpor. */
const IMPORT_VERSIONS: unknown[] = [1, EXPORT_VERSION];

export class StoreUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "StoreUnavailableError";
  }
}

export class ImportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ImportError";
  }
}

// ---------- pembantu murni ----------

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isStoredDoc = (value: unknown): value is StoredDoc => isPlainObject(value);
const isTahun = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 2000 && (value as number) <= 2100;
const isTriwulan = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 4;
const isNomorRt = (value: unknown): value is string => typeof value === "string" && /^\d{1,3}$/.test(value);

/** Waktu dalam milidetik dari teks tanggal; teks yang tidak sah dihitung paling lama (0). */
const timeOf = (iso: unknown) => {
  const time = typeof iso === "string" ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? 0 : time;
};

/** Teks tanggal sah dipertahankan; selain itu teks kosong. */
const isoOrEmpty = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : "");

const unavailable = (what: string, cause: unknown) => {
  const detail = (cause as Error | null | undefined)?.message;
  return new StoreUnavailableError(`${what}${detail ? `: ${detail}` : ""}`, { cause });
};

/** Mengembalikan { ok, value } atau { ok: false, error } agar dua tingkat bisa dicoba tanpa saling menelan. */
type Settled<T> = { ok: true; value: T; error?: undefined } | { ok: false; error: unknown; value?: undefined };

async function settle<T>(fn: () => T | Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Dokumen yang `diubah`-nya lebih baru; seri memilih `a`. */
const newer = (a: StoredDoc, b: StoredDoc) => (timeOf(b?.diubah) > timeOf(a?.diubah) ? b : a);

/** Gabungan baca utama (`a`) dan cadangan (`b`): salinan bertanda tidak pernah mengalahkan versi utama. */
const prefer = (a: StoredDoc, b: StoredDoc) => (b.tanpaUtama ? a : newer(a, b));

const contentOf = (doc: StoredDoc) => JSON.stringify([doc.art, doc.dicek, normalizeBlData(doc.bl), normalizeLk(doc.lk)]);
const sameContent = (a: StoredDoc, b: StoredDoc) => contentOf(a) === contentOf(b);

const unmark = (item: StoredDoc) => {
  const clean = { ...item };
  delete clean.tanpaUtama;
  return clean;
};

const compareRt = (a: RtDoc, b: RtDoc) =>
  a.tahun - b.tahun ||
  a.triwulan - b.triwulan ||
  Number(a.nomorRt) - Number(b.nomorRt) ||
  (a.nomorRt < b.nomorRt ? -1 : a.nomorRt > b.nomorRt ? 1 : 0);

// ---------- model RT ----------

export const rtId = (tahun: number, triwulan: number, nomorRt: string) => `${tahun}-T${triwulan}-${nomorRt}`;

/** Membuat dokumen RT kosong. Melempar RangeError bila identitasnya tidak sah. */
export function createRt({
  tahun,
  triwulan,
  nomorRt,
  now = () => new Date(),
}: { tahun?: number; triwulan?: number; nomorRt?: string; now?: Clock } = {}): RtDoc {
  if (!isTahun(tahun)) throw new RangeError("Tahun harus bilangan bulat 2000-2100.");
  if (!isTriwulan(triwulan)) throw new RangeError("Triwulan harus 1 sampai 4.");
  if (!isNomorRt(nomorRt)) throw new RangeError("Nomor RT harus teks 1-3 digit.");
  const baku = formatNomorRuta(Number(nomorRt));
  const stamp = now().toISOString();
  const id = rtId(tahun, triwulan, baku);
  return { id, tahun, triwulan, nomorRt: baku, art: [], bl: {}, lk: createEmptyLk(), dicek: [], dibuat: stamp, diubah: stamp };
}

/**
 * Membentuk ulang data tak tepercaya menjadi dokumen RT utuh, atau null bila identitasnya tidak sah.
 * `id` dan `nomorRt` selalu dibakukan; kunci selain model dibuang; sel ART dinormalkan oleh normalizeArtRow.
 */
export function normalizeRt(raw: unknown): RtDoc | null {
  if (!isPlainObject(raw)) return null;
  const { tahun, triwulan, nomorRt } = raw;
  if (!isTahun(tahun) || !isTriwulan(triwulan) || !isNomorRt(nomorRt)) return null;
  const baku = formatNomorRuta(Number(nomorRt));
  return {
    id: rtId(tahun, triwulan, baku),
    tahun,
    triwulan,
    nomorRt: baku,
    art: Array.isArray(raw.art) ? raw.art.map(normalizeArtRow) : [],
    bl: normalizeBlData(raw.bl),
    lk: normalizeLk(raw.lk),
    dicek: Array.isArray(raw.dicek) ? raw.dicek.filter((key): key is string => typeof key === "string") : [],
    dibuat: isoOrEmpty(raw.dibuat),
    diubah: isoOrEmpty(raw.diubah),
  };
}

/**
 * Menormalkan isi dokumen sambil menjaga `id` dan `nomorRt` asli apabila `raw.id` cocok dengan
 * identitas mentahnya (`<tahun>-T<triwulan>-<nomorRt>`), untuk menjaga dokumen lama yang bentrok.
 */
function normalizeStored(raw: unknown): { doc: RtDoc; canonicalId: string } | null {
  const canon = normalizeRt(raw);
  if (!canon || !isPlainObject(raw)) return null;
  const rawNomor = raw.nomorRt;
  if (typeof raw.id === "string" && isNomorRt(rawNomor) && raw.id === rtId(canon.tahun, canon.triwulan, rawNomor)) {
    return { doc: { ...canon, id: raw.id, nomorRt: rawNomor }, canonicalId: canon.id };
  }
  return { doc: canon, canonicalId: canon.id };
}

const rowsOf = (rt: { art?: ArtRow[] } | null | undefined): ArtRow[] => (Array.isArray(rt?.art) ? rt.art : []);

function assertRow(rt: { art?: ArtRow[] }, row: number) {
  if (!Number.isInteger(row) || row < 0 || row >= rowsOf(rt).length) {
    throw new RangeError(`Baris ART ${String(row)} tidak ada.`);
  }
}

/** Mengganti satu sel; mengembalikan salinan baru, RT lama tidak berubah. Nilai tak sah menjadi null. */
export function setCell<T extends { art?: ArtRow[] }>(rt: T, row: number, col: ArtColumn, value: ArtCell) {
  assertRow(rt, row);
  if (!ART_COLUMNS.includes(col)) throw new RangeError(`Kolom ${String(col)} bukan kolom ART.`);
  const art = rowsOf(rt).map((current, index) => (index === row ? normalizeArtRow({ ...current, [col]: value }) : current));
  return { ...rt, art };
}

/** Menambah satu baris ART kosong di akhir; mengembalikan salinan baru. */
export const addArtRow = <T extends { art?: ArtRow[] }>(rt: T) => ({ ...rt, art: [...rowsOf(rt), createArtRow()] });

// Nomor baris pada kunci temuan adalah angka sesudah tanda `#` terakhir (D-057 butir 3): berlaku untuk
// `<ruleId>#<baris>` dan `TAK-TERBACA:<kolom>#<baris>`. Kunci tingkat RT (`#-`) tidak punya nomor baris.
const ROW_KEY = /^(.*#)(\d+)$/s;

/**
 * Menghapus satu baris ART. Kunci `dicek` baris itu dibuang dan kunci baris sesudahnya diturunkan satu,
 * supaya tanda "sudah dicek" tidak pindah ke ART lain. Mengembalikan salinan baru.
 */
export function removeArtRow<T extends { art?: ArtRow[]; dicek?: string[] }>(rt: T, row: number) {
  assertRow(rt, row);
  const dicek = (Array.isArray(rt.dicek) ? rt.dicek : []).flatMap((key: string) => {
    // Kunci lembar BL (`BL<bulan>-<lembar>/...#<baris>`) bukan milik baris ART.
    if (key.startsWith("BL")) return [key];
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
  const docs = new Map<string, StoredDoc>();
  return {
    async getAll() {
      return [...docs.values()].map((value) => structuredClone(value));
    },
    async get(id: string) {
      return docs.has(id) ? structuredClone(docs.get(id) as StoredDoc) : null;
    },
    async put(obj: StoredDoc) {
      docs.set(obj.id, structuredClone(obj));
    },
    async delete(id: string) {
      docs.delete(id);
    },
  };
}

/** Membuka IndexedDB `spkrt-lembar`. Menolak dengan StoreUnavailableError bila tidak ada, diblokir, atau gagal. */
export function openIdbBackend(indexedDB: IDBFactory | null | undefined = globalThis.indexedDB) {
  return new Promise<Backend>((resolve, reject) => {
    if (!indexedDB || typeof indexedDB.open !== "function") {
      reject(new StoreUnavailableError("IndexedDB tidak tersedia di peramban ini."));
      return;
    }
    let request: IDBOpenDBRequest;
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

function wrapIdb(db: IDBDatabase): Backend {
  // Tab lain yang menaikkan versi tidak boleh tertahan oleh sambungan ini.
  db.onversionchange = () => db.close();

  // Hasil baru dikembalikan sesudah transaksi selesai, jadi penulisan yang gagal tidak terlihat seperti sukses.
  const run = <T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      let transaction: IDBTransaction;
      let request: IDBRequest<T>;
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
      return ((await run("readonly", (store) => store.getAll())) ?? []).filter(isStoredDoc);
    },
    async get(id: string) {
      const value = await run("readonly", (store) => store.get(id));
      return isStoredDoc(value) ? value : null;
    },
    async put(obj: StoredDoc) {
      await run("readwrite", (store) => store.put(obj));
    },
    async delete(id: string) {
      await run("readwrite", (store) => store.delete(id));
    },
  };
}

/** Cadangan di localStorage: satu kunci per RT (`prefix + id`), nilai JSON. Galat storage menjadi StoreUnavailableError. */
export function createLocalStorageBackend(
  storage: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">,
  prefix = LS_PREFIX,
): Backend {
  const guard = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof StoreUnavailableError) throw error;
      throw unavailable("localStorage tidak bisa dipakai", error);
    }
  };
  const parse = (text: string | null) => {
    try {
      const value: unknown = JSON.parse(text as string);
      return isStoredDoc(value) ? value : null;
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
        return keys.map((key) => parse(storage.getItem(key))).filter((value): value is StoredDoc => Boolean(value));
      });
    },
    async get(id: string) {
      return guard(() => {
        const text = storage.getItem(prefix + id);
        return text === null ? null : parse(text);
      });
    },
    async put(obj: StoredDoc) {
      guard(() => storage.setItem(prefix + obj.id, JSON.stringify(obj)));
    },
    async delete(id: string) {
      guard(() => storage.removeItem(prefix + id));
    },
  };
}

/**
 * Backend bertingkat: tulis ke `primary`; bila gagal, tulis ke `secondary`; bila keduanya gagal, tolak.
 * `primary` boleh null (IndexedDB tidak bisa dibuka). Penulisan primer yang berhasil menghapus salinan
 * sekunder dengan id sama. Baca dari kedua sisi dan pilih `diubah` terbaru (seri: primer).
 * Kecuali salinan bertanda yang id-nya juga ada di primer dengan `art`/`dicek`/`bl`/`lk` berbeda (bentrok, D-058):
 * versi primer yang dipakai, salinan tidak ditimpa atau dihapus, dan petugas memilih lewat `resolve()`.
 * `status()` mengikuti hasil penulisan terakhir; `heal()` memulihkan salinan sekunder ke primer.
 */
export function createFallbackBackend(primary: Backend | null, secondary: Backend) {
  let status = primary ? "utama" : "cadangan";
  // Isi salinan bertanda yang terakhir ditulis instance ini, per id (D-078).
  const ownCopies = new Map<string, string>();
  const sides = () => [primary, secondary].filter((side): side is Backend => Boolean(side));

  async function conflicts(): Promise<Conflict[]> {
    if (!primary) return [];
    const [fromPrimary, fromSecondary] = await Promise.all([primary.getAll(), secondary.getAll()]);
    const inPrimary = new Map(fromPrimary.map((item) => [item.id, item]));
    return fromSecondary.flatMap((cadangan) => {
      const utama = inPrimary.get(cadangan.id);
      return cadangan.tanpaUtama && utama && !sameContent(utama, cadangan) ? [{ id: cadangan.id, utama, cadangan }] : [];
    });
  }

  return {
    status: () => status,
    conflicts,
    hasPrimary: () => Boolean(primary),

    /**
     * Mengganti dokumen `fromId` dengan `doc` di primer, tanpa jalur cadangan (D-058): false bila primer
     * tidak ada atau gagal, dan dokumen lama tetap. Salinan cadangan lama dibuang paling akhir.
     */
    async move(fromId: string, doc: StoredDoc) {
      if (!primary || !(await settle(() => primary.put(doc))).ok) return false;
      if (fromId === doc.id) return true;
      if (!(await settle(() => primary.delete(fromId))).ok) {
        // Batalkan salinan baru agar tidak tersisa dua dokumen berisi sama.
        await settle(() => primary.delete(doc.id));
        return false;
      }
      await settle(() => secondary.delete(fromId));
      return true;
    },

    /** Versi utama RT ini sudah tampil bersama kotak bentrok: simpan berikutnya boleh ke primer (D-079). */
    acknowledge(id: string) {
      ownCopies.delete(id);
    },

    async resolve(id: string, pilihan: ConflictChoice) {
      if (pilihan !== "utama" && pilihan !== "cadangan") throw new RangeError("Pilihan versi tidak dikenal.");
      const found = (await conflicts()).find((item) => item.id === id);
      if (!primary || !found) throw new RangeError(`RT ${id} tidak sedang bentrok.`);
      if (pilihan === "cadangan") {
        await primary.put(unmark(found.cadangan));
        status = "utama";
      }
      await secondary.delete(id);
    },

    async getAll() {
      const results = await Promise.all(sides().map((side) => settle(() => side.getAll())));
      const healthy = results.filter((result) => result.ok);
      if (healthy.length === 0) {
        throw unavailable("Tidak ada penyimpanan yang bisa dibaca", results[0]?.error);
      }
      const merged = new Map<string, StoredDoc>();
      for (const result of healthy) {
        for (const item of result.value as StoredDoc[]) {
          if (typeof item?.id !== "string") continue;
          const current = merged.get(item.id);
          merged.set(item.id, current ? prefer(current, item) : item);
        }
      }
      return [...merged.values()];
    },

    async get(id: string) {
      const results = await Promise.all(sides().map((side) => settle(() => side.get(id))));
      const healthy = results.filter((result) => result.ok);
      if (healthy.length === 0) {
        throw unavailable("Tidak ada penyimpanan yang bisa dibaca", results[0]?.error);
      }
      return healthy
        .map((result) => result.value)
        .filter((value): value is StoredDoc => Boolean(value))
        .reduce<StoredDoc | null>((best, item) => (best ? prefer(best, item) : item), null);
    },

    async put(obj: StoredDoc) {
      // Dibaca sebelum menulis: sesudah primer tertimpa, bentrok tidak lagi bisa dikenali.
      const copy = await settle(() => secondary.get(obj.id));
      const marked = Boolean(copy.value?.tanpaUtama);
      let orphan = false;
      // `keep`: salinan cadangan tidak boleh ditimpa atau dihapus (bentrok, atau tidak bisa dipastikan).
      let keep = false;
      // `held`: salinan sesi ini belum ditampilkan sebagai bentrok, jadi primer tidak disentuh (D-079).
      let held = false;
      if (primary) {
        keep = !copy.ok;
        if (marked) {
          const existing = await settle(() => primary.get(obj.id));
          orphan = existing.ok && !existing.value;
          keep = !existing.ok || Boolean(existing.value && !sameContent(existing.value, copy.value as StoredDoc));
          held = keep && ownCopies.get(obj.id) === JSON.stringify(copy.value);
        }
        if (!held) {
          const first = await settle(() => primary.put(obj));
          if (first.ok) {
            status = "utama";
            // Salinan cadangan yang lama dibuang; galatnya tidak membatalkan simpan yang sudah berhasil.
            if (!keep) await settle(() => secondary.delete(obj.id));
            return;
          }
          if (keep) {
            status = "gagal";
            throw unavailable("Data tidak bisa disimpan tanpa menimpa salinan cadangan", first.error);
          }
        }
        // Tulis dan baca sama-sama gagal tanpa salinan: isi primer tidak diketahui, jadi salinan ditandai.
        if (held) orphan = true;
        else if (!copy.value) orphan = !(await settle(() => primary.get(obj.id))).ok;
      }
      const mark = primary ? orphan : !copy.value || marked;
      const next = mark ? { ...obj, tanpaUtama: true } : unmark(obj);
      const second = await settle(() => secondary.put(next));
      if (second.ok) {
        if (mark) ownCopies.set(obj.id, JSON.stringify(next));
        status = "cadangan";
        return;
      }
      status = "gagal";
      throw unavailable("Data tidak bisa disimpan ke IndexedDB maupun localStorage", second.error);
    },

    async delete(id: string) {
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
        if (existing && item.tanpaUtama) {
          // Isi sama: salinan boleh dibuang. Isi beda: bentrok, menunggu pilihan petugas.
          if (sameContent(existing, item)) await settle(() => secondary.delete(item.id));
          continue;
        }
        if (existing && timeOf(item.diubah) <= timeOf(existing.diubah)) continue;
        const copied = await settle(() => primary.put(unmark(item)));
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
export function buildExport(rts: unknown, now: Clock = () => new Date()) {
  const normalized = (Array.isArray(rts) ? rts : [])
    .map((item) => normalizeStored(item)?.doc ?? null)
    .filter(Boolean);
  return JSON.stringify(
    { app: EXPORT_APP, format: EXPORT_FORMAT, versi: EXPORT_VERSION, diekspor: now().toISOString(), rts: normalized },
    null,
    2,
  );
}

/** Mengurai teks berkas cadangan; melempar ImportError bila bukan berkas Lembar Bantu versi yang didukung. */
function parseImport(text: unknown): unknown[] {
  if (typeof text !== "string") throw new ImportError("Berkas cadangan harus berupa teks JSON.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ImportError("Berkas bukan JSON yang sah.", { cause: error });
  }
  if (!isPlainObject(data)) throw new ImportError("Isi berkas bukan cadangan Lembar Bantu.");
  if (data.app !== EXPORT_APP || data.format !== EXPORT_FORMAT) {
    throw new ImportError("Berkas ini bukan cadangan Lembar Bantu SPKRT Toolkit.");
  }
  if (!IMPORT_VERSIONS.includes(data.versi)) {
    throw new ImportError(`Versi berkas cadangan (${String(data.versi)}) tidak didukung oleh aplikasi ini.`);
  }
  if (!Array.isArray(data.rts)) throw new ImportError("Berkas cadangan tidak memuat daftar RT.");
  return data.rts;
}

// ---------- penyimpanan RT ----------

export function createRtStore(backend: TieredBackend, { now = () => new Date() }: { now?: Clock } = {}) {
  const readAll = async () =>
    (await backend.getAll())
      .map((item) => normalizeStored(item)?.doc ?? null)
      .filter((rt): rt is RtDoc => Boolean(rt));

  async function list({ tahun, triwulan }: { tahun?: number; triwulan?: number } = {}) {
    const all = await readAll();
    return all
      .filter((rt) => (tahun === undefined || rt.tahun === tahun) && (triwulan === undefined || rt.triwulan === triwulan))
      .sort(compareRt);
  }

  return {
    list,

    async get(id: string) {
      const stored = normalizeStored(await backend.get(id));
      return stored && stored.doc.id === id ? stored.doc : null;
    },

    /** Menormalkan, mengisi `diubah` (dan `dibuat` bila kosong), lalu menyimpan. Galat backend diteruskan. */
    async save(rt: unknown) {
      const stored = normalizeStored(rt);
      if (!stored) throw new RangeError("Data RT tidak sah: tahun, triwulan, atau nomor RT salah.");
      const stamp = now().toISOString();
      const saved = { ...stored.doc, dibuat: stored.doc.dibuat || stamp, diubah: stamp };
      await backend.put(saved);
      return saved;
    },

    async remove(id: string) {
      await backend.delete(id);
    },

    async exportAll() {
      return buildExport(await list(), now);
    },

    /**
     * Menambah RT baru, mengganti yang `diubah`-nya lebih baru, melewati yang sama atau lebih lama, dan menolak
     * RT tak sah. Berkas rusak, format salah, atau versi asing menolak seluruh impor (ImportError) tanpa mengubah data.
     */
    async importAll(text: unknown) {
      const parsed = parseImport(text).map((raw) => normalizeStored(raw));
      const idsByCanonical = new Map<string, Set<string>>();
      for (const entry of parsed) {
        if (!entry) continue;
        const set = idsByCanonical.get(entry.canonicalId) ?? new Set<string>();
        set.add(entry.doc.id);
        idsByCanonical.set(entry.canonicalId, set);
      }
      const counts = { ditambah: 0, diganti: 0, dilewati: 0, ditolak: 0 };
      for (const entry of parsed) {
        if (!entry) {
          counts.ditolak += 1;
          continue;
        }
        const { doc: orig, canonicalId } = entry;
        let target = orig;
        if (orig.id !== canonicalId) {
          const hasFileCollision = (idsByCanonical.get(canonicalId)?.size ?? 0) > 1;
          const existingLegacy = hasFileCollision ? null : normalizeStored(await backend.get(orig.id));
          if (!hasFileCollision && !existingLegacy) {
            target = { ...orig, id: canonicalId, nomorRt: formatNomorRuta(Number(orig.nomorRt)) };
          }
        }
        const existing = normalizeStored(await backend.get(target.id))?.doc ?? null;
        if (!existing) {
          await backend.put(target);
          counts.ditambah += 1;
        } else if (timeOf(target.diubah) > timeOf(existing.diubah)) {
          await backend.put(target);
          counts.diganti += 1;
        } else {
          counts.dilewati += 1;
        }
      }
      return counts;
    },

    /**
     * Memindahkan dokumen bernomor ruta belum baku (mis. `-1` -> `-01`) tanpa mengubah `diubah`.
     * Dokumen yang bertabrakan sesudah dibakukan atau sedang bentrok utama/cadangan dibiarkan.
     */
    async migrate(): Promise<{ dipindah: number; bentrok: string[] }> {
      // Tanpa primer, salinan bertanda tidak bisa dibandingkan: memindahkannya menyembunyikan bentrok.
      if (backend.hasPrimary?.() === false) return { dipindah: 0, bentrok: [] };
      let conflictedIds = new Set<string>();
      if (typeof backend.conflicts === "function") {
        try {
          const list = await backend.conflicts();
          conflictedIds = new Set(list.map((item) => item.id));
        } catch {
          return { dipindah: 0, bentrok: [] };
        }
      }
      const rawDocs = await backend.getAll();
      const groups = new Map<string, { rawId: string; canon: RtDoc; needsMove: boolean }[]>();
      for (const raw of rawDocs) {
        if (!isPlainObject(raw) || typeof raw.id !== "string") continue;
        const canon = normalizeRt(raw);
        if (!canon) continue;
        const needsMove = raw.id !== canon.id || raw.nomorRt !== canon.nomorRt;
        const list = groups.get(canon.id) ?? [];
        list.push({ rawId: raw.id, canon, needsMove });
        groups.set(canon.id, list);
      }
      let dipindah = 0;
      const bentrok: string[] = [];
      for (const group of groups.values()) {
        if (group.length > 1) {
          for (const item of group) {
            if (item.needsMove && !conflictedIds.has(item.rawId)) bentrok.push(item.rawId);
          }
          continue;
        }
        const item = group[0];
        if (!item.needsMove || conflictedIds.has(item.rawId)) continue;
        if (backend.move) {
          if (!(await backend.move(item.rawId, item.canon))) continue;
        } else {
          await backend.put(item.canon);
          if (item.rawId !== item.canon.id) {
            await backend.delete(item.rawId);
          }
        }
        dipindah += 1;
      }
      return { dipindah, bentrok };
    },

    status: () => (typeof backend.status === "function" ? backend.status() : "utama"),

    async conflicts(): Promise<Conflict<RtDoc>[]> {
      return ((await backend.conflicts?.()) ?? []).flatMap((item) => {
        const utama = normalizeStored(item.utama)?.doc ?? null;
        const cadangan = normalizeStored(item.cadangan)?.doc ?? null;
        return utama && cadangan ? [{ id: item.id, utama, cadangan }] : [];
      });
    },

    async resolve(id: string, pilihan: ConflictChoice) {
      if (!backend.resolve) throw new RangeError(`RT ${id} tidak sedang bentrok.`);
      await backend.resolve(id, pilihan);
    },

    acknowledge(id: string) {
      backend.acknowledge?.(id);
    },
  };
}

/** Meminta penyimpanan persisten; tidak pernah melempar. */
export async function requestPersistence(
  storageManager: { persist?: () => Promise<boolean> } | null | undefined = globalThis.navigator?.storage,
) {
  try {
    if (typeof storageManager?.persist !== "function") return false;
    return (await storageManager.persist()) === true;
  } catch {
    return false;
  }
}
