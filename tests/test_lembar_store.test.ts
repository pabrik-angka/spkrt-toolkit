import assert from "node:assert/strict";
import test from "node:test";
import { ART_COLUMNS, createArtRow } from "../src/features/lembar/domain/art-model.ts";
import { createBlRow } from "../src/features/lembar/domain/bl-model.ts";
import {
  ImportError,
  StoreUnavailableError,
  addArtRow,
  buildExport,
  createFallbackBackend,
  createLocalStorageBackend,
  createMemoryBackend,
  createRt,
  createRtStore,
  normalizeRt,
  openIdbBackend,
  removeArtRow,
  requestPersistence,
  rtId,
  setCell,
} from "../src/features/lembar/data/rt-store.ts";
import type { Backend } from "../src/features/lembar/data/rt-store.ts";
import type { ArtCell, ArtColumn, RtDoc } from "../src/features/lembar/domain/types.ts";

type StoredDoc = Parameters<Backend["put"]>[0];
type Doc = StoredDoc & { dari?: string; nilai?: { a: number } };
type CreateRtArgs = Parameters<typeof createRt>[0];
type FakeRequest = { onerror?: (event: unknown) => void; onblocked?: (event: unknown) => void };

// ---------- pembantu ----------

const NOW_ISO = "2027-01-15T08:00:00.000Z";
const fixedNow = (iso = NOW_ISO) => () => new Date(iso);
const makeRt = (over: object = {}): RtDoc => ({ ...createRt({ tahun: 2027, triwulan: 1, nomorRt: "03", now: fixedNow() }), ...over });
const rtWith = (nomorRt: string, over: object = {}): RtDoc => ({
  ...createRt({ tahun: 2027, triwulan: 1, nomorRt, now: fixedNow() }),
  ...over,
});
const newStore = (now = fixedNow()) => createRtStore(createMemoryBackend(), { now });

/** Dokumen mentah untuk uji backend (backend tidak menormalkan). */
const doc = (id: string, diubah: string, extra: object = {}) => ({ id, diubah, ...extra });
/** Untuk masukan yang diharapkan sah: hasil normalizeRt tidak null. */
const normalized = (raw: unknown): RtDoc => normalizeRt(raw)!;

/** Backend yang bisa dirusak per metode; galatnya StoreUnavailableError. */
function controllable(inner = createMemoryBackend()) {
  const flags = { getAll: false, get: false, put: false, delete: false };
  const guard = (method: keyof typeof flags) => {
    if (flags[method]) throw new StoreUnavailableError(`simulasi ${method} gagal`);
  };
  return {
    inner,
    flags,
    breakAll() {
      for (const key of Object.keys(flags) as (keyof typeof flags)[]) flags[key] = true;
    },
    repairAll() {
      for (const key of Object.keys(flags) as (keyof typeof flags)[]) flags[key] = false;
    },
    async getAll() {
      guard("getAll");
      return inner.getAll();
    },
    async get(id: string) {
      guard("get");
      return inner.get(id);
    },
    async put(obj: StoredDoc) {
      guard("put");
      return inner.put(obj);
    },
    async delete(id: string) {
      guard("delete");
      return inner.delete(id);
    },
  };
}

/** localStorage tiruan (hanya antarmuka yang dipakai backend). */
function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function brokenStorage() {
  const boom = (): never => {
    throw new Error("storage diblokir");
  };
  return {
    get length() {
      return boom();
    },
    key: boom,
    getItem: boom,
    setItem: boom,
    removeItem: boom,
  };
}

const ids = (items: { id: string }[]) => items.map((item) => item.id);

// ---------- kelas galat ----------

test("StoreUnavailableError dan ImportError adalah Error dengan nama sendiri", () => {
  const a = new StoreUnavailableError("tak tersedia");
  const b = new ImportError("rusak");
  assert.ok(a instanceof Error);
  assert.ok(b instanceof Error);
  assert.equal(a.name, "StoreUnavailableError");
  assert.equal(b.name, "ImportError");
  assert.equal(a.message, "tak tersedia");
  assert.equal(b.message, "rusak");
});

// ---------- rtId dan createRt ----------

test("rtId membentuk id tahun-Ttriwulan-nomorRt", () => {
  assert.equal(rtId(2027, 1, "03"), "2027-T1-03");
  assert.equal(rtId(2027, 4, "120"), "2027-T4-120");
});

test("createRt membuat dokumen kosong dengan tepat sepuluh kunci model", () => {
  const rt = createRt({ tahun: 2027, triwulan: 1, nomorRt: "03", now: fixedNow() });
  assert.deepEqual(rt, {
    id: "2027-T1-03",
    tahun: 2027,
    triwulan: 1,
    nomorRt: "03",
    art: [],
    bl: {},
    lk: { hari: {}, konversi: {}, pasar: {} },
    dicek: [],
    dibuat: NOW_ISO,
    diubah: NOW_ISO,
  });
});

test("createRt tanpa now memakai jam sistem dan menghasilkan teks ISO", () => {
  const rt = createRt({ tahun: 2027, triwulan: 2, nomorRt: "7" });
  assert.equal(new Date(rt.dibuat).toISOString(), rt.dibuat);
  assert.equal(rt.diubah, rt.dibuat);
});

test("createRt menolak triwulan di luar 1-4", () => {
  for (const triwulan of [0, 5, 1.5, "1", null]) {
    assert.throws(() => createRt({ tahun: 2027, triwulan, nomorRt: "1" } as CreateRtArgs), RangeError, `triwulan ${triwulan}`);
  }
});

test("createRt menolak nomorRt yang bukan teks 1-3 digit", () => {
  for (const nomorRt of ["", "1234", "a1", "1a", " 1", "-1", 3, null, undefined]) {
    assert.throws(() => createRt({ tahun: 2027, triwulan: 1, nomorRt } as CreateRtArgs), RangeError, `nomorRt ${String(nomorRt)}`);
  }
});

test("createRt menolak tahun di luar bilangan bulat 2000-2100", () => {
  for (const tahun of [1999, 2101, 2027.5, "2027", null]) {
    assert.throws(() => createRt({ tahun, triwulan: 1, nomorRt: "1" } as CreateRtArgs), RangeError, `tahun ${String(tahun)}`);
  }
  assert.doesNotThrow(() => createRt({ tahun: 2000, triwulan: 1, nomorRt: "1" }));
  assert.doesNotThrow(() => createRt({ tahun: 2100, triwulan: 1, nomorRt: "1" }));
});

// ---------- normalizeRt ----------

test("normalizeRt: null untuk masukan tanpa identitas sah", () => {
  assert.equal(normalizeRt(undefined), null);
  assert.equal(normalizeRt(null), null);
  assert.equal(normalizeRt("teks"), null);
  assert.equal(normalizeRt([]), null);
  assert.equal(normalizeRt({}), null);
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 7, nomorRt: "1" }), null);
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: "12345" }), null);
  assert.equal(normalizeRt({ tahun: 1900, triwulan: 1, nomorRt: "1" }), null);
  assert.equal(normalizeRt({ tahun: 2027, triwulan: 1, nomorRt: 3 }), null);
});

test("normalizeRt: id selalu dihitung ulang, tidak dipercaya dari masukan", () => {
  const rt = normalized({ id: "palsu-123", tahun: 2027, triwulan: 1, nomorRt: "03" });
  assert.equal(rt.id, "2027-T1-03");
});

test("normalizeRt: dicek disaring ke teks saja", () => {
  const rt = normalized({ ...makeRt(), dicek: ["a", 5, null, "b", { x: 1 }] });
  assert.deepEqual(rt.dicek, ["a", "b"]);
  assert.deepEqual(normalized({ ...makeRt(), dicek: "bukan larik" }).dicek, []);
  assert.deepEqual(normalized({ ...makeRt(), dicek: undefined }).dicek, []);
});

test("normalizeRt: baris ART berisi teks bebas menjadi null per sel; baris selalu 13 kunci", () => {
  const rt = normalized({ ...makeRt(), art: [{ k3: "nama saya", k4: 1, k5: "?", k6: -2, k7: 1.5 }] });
  assert.equal(rt.art.length, 1);
  assert.deepEqual(Object.keys(rt.art[0]), [...ART_COLUMNS]);
  assert.equal(rt.art[0].k3, null);
  assert.equal(rt.art[0].k4, 1);
  assert.equal(rt.art[0].k5, "?");
  assert.equal(rt.art[0].k6, null);
  assert.equal(rt.art[0].k7, null);
  assert.deepEqual(normalized({ ...makeRt(), art: "bukan larik" }).art, []);
});

test("normalizeRt: tidak ada kunci selain model (kunci nama dan alamat dibuang di tiap tingkat)", () => {
  const rt = normalized({
    ...makeRt(),
    nama: "Budi",
    alamat: "Jl. Mawar",
    art: [{ ...createArtRow(), nama: "Siti", alamat: "Jl. Melati", k3: 1 }],
  });
  assert.deepEqual(Object.keys(rt), ["id", "tahun", "triwulan", "nomorRt", "art", "bl", "lk", "dicek", "dibuat", "diubah"]);
  assert.deepEqual(Object.keys(rt.art[0]), [...ART_COLUMNS]);
  assert.doesNotMatch(JSON.stringify(rt), /Budi|Siti|Mawar|Melati/);
});

test("normalizeRt: dibuat dan diubah yang bukan teks tanggal sah menjadi teks kosong", () => {
  const rt = normalized({ ...makeRt(), dibuat: 12345, diubah: "bukan tanggal" });
  assert.equal(rt.dibuat, "");
  assert.equal(rt.diubah, "");
  const ok = normalized({ ...makeRt(), dibuat: "2027-01-01T00:00:00.000Z", diubah: "2027-02-01T00:00:00.000Z" });
  assert.equal(ok.dibuat, "2027-01-01T00:00:00.000Z");
  assert.equal(ok.diubah, "2027-02-01T00:00:00.000Z");
});

test("normalizeRt: tidak mengubah masukan", () => {
  const raw = { ...makeRt(), nama: "X", art: [{ k3: "abc" }] };
  const before = JSON.stringify(raw);
  normalizeRt(raw);
  assert.equal(JSON.stringify(raw), before);
});

// ---------- setCell, addArtRow, removeArtRow ----------

test("setCell mengembalikan salinan baru; RT lama tidak berubah", () => {
  const rt = { ...makeRt(), art: [createArtRow(), createArtRow()] };
  const next = setCell(rt, 1, "k5", 25);
  assert.equal(next.art[1].k5, 25);
  assert.equal(rt.art[1].k5, null);
  assert.notEqual(next, rt);
  assert.notEqual(next.art, rt.art);
  assert.deepEqual(next.art[0], rt.art[0], "baris lain tidak berubah");
});

test("setCell menormalkan nilai: tak sah menjadi null, '?' dan null dipertahankan", () => {
  const rt = { ...makeRt(), art: [createArtRow()] };
  assert.equal(setCell(rt, 0, "k3", "abc" as unknown as ArtCell).art[0].k3, null);
  assert.equal(setCell(rt, 0, "k3", -1).art[0].k3, null);
  assert.equal(setCell(rt, 0, "k3", "?").art[0].k3, "?");
  assert.equal(setCell(setCell(rt, 0, "k3", 4), 0, "k3", null).art[0].k3, null);
  assert.equal(setCell(rt, 0, "k3", 0).art[0].k3, 0);
});

test("setCell menolak baris atau kolom yang tidak ada", () => {
  const rt = { ...makeRt(), art: [createArtRow()] };
  assert.throws(() => setCell(rt, 1, "k3", 1), RangeError);
  assert.throws(() => setCell(rt, -1, "k3", 1), RangeError);
  assert.throws(() => setCell(rt, 0.5, "k3", 1), RangeError);
  assert.throws(() => setCell(rt, 0, "k99", 1), RangeError);
  assert.throws(() => setCell(rt, 0, "nama" as ArtColumn, 1), RangeError);
});

test("addArtRow menambah satu baris kosong di akhir dan tidak mengubah RT lama", () => {
  const rt = { ...makeRt(), art: [{ ...createArtRow(), k3: 1 }] };
  const next = addArtRow(rt);
  assert.equal(next.art.length, 2);
  assert.deepEqual(next.art[1], createArtRow());
  assert.equal(next.art[0].k3, 1);
  assert.equal(rt.art.length, 1);
});

test("removeArtRow menggeser kunci dicek; tanda tidak pindah ke ART lain", () => {
  const rt = {
    ...makeRt(),
    art: [createArtRow(), createArtRow(), createArtRow()],
    dicek: ["S4-JENJANG-UMUR#1", "S4-JENJANG-UMUR#2", "TAK-TERBACA:k5#2", "S4-KRT-TEPAT-1#-"],
  };
  const next = removeArtRow(rt, 1);
  assert.equal(next.art.length, 2);
  assert.deepEqual(next.dicek, ["S4-JENJANG-UMUR#1", "TAK-TERBACA:k5#1", "S4-KRT-TEPAT-1#-"]);
  assert.equal(rt.art.length, 3, "RT lama tidak berubah");
  assert.deepEqual(rt.dicek, ["S4-JENJANG-UMUR#1", "S4-JENJANG-UMUR#2", "TAK-TERBACA:k5#2", "S4-KRT-TEPAT-1#-"]);
});

test("removeArtRow: baris sebelum yang dihapus tidak bergeser, baris yang dihapus kehilangan kuncinya", () => {
  const rt = {
    ...makeRt(),
    art: [createArtRow(), createArtRow(), createArtRow()],
    dicek: ["A#0", "A#1", "A#2", "TAK-TERBACA:k4#0", "TAK-TERBACA:k4#1", "R#-"],
  };
  assert.deepEqual(removeArtRow(rt, 0).dicek, ["A#0", "A#1", "TAK-TERBACA:k4#0", "R#-"]);
  assert.deepEqual(removeArtRow(rt, 2).dicek, ["A#0", "A#1", "TAK-TERBACA:k4#0", "TAK-TERBACA:k4#1", "R#-"]);
});

test("removeArtRow membaca nomor baris dari angka sesudah tanda # terakhir (D-057 butir 3)", () => {
  const rt = {
    ...makeRt(),
    art: [createArtRow(), createArtRow(), createArtRow()],
    dicek: ["ATURAN#x#2", "ATURAN#x#1", "tanpa-tanda", "ATURAN#abc"],
  };
  const next = removeArtRow(rt, 1);
  assert.deepEqual(next.dicek, ["ATURAN#x#1", "tanpa-tanda", "ATURAN#abc"]);
});

test("removeArtRow menolak baris yang tidak ada", () => {
  const rt = { ...makeRt(), art: [createArtRow()] };
  assert.throws(() => removeArtRow(rt, 1), RangeError);
  assert.throws(() => removeArtRow(rt, -1), RangeError);
  assert.throws(() => removeArtRow(rt, 0.5), RangeError);
});

// ---------- backend memori ----------

test("createMemoryBackend: put, get, getAll, delete; menyimpan salinan", async () => {
  const backend = createMemoryBackend();
  assert.deepEqual(await backend.getAll(), []);
  assert.equal(await backend.get("x"), null);
  const original = { id: "x", nilai: { a: 1 } };
  await backend.put(original);
  original.nilai.a = 99;
  assert.deepEqual(await backend.get("x"), { id: "x", nilai: { a: 1 } });
  const fetched = (await backend.get("x")) as Doc;
  fetched.nilai!.a = 7;
  assert.equal(((await backend.get("x")) as Doc).nilai!.a, 1);
  await backend.put({ id: "y" });
  assert.deepEqual(ids(await backend.getAll()).sort(), ["x", "y"]);
  await backend.delete("x");
  assert.equal(await backend.get("x"), null);
  assert.deepEqual(ids(await backend.getAll()), ["y"]);
});

// ---------- penyimpanan RT ----------

test("list mengurutkan nomorRt secara numerik: '02' sebelum '10'", async () => {
  const store = newStore();
  for (const nomorRt of ["10", "2", "1", "03"]) await store.save(rtWith(nomorRt));
  assert.deepEqual((await store.list()).map((rt) => rt.nomorRt), ["01", "02", "03", "10"]);
});

test("list menyaring menurut tahun dan triwulan", async () => {
  const store = newStore();
  await store.save(createRt({ tahun: 2027, triwulan: 1, nomorRt: "1", now: fixedNow() }));
  await store.save(createRt({ tahun: 2027, triwulan: 2, nomorRt: "1", now: fixedNow() }));
  await store.save(createRt({ tahun: 2027, triwulan: 2, nomorRt: "2", now: fixedNow() }));
  await store.save(createRt({ tahun: 2026, triwulan: 2, nomorRt: "1", now: fixedNow() }));
  assert.deepEqual(ids(await store.list({ triwulan: 2 })).sort(), ["2026-T2-01", "2027-T2-01", "2027-T2-02"]);
  assert.deepEqual(ids(await store.list({ tahun: 2027, triwulan: 2 })), ["2027-T2-01", "2027-T2-02"]);
  assert.deepEqual(ids(await store.list({ tahun: 2026 })), ["2026-T2-01"]);
  assert.equal((await store.list()).length, 4);
});

test("list tanpa saringan diurut tahun, triwulan, lalu nomorRt numerik", async () => {
  const store = newStore();
  await store.save(createRt({ tahun: 2027, triwulan: 1, nomorRt: "2", now: fixedNow() }));
  await store.save(createRt({ tahun: 2026, triwulan: 4, nomorRt: "10", now: fixedNow() }));
  await store.save(createRt({ tahun: 2026, triwulan: 4, nomorRt: "9", now: fixedNow() }));
  assert.deepEqual(ids(await store.list()), ["2026-T4-09", "2026-T4-10", "2027-T1-02"]);
});

test("list dan get melewati dokumen rusak di backend", async () => {
  const backend = createMemoryBackend();
  const store = createRtStore(backend, { now: fixedNow() });
  await store.save(makeRt());
  await backend.put({ id: "rusak", tahun: "dua ribu" } as StoredDoc);
  assert.deepEqual(ids(await store.list()), ["2027-T1-03"]);
  assert.equal(await store.get("rusak"), null);
});

test("save mengisi diubah dari now injeksi dan mengganti dokumen berid sama", async () => {
  let clock = "2027-02-01T00:00:00.000Z";
  const store = createRtStore(createMemoryBackend(), { now: () => new Date(clock) });
  const first = await store.save(makeRt({ dibuat: "2027-01-01T00:00:00.000Z" }));
  assert.equal(first.diubah, "2027-02-01T00:00:00.000Z");
  assert.equal(first.dibuat, "2027-01-01T00:00:00.000Z");
  clock = "2027-03-01T00:00:00.000Z";
  const second = await store.save({ ...first, art: [createArtRow()] });
  assert.equal(second.diubah, "2027-03-01T00:00:00.000Z");
  assert.equal(second.dibuat, "2027-01-01T00:00:00.000Z");
  const all = await store.list();
  assert.equal(all.length, 1);
  assert.equal(all[0].art.length, 1);
  assert.equal((await store.get("2027-T1-03"))!.diubah, "2027-03-01T00:00:00.000Z");
});

test("save mengisi dibuat dari now bila RT belum punya", async () => {
  const store = newStore(fixedNow("2027-05-05T05:05:05.000Z"));
  const saved = await store.save({ tahun: 2027, triwulan: 1, nomorRt: "4", art: [], dicek: [] });
  assert.equal(saved.dibuat, "2027-05-05T05:05:05.000Z");
  assert.equal(saved.diubah, "2027-05-05T05:05:05.000Z");
});

test("save menolak RT tak sah dengan RangeError dan tidak menulis apa pun", async () => {
  const backend = createMemoryBackend();
  const store = createRtStore(backend, { now: fixedNow() });
  await assert.rejects(store.save({ ...makeRt(), triwulan: 9 }), RangeError);
  await assert.rejects(store.save(undefined), RangeError);
  assert.deepEqual(await backend.getAll(), []);
});

test("save menormalkan: tidak ada nama atau alamat di penyimpanan", async () => {
  const backend = createMemoryBackend();
  const store = createRtStore(backend, { now: fixedNow() });
  await store.save({
    ...makeRt(),
    nama: "Budi",
    alamat: "Jl. Mawar",
    art: [{ k3: "Siti Aminah", k4: 2, nama: "Siti" }],
  });
  const raw = JSON.stringify(await backend.getAll());
  assert.doesNotMatch(raw, /Budi|Mawar|Siti|Aminah|"nama"|"alamat"/);
  const stored = (await store.get("2027-T1-03"))!;
  assert.equal(stored.art[0].k3, null);
  assert.equal(stored.art[0].k4, 2);
});

test("get mengembalikan null untuk id yang tidak ada; remove menghapus", async () => {
  const store = newStore();
  assert.equal(await store.get("2027-T1-99"), null);
  await store.save(makeRt());
  assert.notEqual(await store.get("2027-T1-03"), null);
  await store.remove("2027-T1-03");
  assert.equal(await store.get("2027-T1-03"), null);
  assert.deepEqual(await store.list(), []);
});

test("status store: 'utama' bila backend tidak punya status; ikut backend bila ada", () => {
  assert.equal(newStore().status(), "utama");
  const withStatus = { ...createMemoryBackend(), status: () => "cadangan" };
  assert.equal(createRtStore(withStatus).status(), "cadangan");
});

// ---------- backend gagal: galat tidak ditelan ----------

test("backend gagal: save, list, get, remove, exportAll, importAll meneruskan galat backend", async () => {
  const boom = new StoreUnavailableError("backend mati");
  const dead = {
    getAll: async () => {
      throw boom;
    },
    get: async () => {
      throw boom;
    },
    put: async () => {
      throw boom;
    },
    delete: async () => {
      throw boom;
    },
  };
  const store = createRtStore(dead, { now: fixedNow() });
  const same = (error: unknown) => error === boom;
  await assert.rejects(store.save(makeRt()), same);
  await assert.rejects(store.list(), same);
  await assert.rejects(store.get("2027-T1-03"), same);
  await assert.rejects(store.remove("2027-T1-03"), same);
  await assert.rejects(store.exportAll(), same);
  const text = buildExport([makeRt()], fixedNow());
  await assert.rejects(store.importAll(text), same);
});

test("importAll: galat tulis di tengah impor diteruskan, tidak dilaporkan sebagai sukses", async () => {
  const source = newStore();
  await source.save(rtWith("1"));
  await source.save(rtWith("2"));
  const text = await source.exportAll();
  const flaky = controllable();
  const target = createRtStore(flaky, { now: fixedNow() });
  flaky.flags.put = true;
  await assert.rejects(target.importAll(text), StoreUnavailableError);
});

// ---------- ekspor dan impor ----------

test("exportAll menghasilkan berkas versi 2 dengan app, format, diekspor, dan rts", async () => {
  const store = newStore(fixedNow("2027-04-01T00:00:00.000Z"));
  await store.save(rtWith("1"));
  await store.save(rtWith("2"));
  const parsed = JSON.parse(await store.exportAll());
  assert.equal(parsed.app, "spkrt-toolkit");
  assert.equal(parsed.format, "lembar-bantu");
  assert.equal(parsed.versi, 2);
  assert.equal(parsed.diekspor, "2027-04-01T00:00:00.000Z");
  assert.deepEqual(parsed.rts.map((rt: RtDoc) => rt.id), ["2027-T1-01", "2027-T1-02"]);
});

test("importAll(exportAll()) pada store kosong menambah semua; impor ulang melewati semua", async () => {
  const source = newStore();
  await source.save(rtWith("1", { art: [{ ...createArtRow(), k3: 1, k4: 1, k5: 40 }] }));
  await source.save(rtWith("2"));
  const text = await source.exportAll();
  const target = newStore();
  assert.deepEqual(await target.importAll(text), { ditambah: 2, diganti: 0, dilewati: 0, ditolak: 0 });
  assert.deepEqual(await target.list(), await source.list());
  assert.deepEqual(await target.importAll(text), { ditambah: 0, diganti: 0, dilewati: 2, ditolak: 0 });
});

test("importAll mengganti dokumen yang diubah-nya lebih baru dan mempertahankan diubah dari berkas", async () => {
  const target = newStore();
  await target.save(rtWith("1"));
  const existing = await target.get("2027-T1-01");
  const newer = { ...existing, diubah: "2027-12-31T00:00:00.000Z", art: [{ ...createArtRow(), k5: 33 }] };
  const text = buildExport([newer], fixedNow());
  assert.deepEqual(await target.importAll(text), { ditambah: 0, diganti: 1, dilewati: 0, ditolak: 0 });
  const after = (await target.get("2027-T1-01"))!;
  assert.equal(after.art[0].k5, 33);
  assert.equal(after.diubah, "2027-12-31T00:00:00.000Z");
});

test("importAll melewati dokumen yang lebih lama atau sama; data yang ada tidak berubah", async () => {
  const target = newStore(fixedNow("2027-06-01T00:00:00.000Z"));
  await target.save(rtWith("1", { art: [{ ...createArtRow(), k5: 50 }] }));
  const before = await target.get("2027-T1-01");
  const older = { ...before, diubah: "2027-01-01T00:00:00.000Z", art: [{ ...createArtRow(), k5: 1 }] };
  const same = { ...before, art: [{ ...createArtRow(), k5: 2 }] };
  const text = buildExport([older, same], fixedNow());
  assert.deepEqual(await target.importAll(text), { ditambah: 0, diganti: 0, dilewati: 2, ditolak: 0 });
  assert.deepEqual(await target.get("2027-T1-01"), before);
});

test("importAll: dokumen dengan id sama dua kali dalam satu berkas diproses berurutan", async () => {
  const base = rtWith("1");
  const first = { ...base, diubah: "2027-02-01T00:00:00.000Z", art: [{ ...createArtRow(), k5: 10 }] };
  const second = { ...base, diubah: "2027-03-01T00:00:00.000Z", art: [{ ...createArtRow(), k5: 20 }] };
  const target = newStore();
  const result = await target.importAll(buildExport([first, second], fixedNow()));
  assert.deepEqual(result, { ditambah: 1, diganti: 1, dilewati: 0, ditolak: 0 });
  assert.equal((await target.get("2027-T1-01"))!.art[0].k5, 20);
});

test("importAll menolak berkas yang bukan JSON, format salah, versi asing, atau bentuk salah (ImportError)", async () => {
  const target = newStore();
  await target.save(rtWith("1"));
  const before = await target.list();
  const valid = JSON.parse(buildExport([rtWith("5")], fixedNow()));
  const bad = [
    "bukan json {",
    "",
    "null",
    "42",
    "[]",
    JSON.stringify({ ...valid, format: "lain" }),
    JSON.stringify({ ...valid, app: "aplikasi-lain" }),
    JSON.stringify({ ...valid, versi: 3 }),
    JSON.stringify({ ...valid, versi: undefined }),
    JSON.stringify({ ...valid, rts: "bukan larik" }),
    JSON.stringify({ ...valid, rts: undefined }),
  ];
  for (const text of bad) {
    await assert.rejects(target.importAll(text), ImportError, `harus ditolak: ${text.slice(0, 40)}`);
  }
  assert.deepEqual(await target.list(), before, "data yang ada tidak berubah");
  assert.equal(await target.get("2027-T1-05"), null, "tidak ada yang masuk dari berkas ditolak");
});

test("importAll menolak masukan yang bukan teks (ImportError)", async () => {
  const target = newStore();
  await assert.rejects(target.importAll(undefined), ImportError);
  await assert.rejects(target.importAll({ rts: [] }), ImportError);
});

test("importAll: satu RT tak sah di antara yang sah dihitung ditolak; yang sah tetap masuk", async () => {
  const valid = JSON.parse(buildExport([rtWith("1"), rtWith("2")], fixedNow()));
  valid.rts.splice(1, 0, { tahun: 2027, triwulan: 9, nomorRt: "7" }, "bukan objek", null);
  const target = newStore();
  const result = await target.importAll(JSON.stringify(valid));
  assert.deepEqual(result, { ditambah: 2, diganti: 0, dilewati: 0, ditolak: 3 });
  assert.deepEqual(ids(await target.list()), ["2027-T1-01", "2027-T1-02"]);
});

test("importAll menormalkan isi: dicek bukan teks disaring, nama dibuang, sel teks menjadi null", async () => {
  const hostile = {
    ...rtWith("1"),
    nama: "Budi",
    dicek: ["ok", 7, null],
    art: [{ k3: "Siti", k4: 1, alamat: "Jl. X" }],
  };
  const text = JSON.stringify({ app: "spkrt-toolkit", format: "lembar-bantu", versi: 1, diekspor: NOW_ISO, rts: [hostile] });
  const target = newStore();
  await target.importAll(text);
  const stored = (await target.get("2027-T1-01"))!;
  assert.deepEqual(stored.dicek, ["ok"]);
  assert.equal(stored.art[0].k3, null);
  assert.equal(stored.art[0].k4, 1);
  assert.doesNotMatch(JSON.stringify(stored), /Budi|Siti|Jl\. X/);
});

test("importAll menghitung ulang id dari identitas; id palsu di berkas tidak menimpa RT lain", async () => {
  const target = newStore();
  await target.save(rtWith("1", { art: [{ ...createArtRow(), k5: 40 }] }));
  const before = await target.get("2027-T1-01");
  const forged = { ...rtWith("2"), id: "2027-T1-01", diubah: "2030-01-01T00:00:00.000Z" };
  const text = JSON.stringify({ app: "spkrt-toolkit", format: "lembar-bantu", versi: 1, diekspor: NOW_ISO, rts: [forged] });
  const result = await target.importAll(text);
  assert.deepEqual(result, { ditambah: 1, diganti: 0, dilewati: 0, ditolak: 0 });
  assert.deepEqual(await target.get("2027-T1-01"), before);
  assert.notEqual(await target.get("2027-T1-02"), null);
});

// ---------- buildExport ----------

test("buildExport(rts, now) sama persis dengan exportAll() untuk RT yang sama dan murni", async () => {
  const now = fixedNow("2027-04-01T00:00:00.000Z");
  const store = createRtStore(createMemoryBackend(), { now });
  await store.save(rtWith("1", { art: [{ ...createArtRow(), k3: 1, k5: 30 }] }));
  await store.save(rtWith("2"));
  const rts = await store.list();
  assert.equal(buildExport(rts, now), await store.exportAll());
  const parsed = JSON.parse(buildExport([rts[0]], now));
  assert.deepEqual(
    { app: parsed.app, format: parsed.format, versi: parsed.versi, diekspor: parsed.diekspor },
    { app: "spkrt-toolkit", format: "lembar-bantu", versi: 2, diekspor: "2027-04-01T00:00:00.000Z" },
  );
  assert.deepEqual(parsed.rts, [rts[0]]);
});

test("buildExport menormalkan RT sehingga nama dan alamat tidak pernah ikut terunduh", () => {
  const text = buildExport([{ ...makeRt(), nama: "Rahasia", art: [{ ...createArtRow(), k3: "Alamat Rahasia" }] }, null, { triwulan: 9 }], fixedNow());
  assert.doesNotMatch(text, /Rahasia/);
  assert.equal(JSON.parse(text).rts.length, 1);
});

test("hasil buildExport untuk satu RT di layar dapat diimpor kembali", async () => {
  const rt = makeRt({ art: [{ ...createArtRow(), k3: 1, k4: 2, k5: 38 }] });
  const target = newStore();
  assert.deepEqual(await target.importAll(buildExport([rt], fixedNow())), { ditambah: 1, diganti: 0, dilewati: 0, ditolak: 0 });
  assert.equal((await target.get("2027-T1-03"))!.art[0].k5, 38);
});

// ---------- requestPersistence ----------

test("requestPersistence: true bila persist berhasil; false bila ditolak, gagal, atau tidak ada", async () => {
  assert.equal(await requestPersistence({ persist: async () => true }), true);
  assert.equal(await requestPersistence({ persist: async () => false }), false);
  assert.equal(
    await requestPersistence({
      persist: async () => {
        throw new Error("ditolak");
      },
    }),
    false,
  );
  assert.equal(
    await requestPersistence({
      persist: () => {
        throw new Error("sinkron");
      },
    }),
    false,
  );
  assert.equal(await requestPersistence(undefined), false);
  assert.equal(await requestPersistence({}), false);
});

test("requestPersistence tanpa argumen tidak pernah melempar (Node tidak punya navigator.storage)", async () => {
  assert.equal(typeof (await requestPersistence()), "boolean");
});

// ---------- backend localStorage ----------

test("createLocalStorageBackend: put, get, getAll, delete memakai kunci berawalan", async () => {
  const storage = fakeStorage();
  const backend = createLocalStorageBackend(storage);
  const d = { id: "2027-T1-03", tahun: 2027, diubah: NOW_ISO };
  await backend.put(d);
  assert.deepEqual([...storage.map.keys()], ["spkrt-lembar-rt:2027-T1-03"]);
  assert.deepEqual(JSON.parse(storage.map.get("spkrt-lembar-rt:2027-T1-03")!), d);
  assert.deepEqual(await backend.get("2027-T1-03"), d);
  assert.equal(await backend.get("tidak-ada"), null);
  await backend.put({ id: "2027-T1-04", diubah: NOW_ISO });
  assert.deepEqual(ids(await backend.getAll()).sort(), ["2027-T1-03", "2027-T1-04"]);
  await backend.delete("2027-T1-03");
  assert.equal(await backend.get("2027-T1-03"), null);
  assert.deepEqual(ids(await backend.getAll()), ["2027-T1-04"]);
});

test("createLocalStorageBackend: nilai bukan JSON pada kunci berawalan diabaikan; kunci lain tidak tersentuh", async () => {
  const storage = fakeStorage({
    "spkrt-lembar-rt:rusak": "{bukan json",
    "spkrt-lembar-rt:angka": "5",
    "spkrt-lembar-rt:null": "null",
    "spkrt-api-key": "rahasia",
    "draf-scan": JSON.stringify({ id: "draf" }),
  });
  const backend = createLocalStorageBackend(storage);
  await backend.put({ id: "ok", diubah: NOW_ISO });
  assert.deepEqual(ids(await backend.getAll()), ["ok"]);
  assert.equal(await backend.get("rusak"), null);
  await backend.delete("ok");
  assert.deepEqual(await backend.getAll(), []);
  assert.equal(storage.getItem("spkrt-api-key"), "rahasia");
  assert.equal(storage.getItem("draf-scan"), JSON.stringify({ id: "draf" }));
  await backend.delete("tidak-ada");
  assert.equal(storage.getItem("spkrt-api-key"), "rahasia");
});

test("createLocalStorageBackend: awalan kustom", async () => {
  const storage = fakeStorage();
  const backend = createLocalStorageBackend(storage, "uji:");
  await backend.put({ id: "a" });
  assert.deepEqual([...storage.map.keys()], ["uji:a"]);
});

test("createLocalStorageBackend: galat storage menjadi StoreUnavailableError", async () => {
  const backend = createLocalStorageBackend(brokenStorage());
  await assert.rejects(backend.put({ id: "a" }), StoreUnavailableError);
  await assert.rejects(backend.get("a"), StoreUnavailableError);
  await assert.rejects(backend.getAll(), StoreUnavailableError);
  await assert.rejects(backend.delete("a"), StoreUnavailableError);
  const noStorage = createLocalStorageBackend(undefined as unknown as Storage);
  await assert.rejects(noStorage.put({ id: "a" }), StoreUnavailableError);
  await assert.rejects(noStorage.getAll(), StoreUnavailableError);
});

test("createLocalStorageBackend: kuota penuh (setItem melempar) menjadi StoreUnavailableError", async () => {
  const storage = fakeStorage();
  storage.setItem = () => {
    throw new DOMException("kuota penuh", "QuotaExceededError");
  };
  await assert.rejects(createLocalStorageBackend(storage).put({ id: "a" }), StoreUnavailableError);
});

// ---------- backend IndexedDB (tanpa IndexedDB asli di Node) ----------

test("openIdbBackend(undefined) menolak dengan StoreUnavailableError karena Node tidak punya indexedDB", async () => {
  assert.equal(globalThis.indexedDB, undefined);
  await assert.rejects(openIdbBackend(undefined), StoreUnavailableError);
  await assert.rejects(openIdbBackend(), StoreUnavailableError);
  await assert.rejects(openIdbBackend(null), StoreUnavailableError);
});

test("openIdbBackend: open yang melempar, onerror, atau onblocked menolak dengan StoreUnavailableError", async () => {
  const throwing = {
    open() {
      throw new Error("SecurityError");
    },
  };
  const erroring = {
    open() {
      const request: FakeRequest = {};
      queueMicrotask(() => request.onerror?.({ target: request }));
      return request;
    },
  };
  const blocked = {
    open() {
      const request: FakeRequest = {};
      queueMicrotask(() => request.onblocked?.({ target: request }));
      return request;
    },
  };
  await assert.rejects(openIdbBackend(throwing as unknown as IDBFactory), StoreUnavailableError);
  await assert.rejects(openIdbBackend(erroring as unknown as IDBFactory), StoreUnavailableError);
  await assert.rejects(openIdbBackend(blocked as unknown as IDBFactory), StoreUnavailableError);
});

// ---------- backend bertingkat ----------

test("bertingkat (a): primer sehat: put ke primer, salinan sekunder dihapus, status 'utama'", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await secondary.put(doc("x", "2027-01-01T00:00:00.000Z", { dari: "sekunder-lama" }));
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(fb.status(), "utama");
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z", { dari: "baru" }));
  assert.equal(((await primary.get("x")) as Doc).dari, "baru");
  assert.equal(await secondary.get("x"), null);
  assert.equal(fb.status(), "utama");
});

test("bertingkat (a): galat saat menghapus salinan sekunder tidak membuat put gagal", async () => {
  const primary = createMemoryBackend();
  const secondary = controllable();
  await secondary.inner.put(doc("x", "2027-01-01T00:00:00.000Z"));
  secondary.flags.delete = true;
  const fb = createFallbackBackend(primary, secondary);
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "utama");
  assert.equal((await primary.get("x"))!.diubah, "2027-02-01T00:00:00.000Z");
});

test("bertingkat (b): primer menolak: put ke sekunder, status 'cadangan', getAll tetap mengembalikannya", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.flags.put = true;
  const fb = createFallbackBackend(primary, secondary);
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
  assert.deepEqual(ids(await secondary.getAll()), ["x"]);
  assert.deepEqual(ids(await fb.getAll()), ["x"]);
  assert.equal((await fb.get("x"))!.id, "x");
});

test("bertingkat (b): primer rusak total: getAll dan get tetap membaca sekunder", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.breakAll();
  const fb = createFallbackBackend(primary, secondary);
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
  assert.deepEqual(ids(await fb.getAll()), ["x"]);
  assert.equal((await fb.get("x"))!.id, "x");
});

test("bertingkat (b): status kembali 'utama' setelah put primer berikutnya berhasil", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.flags.put = true;
  const fb = createFallbackBackend(primary, secondary);
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
  primary.flags.put = false;
  await fb.put(doc("x", "2027-03-01T00:00:00.000Z"));
  assert.equal(fb.status(), "utama");
  assert.equal(await secondary.get("x"), null);
});

test("bertingkat (c): keduanya menolak: put menolak dengan StoreUnavailableError dan status 'gagal'", async () => {
  const primary = controllable();
  const secondary = controllable();
  primary.flags.put = true;
  secondary.flags.put = true;
  const fb = createFallbackBackend(primary, secondary);
  await assert.rejects(fb.put(doc("x", "2027-02-01T00:00:00.000Z")), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
});

test("bertingkat (c): status pulih dari 'gagal' ketika salah satu sisi kembali bisa menulis", async () => {
  const primary = controllable();
  const secondary = controllable();
  primary.breakAll();
  secondary.breakAll();
  const fb = createFallbackBackend(primary, secondary);
  await assert.rejects(fb.put(doc("x", "2027-02-01T00:00:00.000Z")), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
  secondary.repairAll();
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
});

test("bertingkat (d): primary null berperilaku seperti (b)", async () => {
  const secondary = createMemoryBackend();
  const fb = createFallbackBackend(null, secondary);
  assert.equal(fb.status(), "cadangan");
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
  assert.deepEqual(ids(await secondary.getAll()), ["x"]);
  assert.deepEqual(ids(await fb.getAll()), ["x"]);
  assert.equal((await fb.get("x"))!.id, "x");
  assert.equal(await fb.get("tidak-ada"), null);
  assert.equal(await fb.heal(), 0);
});

test("bertingkat (d): primary null dan sekunder menolak menjadi 'gagal'", async () => {
  const secondary = controllable();
  secondary.flags.put = true;
  const fb = createFallbackBackend(null, secondary);
  await assert.rejects(fb.put(doc("x", "2027-02-01T00:00:00.000Z")), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
});

test("bertingkat (e): getAll dengan id sama di dua sisi memilih diubah yang lebih baru; seri memilih primer", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(doc("lama-di-primer", "2027-01-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("lama-di-primer", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  await primary.put(doc("baru-di-primer", "2027-03-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("baru-di-primer", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  await primary.put(doc("seri", "2027-02-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("seri", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  await primary.put(doc("hanya-primer", "2027-02-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("hanya-sekunder", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  const fb = createFallbackBackend(primary, secondary);
  const all = Object.fromEntries((await fb.getAll()).map((d: Doc) => [d.id, d.dari]));
  assert.deepEqual(all, {
    "lama-di-primer": "sekunder",
    "baru-di-primer": "primer",
    seri: "primer",
    "hanya-primer": "primer",
    "hanya-sekunder": "sekunder",
  });
  assert.equal(((await fb.get("lama-di-primer")) as Doc).dari, "sekunder");
  assert.equal(((await fb.get("seri")) as Doc).dari, "primer");
});

test("bertingkat (f): heal menyalin dokumen yang hanya ada atau lebih baru di sekunder ke primer, menghapusnya dari sekunder", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await secondary.put(doc("hanya-sekunder", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  await primary.put(doc("lebih-baru-di-sekunder", "2027-01-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("lebih-baru-di-sekunder", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  await primary.put(doc("lebih-baru-di-primer", "2027-03-01T00:00:00.000Z", { dari: "primer" }));
  await secondary.put(doc("lebih-baru-di-primer", "2027-02-01T00:00:00.000Z", { dari: "sekunder-lama" }));
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(await fb.heal(), 2);
  assert.equal(((await primary.get("hanya-sekunder")) as Doc).dari, "sekunder");
  assert.equal(((await primary.get("lebih-baru-di-sekunder")) as Doc).dari, "sekunder");
  assert.equal(await secondary.get("hanya-sekunder"), null);
  assert.equal(await secondary.get("lebih-baru-di-sekunder"), null);
  assert.equal(((await primary.get("lebih-baru-di-primer")) as Doc).dari, "primer");
  assert.equal(
    ((await secondary.get("lebih-baru-di-primer")) as Doc).dari,
    "sekunder-lama",
    "salinan sekunder yang lebih lama tidak disalin dan tidak dihapus",
  );
  assert.equal(await fb.heal(), 0, "heal kedua tidak menemukan apa-apa");
});

test("bertingkat (f): heal yang berhasil mengembalikan status dari 'cadangan' ke 'utama'", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.flags.put = true;
  const fb = createFallbackBackend(primary, secondary);
  await fb.put(doc("x", "2027-02-01T00:00:00.000Z"));
  assert.equal(fb.status(), "cadangan");
  primary.repairAll();
  assert.equal(await fb.heal(), 1);
  assert.equal(fb.status(), "utama");
  assert.deepEqual(ids(await primary.inner.getAll()), ["x"]);
  assert.deepEqual(await secondary.getAll(), []);
});

test("bertingkat (f): bila primer gagal, heal memberi 0 dan sekunder tidak berubah", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await secondary.put(doc("x", "2027-02-01T00:00:00.000Z", { dari: "sekunder" }));
  primary.flags.put = true;
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(await fb.heal(), 0);
  assert.deepEqual(ids(await secondary.getAll()), ["x"]);
  primary.repairAll();
  primary.flags.getAll = true;
  assert.equal(await fb.heal(), 0);
  assert.deepEqual(ids(await secondary.getAll()), ["x"]);
});

test("bertingkat (f): dokumen yang gagal disalin ke primer tetap ada di sekunder", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await secondary.put(doc("a", "2027-02-01T00:00:00.000Z"));
  await secondary.put(doc("b", "2027-02-01T00:00:00.000Z"));
  const realPut = primary.put.bind(primary);
  primary.put = async (obj) => {
    if (obj.id === "b") throw new StoreUnavailableError("b gagal");
    return realPut(obj);
  };
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(await fb.heal(), 1);
  assert.equal((await primary.inner.get("a"))!.id, "a");
  assert.equal(await secondary.get("a"), null);
  assert.equal((await secondary.get("b"))!.id, "b");
});

test("bertingkat (g): get dan getAll mengabaikan kegagalan satu sisi, menolak hanya bila kedua sisi gagal", async () => {
  const primary = controllable();
  const secondary = controllable();
  await primary.inner.put(doc("p", "2027-02-01T00:00:00.000Z"));
  await secondary.inner.put(doc("s", "2027-02-01T00:00:00.000Z"));
  const fb = createFallbackBackend(primary, secondary);

  primary.breakAll();
  assert.deepEqual(ids(await fb.getAll()), ["s"]);
  assert.equal((await fb.get("s"))!.id, "s");
  assert.equal(await fb.get("p"), null);

  primary.repairAll();
  secondary.breakAll();
  assert.deepEqual(ids(await fb.getAll()), ["p"]);
  assert.equal((await fb.get("p"))!.id, "p");
  assert.equal(await fb.get("s"), null);

  primary.breakAll();
  await assert.rejects(fb.getAll(), StoreUnavailableError);
  await assert.rejects(fb.get("p"), StoreUnavailableError);
});

test("bertingkat (g): primary null dan sekunder gagal membaca menolak", async () => {
  const secondary = controllable();
  secondary.breakAll();
  const fb = createFallbackBackend(null, secondary);
  await assert.rejects(fb.getAll(), StoreUnavailableError);
  await assert.rejects(fb.get("x"), StoreUnavailableError);
});

test("bertingkat: delete menghapus di kedua sisi; kegagalan satu sisi ditolak setelah sisi lain dicoba", async () => {
  const primary = createMemoryBackend();
  const secondary = controllable();
  await primary.put(doc("x", "2027-02-01T00:00:00.000Z"));
  await secondary.inner.put(doc("x", "2027-01-01T00:00:00.000Z"));
  const fb = createFallbackBackend(primary, secondary);
  await fb.delete("x");
  assert.equal(await primary.get("x"), null);
  assert.equal(await secondary.inner.get("x"), null);

  await primary.put(doc("y", "2027-02-01T00:00:00.000Z"));
  secondary.flags.delete = true;
  await assert.rejects(fb.delete("y"), StoreUnavailableError);
  assert.equal(await primary.get("y"), null, "sisi yang sehat tetap dihapus");
});

test("bertingkat: dipakai lewat createRtStore, galat simpan 'gagal' sampai ke pemanggil dan status jujur", async () => {
  const primary = controllable();
  const secondary = controllable();
  primary.breakAll();
  secondary.breakAll();
  const fb = createFallbackBackend(primary, secondary);
  const store = createRtStore(fb, { now: fixedNow() });
  assert.equal(store.status(), "utama");
  await assert.rejects(store.save(makeRt()), StoreUnavailableError);
  assert.equal(store.status(), "gagal");
});

// ---------- bentrok salinan cadangan (D-058) ----------

const T1 = "2027-02-01T00:00:00.000Z";
const T2 = "2027-03-01T00:00:00.000Z";
const RT_ID = "2027-T1-03";
type Marked = Doc & { tanpaUtama?: boolean; art?: unknown[]; dicek?: string[] };

const filled = () => makeRt({ art: [{ ...createArtRow(), k3: 1 }], diubah: T1 });
const emptyMarked = () => ({ ...makeRt({ diubah: T2 }), tanpaUtama: true });
const markedOf = async (backend: Backend, id: string) => ((await backend.get(id)) as Marked | null)?.tanpaUtama;

/** Primer berisi RT 03 satu baris, sekunder berisi salinan bertanda RT 03 kosong yang lebih baru. */
async function conflicted() {
  const primary = controllable();
  const secondary = controllable();
  await primary.inner.put(filled());
  await secondary.inner.put(emptyMarked());
  return { primary, secondary, fb: createFallbackBackend(primary, secondary) };
}

test("bentrok: sesi tanpa primer membuat RT 03 kosong, heal = 0 dan data utama utuh", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(filled());
  await createRtStore(createFallbackBackend(null, secondary), { now: fixedNow(T2) }).save(makeRt());
  assert.equal(await markedOf(secondary, RT_ID), true);
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(await fb.heal(), 0);
  assert.equal(((await primary.get(RT_ID)) as Marked).art!.length, 1);
  assert.equal(await markedOf(secondary, RT_ID), true);
});

test("tanda: salinan bertanda tetap bertanda; salinan lama tanpa tanda tetap tanpa tanda", async () => {
  const secondary = createMemoryBackend();
  await secondary.put(doc("lama", T1));
  const fb = createFallbackBackend(null, secondary);
  await fb.put(doc("lama", T2));
  await fb.put(doc("baru", T1));
  await fb.put(doc("baru", T2));
  assert.equal(await markedOf(secondary, "lama"), undefined);
  assert.equal(await markedOf(secondary, "baru"), true);
});

test("bentrok: get dan getAll memakai primer walau salinan lebih baru", async () => {
  const { fb } = await conflicted();
  assert.equal(((await fb.get(RT_ID)) as Marked).art!.length, 1);
  assert.equal(((await fb.getAll()) as Marked[])[0].art!.length, 1);
});

test("bentrok: put sukses ke primer tidak menghapus salinan", async () => {
  const { secondary, fb } = await conflicted();
  await fb.put(filled());
  assert.equal(await markedOf(secondary, RT_ID), true);
});

test("bentrok: put gagal ke primer tidak menulis ke sekunder, status gagal", async () => {
  const { primary, secondary, fb } = await conflicted();
  primary.flags.put = true;
  await assert.rejects(fb.put(filled()), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
  assert.equal(((await secondary.get(RT_ID)) as Marked).art!.length, 0);
});

test("bentrok: primer gagal dibaca, put tidak menimpa salinan bertanda", async () => {
  const { primary, secondary, fb } = await conflicted();
  primary.breakAll();
  await assert.rejects(fb.put(filled()), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
  assert.equal(((await secondary.get(RT_ID)) as Marked).art!.length, 0);
});

test("salinan bertanda tanpa pasangan primer dipulihkan heal tanpa bidang tanpaUtama", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await secondary.put(emptyMarked());
  assert.equal(await createFallbackBackend(primary, secondary).heal(), 1);
  assert.equal("tanpaUtama" in (await primary.get(RT_ID))!, false);
  assert.equal(await secondary.get(RT_ID), null);
});

test("art dan dicek sama bukan bentrok: salinan boleh dibuang", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(filled());
  await secondary.put({ ...filled(), diubah: T2, tanpaUtama: true } as StoredDoc);
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(await fb.conflicts(), []);
  assert.equal(await fb.heal(), 0);
  assert.equal(await secondary.get(RT_ID), null);
});

test("conflicts dan resolve 'utama' menghapus salinan", async () => {
  const { primary, secondary, fb } = await conflicted();
  const list = await fb.conflicts();
  assert.deepEqual(ids(list), [RT_ID]);
  assert.equal((list[0].utama as Marked).art!.length, 1);
  assert.equal((list[0].cadangan as Marked).art!.length, 0);
  await fb.resolve(RT_ID, "utama");
  assert.equal(await secondary.get(RT_ID), null);
  assert.equal(((await primary.get(RT_ID)) as Marked).art!.length, 1);
});

test("resolve 'cadangan' menulis ke primer tanpa tanda lalu menghapus salinan", async () => {
  const { primary, secondary, fb } = await conflicted();
  await fb.resolve(RT_ID, "cadangan");
  const stored = (await primary.get(RT_ID)) as Marked;
  assert.equal(stored.art!.length, 0);
  assert.equal("tanpaUtama" in stored, false);
  assert.equal(await secondary.get(RT_ID), null);
});

test("resolve 'cadangan' gagal tulis: salinan tetap dan galat diteruskan", async () => {
  const { primary, secondary, fb } = await conflicted();
  primary.flags.put = true;
  await assert.rejects(fb.resolve(RT_ID, "cadangan"), StoreUnavailableError);
  assert.equal(await markedOf(secondary, RT_ID), true);
});

test("resolve id yang tidak bentrok melempar RangeError", async () => {
  const fb = createFallbackBackend(createMemoryBackend(), createMemoryBackend());
  await assert.rejects(fb.resolve(RT_ID, "utama"), RangeError);
});

test("createRtStore meneruskan conflicts dan resolve dengan hasil dinormalkan", async () => {
  const { secondary, fb } = await conflicted();
  const store = createRtStore(fb);
  const list = await store.conflicts();
  assert.equal(list[0].id, RT_ID);
  assert.equal("tanpaUtama" in list[0].cadangan, false);
  await store.resolve(RT_ID, "utama");
  assert.equal(await secondary.get(RT_ID), null);
  assert.deepEqual(await newStore().conflicts(), []);
  await assert.rejects(newStore().resolve(RT_ID, "utama"), RangeError);
});

// ---------- primer gagal ditulis dan dibaca (D-078) ----------

/** Primer gagal baca dan tulis, belum ada salinan cadangan. */
function sickPrimary() {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.breakAll();
  return { primary, secondary, fb: createFallbackBackend(primary, secondary) };
}

test("D-078: primer gagal tulis dan baca tanpa salinan: salinan bertanda, status cadangan", async () => {
  const { secondary, fb } = sickPrimary();
  await fb.put(emptyMarked());
  assert.equal(await markedOf(secondary, RT_ID), true);
  assert.equal(fb.status(), "cadangan");
});

test("D-078: salinan bertanda buatan instance ini bisa diperbarui selama primer gagal", async () => {
  const { secondary, fb } = sickPrimary();
  await fb.put(makeRt());
  await fb.put(filled());
  assert.equal(fb.status(), "cadangan");
  assert.equal(await markedOf(secondary, RT_ID), true);
  assert.equal(((await secondary.get(RT_ID)) as Marked).art!.length, 1);
});

test("D-078: salinan bertanda dari sesi lain tidak ditimpa, juga sesudah mengganti salinan sendiri", async () => {
  const { primary, secondary, fb } = sickPrimary();
  await fb.put(makeRt());
  // Instance lain menulis ulang salinan yang sama: bukan lagi milik instance ini.
  await secondary.put({ ...filled(), tanpaUtama: true } as StoredDoc);
  await assert.rejects(fb.put(makeRt()), StoreUnavailableError);
  await assert.rejects(createFallbackBackend(primary, secondary).put(makeRt()), StoreUnavailableError);
  assert.equal(fb.status(), "gagal");
  assert.equal(((await secondary.get(RT_ID)) as Marked).art!.length, 1);
});

// ---------- primer pulih di sesi yang sama (D-079) ----------

const artRows = async (backend: Backend) => ((await backend.get(RT_ID)) as Marked | null)?.art?.length ?? null;
const rtRows = (n: number, diubah = T2) => makeRt({ art: Array.from({ length: n }, () => ({ ...createArtRow(), k3: 1 })), diubah });

/** Primer berisi RT 03 satu baris; sesi ini menulis salinan `n` baris saat primer sakit, lalu primer pulih. */
async function recovered(n: number) {
  const { primary, secondary, fb } = sickPrimary();
  await primary.inner.put(filled());
  await fb.put(rtRows(n));
  primary.repairAll();
  return { primary, secondary, fb };
}

test("D-079: RT kosong tidak menimpa primer sesudah pulih; RT 03 masuk bentrok", async () => {
  const { primary, secondary, fb } = await recovered(0);
  await fb.put(rtRows(0));
  assert.equal(await artRows(primary.inner), 1);
  assert.equal(await markedOf(secondary, RT_ID), true);
  assert.equal(fb.status(), "cadangan");
  assert.deepEqual(ids(await fb.conflicts()), [RT_ID]);
});

test("D-079: edit lanjutan masuk salinan; pilih cadangan menghasilkan isi terakhir", async () => {
  const { primary, secondary, fb } = await recovered(2);
  await fb.put(rtRows(3));
  assert.equal(await artRows(primary.inner), 1);
  assert.equal(await artRows(secondary), 3);
  await fb.resolve(RT_ID, "cadangan");
  assert.equal(await artRows(primary.inner), 3);
});

test("D-079: primer bisa ditulis tetapi tidak bisa dibaca: salinan sendiri diperbarui, primer tidak disentuh", async () => {
  const { primary, secondary, fb } = sickPrimary();
  await primary.inner.put(filled());
  await fb.put(rtRows(0));
  primary.flags.put = false;
  await fb.put(rtRows(2));
  assert.equal(await artRows(primary.inner), 1);
  assert.equal(await artRows(secondary), 2);
  assert.equal(fb.status(), "cadangan");
});

test("D-079: isi primer sama atau RT belum ada di primer: tulis primer dan buang salinan", async () => {
  const same = await recovered(1);
  await same.fb.put(rtRows(1));
  assert.equal(await same.secondary.get(RT_ID), null);
  assert.equal(same.fb.status(), "utama");

  const absent = sickPrimary();
  await absent.fb.put(rtRows(2));
  absent.primary.repairAll();
  await absent.fb.put(rtRows(3));
  assert.equal(await artRows(absent.primary.inner), 3);
  assert.equal(await absent.secondary.get(RT_ID), null);
});

test("D-079: sesudah diakui, put menulis primer dan salinan dipertahankan", async () => {
  const { primary, secondary, fb } = await recovered(2);
  createRtStore(fb).acknowledge(RT_ID);
  await fb.put(rtRows(3));
  assert.equal(await artRows(primary.inner), 3);
  assert.equal(await artRows(secondary), 2);
  assert.equal(fb.status(), "utama");
});

test("D-078: salinan lama tanpa tanda tetap tanpa tanda; tulis gagal dengan baca berhasil tanpa tanda", async () => {
  const { secondary, fb } = sickPrimary();
  await secondary.put(filled() as StoredDoc);
  await fb.put(filled());
  assert.equal(await markedOf(secondary, RT_ID), undefined);

  const primary = controllable();
  const other = createMemoryBackend();
  primary.flags.put = true;
  await createFallbackBackend(primary, other).put(filled());
  assert.equal(await markedOf(other, RT_ID), undefined);
});

test("D-078: RT kosong dari sesi gagal baca dan tulis tidak menimpa RT berisi", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await primary.inner.put(filled());
  primary.breakAll();
  const sick = createRtStore(createFallbackBackend(primary, secondary), { now: fixedNow(T2) });
  await sick.save(makeRt());
  await sick.save(makeRt());
  primary.repairAll();
  const fb = createFallbackBackend(primary, secondary);
  assert.equal(await fb.heal(), 0);
  assert.equal(((await fb.get(RT_ID)) as Marked).art!.length, 1);
  assert.deepEqual(ids(await fb.conflicts()), [RT_ID]);
});

test("bertingkat: dipakai lewat createRtStore, RT tersimpan di cadangan tetap terbaca dan terekspor", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  primary.breakAll();
  const store = createRtStore(createFallbackBackend(primary, secondary), { now: fixedNow() });
  await store.save(makeRt());
  assert.equal(store.status(), "cadangan");
  assert.deepEqual(ids(await store.list()), ["2027-T1-03"]);
  assert.deepEqual(JSON.parse(await store.exportAll()).rts.map((rt: RtDoc) => rt.id), ["2027-T1-03"]);
});

// ---------- lembar BL di dokumen RT (D-103) ----------

const blOf = (harga: number) => ({
  "1-1": { bulan: 1 as const, lembar: 1, diubah: T1, rows: [{ ...createBlRow(), harga }] },
});
/** Dokumen tersimpan sebelum T-041: tanpa bidang `bl`. */
const tanpaBl = () => {
  const { bl: _bl, ...old } = filled();
  return old as StoredDoc;
};

test("createRt memuat bl kosong; normalizeRt menormalkan bl", () => {
  assert.deepEqual(makeRt().bl, {});
  assert.deepEqual(normalized(tanpaBl()).bl, {});
  const rt = normalized({ ...makeRt(), bl: { salah: blOf(5)["1-1"], "5-1": { bulan: 5, lembar: 1, rows: [] } } });
  assert.deepEqual(rt.bl, blOf(5));
});

test("bl: dokumen lama tanpa bl tidak bentrok dengan salinan ber-bl kosong", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(tanpaBl());
  await secondary.put({ ...filled(), tanpaUtama: true } as StoredDoc);
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(await fb.conflicts(), []);
});

test("bl: salinan yang hanya berbeda di bl tercatat bentrok dan tidak terhapus", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put({ ...filled(), bl: blOf(1000) } as StoredDoc);
  await secondary.put({ ...filled(), bl: blOf(2000), tanpaUtama: true } as StoredDoc);
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(ids(await fb.conflicts()), [RT_ID]);
  assert.equal(await fb.heal(), 0);
  await fb.put({ ...filled(), bl: blOf(1000) } as StoredDoc);
  assert.equal(await markedOf(secondary, RT_ID), true);
});

test("removeArtRow tidak menggeser atau menghapus kunci dicek berawalan BL", () => {
  const rt = {
    ...makeRt(),
    art: [createArtRow(), createArtRow()],
    dicek: ["BL1-1/A#0", "BL1-1/A#1", "A#0", "A#1"],
  };
  assert.deepEqual(removeArtRow(rt, 0).dicek, ["BL1-1/A#0", "BL1-1/A#1", "A#0"]);
});

test("bl: ekspor versi 2 pulang-pergi mempertahankan bl; impor versi 1 tetap diterima", async () => {
  const source = newStore();
  await source.save(rtWith("1", { bl: blOf(3000) }));
  const target = newStore();
  await target.importAll(await source.exportAll());
  assert.deepEqual((await target.get("2027-T1-01"))!.bl, blOf(3000));

  const { bl: _bl, ...old } = rtWith("2");
  const v1 = JSON.stringify({ app: "spkrt-toolkit", format: "lembar-bantu", versi: 1, diekspor: NOW_ISO, rts: [old] });
  assert.deepEqual(await target.importAll(v1), { ditambah: 1, diganti: 0, dilewati: 0, ditolak: 0 });
  assert.deepEqual((await target.get("2027-T1-02"))!.bl, {});
});

// ---------- entri HR di dokumen RT (D-105) ----------

const lkOf = (nilai: number) => ({
  hari: {
    1: [
      { kode: "0111001001", nama: "Beras", namaKual: "Medium", jumlah: 2, satuan: "kg", nilai, cara: 1 as const, pasar: 1 as const },
    ],
  },
  konversi: { "0111001001|kg": 1 },
  pasar: { "0111001001|1": 2 },
});
const LK_KOSONG = { hari: {}, konversi: {}, pasar: {} };
/** Dokumen tersimpan sebelum T-081: tanpa bidang `lk`. */
const tanpaLk = () => {
  const { lk: _lk, ...old } = filled();
  return old as StoredDoc;
};

test("createRt memuat lk kosong; normalizeRt menormalkan lk", () => {
  assert.deepEqual(makeRt().lk, LK_KOSONG);
  assert.deepEqual(normalized(tanpaLk()).lk, LK_KOSONG);
  const rt = normalized({ ...makeRt(), lk: { ...lkOf(5), nama: "Budi", hari: { ...lkOf(5).hari, 9: [] } } });
  assert.deepEqual(rt.lk, lkOf(5));
});

test("lk: dokumen lama tanpa lk tidak bentrok dengan salinan ber-lk kosong", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(tanpaLk());
  await secondary.put({ ...filled(), tanpaUtama: true } as StoredDoc);
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(await fb.conflicts(), []);
});

test("lk: salinan yang hanya berbeda di lk tercatat bentrok dan tidak terhapus", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put({ ...filled(), lk: lkOf(1000) } as StoredDoc);
  await secondary.put({ ...filled(), lk: lkOf(2000), tanpaUtama: true } as StoredDoc);
  const fb = createFallbackBackend(primary, secondary);
  assert.deepEqual(ids(await fb.conflicts()), [RT_ID]);
  assert.equal(await fb.heal(), 0);
  await fb.put({ ...filled(), lk: lkOf(1000) } as StoredDoc);
  assert.equal(await markedOf(secondary, RT_ID), true);
});

// ---------- normalisasi nomor ruta data lama (D-086) ----------

/** Dokumen tersimpan sebelum D-086: nomor ruta apa adanya, id mengikuti nomor itu. */
const legacy = (nomorRt: string, rows = 1, diubah = T1) =>
  ({
    id: `2027-T1-${nomorRt}`,
    tahun: 2027,
    triwulan: 1,
    nomorRt,
    art: Array.from({ length: rows }, () => ({ ...createArtRow(), k3: 1 })),
    dicek: [],
    dibuat: T1,
    diubah,
  }) as StoredDoc;

async function legacyStore(...docs: StoredDoc[]) {
  const backend = controllable();
  for (const item of docs) await backend.inner.put(item);
  return { backend, store: createRtStore(backend, { now: fixedNow(T2) }) };
}

const rowsById = async (store: ReturnType<typeof createRtStore>) =>
  Object.fromEntries((await store.list()).map((rt) => [rt.id, rt.art.length]));

test("migrate: -1 sendirian menjadi -01, diubah tetap; panggilan kedua tidak mengubah apa pun", async () => {
  const { backend, store } = await legacyStore(legacy("1"));
  assert.deepEqual(await store.migrate(), { dipindah: 1, bentrok: [] });
  const after = await backend.inner.getAll();
  assert.deepEqual(ids(after), ["2027-T1-01"]);
  assert.equal(after[0].diubah, T1);
  assert.equal((await store.get("2027-T1-01"))!.nomorRt, "01");
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual(await backend.inner.getAll(), after);
});

test("migrate: put gagal membiarkan dokumen lama utuh", async () => {
  const { backend, store } = await legacyStore(legacy("1"));
  backend.flags.put = true;
  await assert.rejects(store.migrate(), StoreUnavailableError);
  assert.deepEqual(await backend.inner.getAll(), [legacy("1")]);
});

test("migrate: -1 bersama -01 dibiarkan dan id -1 masuk bentrok", async () => {
  const { backend, store } = await legacyStore(legacy("1", 1), legacy("01", 2));
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: ["2027-T1-1"] });
  assert.deepEqual(await backend.inner.getAll(), [legacy("1", 1), legacy("01", 2)]);
});

test("migrate: dua nomor lama yang bertabrakan tanpa -01 keduanya dibiarkan", async () => {
  const { backend, store } = await legacyStore(legacy("1"), legacy("001"));
  const result = await store.migrate();
  assert.equal(result.dipindah, 0);
  assert.deepEqual([...result.bentrok].sort(), ["2027-T1-001", "2027-T1-1"]);
  assert.equal((await backend.inner.getAll()).length, 2);
});

test("bentrok nomor: list memuat keduanya dan get menemukan masing-masing", async () => {
  const { store } = await legacyStore(legacy("1", 1), legacy("01", 2));
  await store.migrate();
  assert.deepEqual(await rowsById(store), { "2027-T1-01": 2, "2027-T1-1": 1 });
  assert.equal((await store.get("2027-T1-1"))!.art.length, 1);
  assert.equal((await store.get("2027-T1-01"))!.art.length, 2);
});

test("bentrok nomor: save dan remove hanya mengenai dokumennya sendiri", async () => {
  const { store } = await legacyStore(legacy("1", 1), legacy("01", 2));
  const old = (await store.get("2027-T1-1"))!;
  await store.save(addArtRow(addArtRow(old)));
  assert.deepEqual(await rowsById(store), { "2027-T1-01": 2, "2027-T1-1": 3 });
  await store.save(addArtRow((await store.get("2027-T1-01"))!));
  assert.deepEqual(await rowsById(store), { "2027-T1-01": 3, "2027-T1-1": 3 });
  await store.remove("2027-T1-1");
  assert.deepEqual(await rowsById(store), { "2027-T1-01": 3 });

  const other = await legacyStore(legacy("1", 1), legacy("01", 2));
  await other.store.remove("2027-T1-01");
  assert.deepEqual(await rowsById(other.store), { "2027-T1-1": 1 });
});

test("bentrok nomor: ekspor lalu impor ke penyimpanan kosong memuat keduanya", async () => {
  const { store } = await legacyStore(legacy("1", 1), legacy("01", 2));
  for (const text of [await store.exportAll(), buildExport(await store.list(), fixedNow())]) {
    const target = newStore();
    assert.deepEqual(await target.importAll(text), { ditambah: 2, diganti: 0, dilewati: 0, ditolak: 0 });
    assert.deepEqual(await rowsById(target), { "2027-T1-01": 2, "2027-T1-1": 1 });
  }
});

test("impor cadangan lama: -1 tunggal digabung dengan -01 yang sudah dimigrasi", async () => {
  const { store } = await legacyStore(legacy("01", 2, T1));
  const text = buildExport([legacy("1", 3, T2)], fixedNow());
  assert.deepEqual(await store.importAll(text), { ditambah: 0, diganti: 1, dilewati: 0, ditolak: 0 });
  assert.deepEqual(await rowsById(store), { "2027-T1-01": 3 });
});

test("impor cadangan lama: -1 tunggal masuk ke -1 yang masih tersimpan, bukan membuat duplikat", async () => {
  const { store } = await legacyStore(legacy("1", 1, T1));
  const text = buildExport([legacy("1", 3, T2)], fixedNow());
  assert.deepEqual(await store.importAll(text), { ditambah: 0, diganti: 1, dilewati: 0, ditolak: 0 });
  assert.deepEqual(await rowsById(store), { "2027-T1-1": 3 });
});

test("migrate melewati id yang sedang bentrok utama/cadangan", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  await primary.put(legacy("1", 1));
  await secondary.put({ ...legacy("1", 2, T2), tanpaUtama: true } as StoredDoc);
  const store = createRtStore(createFallbackBackend(primary, secondary));
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual((await store.conflicts()).map((item) => [item.id, item.cadangan.art.length]), [["2027-T1-1", 2]]);
  assert.equal((await primary.get("2027-T1-1"))!.id, "2027-T1-1");
});

test("migrate tidak berbuat apa-apa bila penyimpanan utama gagal dibaca", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await primary.inner.put(legacy("01", 2));
  await secondary.put(legacy("1", 1));
  primary.flags.getAll = true;
  const store = createRtStore(createFallbackBackend(primary, secondary));
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual(await primary.inner.get("2027-T1-01"), legacy("01", 2));
  assert.deepEqual(await secondary.get("2027-T1-1"), legacy("1", 1));
});

test("migrate tanpa primer tidak mengubah cadangan, bentrok tetap terbaca sesudah primer kembali", async () => {
  const primary = createMemoryBackend();
  const secondary = createMemoryBackend();
  const marked = { ...legacy("1", 1, T2), tanpaUtama: true } as StoredDoc;
  await primary.put(legacy("1", 3));
  await secondary.put(marked);
  const blind = createRtStore(createFallbackBackend(null, secondary));
  assert.deepEqual(await blind.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual(await secondary.getAll(), [marked]);
  const fb = createFallbackBackend(primary, secondary);
  await fb.heal();
  assert.deepEqual((await createRtStore(fb).conflicts()).map((item) => item.id), ["2027-T1-1"]);
});

test("migrate: put primer gagal membiarkan dokumen lama dan tidak menulis ke cadangan", async () => {
  const primary = controllable();
  const secondary = createMemoryBackend();
  await primary.inner.put(legacy("1", 2));
  primary.flags.put = true;
  const store = createRtStore(createFallbackBackend(primary, secondary));
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual(await primary.inner.getAll(), [legacy("1", 2)]);
  assert.deepEqual(await secondary.getAll(), []);
  assert.deepEqual(await store.conflicts(), []);
});

test("migrate: hapus dokumen lama gagal membatalkan salinan baru", async () => {
  const primary = controllable();
  await primary.inner.put(legacy("1", 2));
  let fail = true;
  const flaky: Backend = {
    ...primary,
    delete: async (id) => {
      if (fail && id === "2027-T1-1") throw new Error("delete gagal");
      return primary.inner.delete(id);
    },
  };
  const store = createRtStore(createFallbackBackend(flaky, createMemoryBackend()));
  assert.deepEqual(await store.migrate(), { dipindah: 0, bentrok: [] });
  assert.deepEqual(await primary.inner.getAll(), [legacy("1", 2)]);
  fail = false;
  assert.deepEqual(await store.migrate(), { dipindah: 1, bentrok: [] });
  assert.deepEqual(ids(await primary.inner.getAll()), ["2027-T1-01"]);
});
