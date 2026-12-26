// T-029 (D-045): versi dan update aplikasi. Modul dimuat di dalam test agar fase merah gagal per test,
// bukan saat impor. Semua dependensi (fetch, storage, jam, service worker) diinjeksi dengan tiruan.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CheckOptions, ContainerLike, VersionStorage, WorkerLike } from "../src/services/app-update/app-update.ts";

type FetchInit = Parameters<NonNullable<CheckOptions["fetchImpl"]>>[1];
type FetchResult = Response | Error | (() => Response);
type Registration = Awaited<ReturnType<ContainerLike["getRegistration"]>>;
type OnMessage = (message: { type: string }, ports: MessagePort[]) => void;

const load = () => import("../src/services/app-update/app-update.ts");

const RELEASE_URL = "https://api.github.com/repos/pabrik-angka/spkrt-toolkit/releases/latest";
const HOUR = 3_600_000;
const T0 = 1_800_000_000_000;

function makeStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
  };
}

function makeClock(start = T0) {
  let current = start;
  return Object.assign(() => current, {
    advance: (ms: number) => {
      current += ms;
    },
  });
}

// fetch tiruan: antrean respons/galat per panggilan; mencatat URL dan opsi.
function makeFetch(...queue: FetchResult[]) {
  const calls: { url: string; init: FetchInit }[] = [];
  const fetchImpl = async (url: string, init: FetchInit) => {
    calls.push({ url: String(url), init });
    const next = (queue.length > 1 ? queue.shift() : queue[0])!;
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next() : next;
  };
  return Object.assign(fetchImpl, { calls });
}

const release = (tag: string, status = 200) => new Response(JSON.stringify({ tag_name: tag }), { status });
const NONE = { installed: null, latest: null, available: false };

test("1 cek pertama menyimpan tag terbaru sebagai terpasang: available false", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage();
  const now = makeClock();
  const fetchImpl = makeFetch(release("v1"));
  const result = await checkVersion({ fetchImpl, storage, now });
  assert.deepEqual(result, { installed: "v1", latest: "v1", available: false });
  assert.equal(fetchImpl.calls.length, 1);
  assert.equal(fetchImpl.calls[0].url, RELEASE_URL);
  assert.equal(storage.getItem("spkrt-app-version"), "v1");
  assert.deepEqual(JSON.parse(storage.getItem("spkrt-release-check")!), { tag: "v1", at: T0 });
});

test("2 sesudah jeda 3 600 000 ms tag v2 memberi available true dengan installed v1", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage();
  const now = makeClock();
  const fetchImpl = makeFetch(release("v1"), release("v2"));
  await checkVersion({ fetchImpl, storage, now });
  now.advance(HOUR);
  const result = await checkVersion({ fetchImpl, storage, now });
  assert.deepEqual(result, { installed: "v1", latest: "v2", available: true });
  assert.equal(fetchImpl.calls.length, 2);
  // Tag terpasang tidak berubah oleh cek; hanya markInstalled yang mengubahnya.
  assert.equal(storage.getItem("spkrt-app-version"), "v1");
  assert.deepEqual(JSON.parse(storage.getItem("spkrt-release-check")!), { tag: "v2", at: T0 + HOUR });
});

test("3 dalam jeda tidak memanggil fetch dan hasil tetap dari cek terakhir", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage();
  const now = makeClock();
  const fetchImpl = makeFetch(release("v1"), release("v2"));
  await checkVersion({ fetchImpl, storage, now });
  now.advance(HOUR - 1);
  const within = await checkVersion({ fetchImpl, storage, now });
  assert.deepEqual(within, { installed: "v1", latest: "v1", available: false });
  assert.equal(fetchImpl.calls.length, 1, "fetch tidak boleh dipanggil dalam jeda");
  now.advance(1);
  await checkVersion({ fetchImpl, storage, now });
  assert.equal(fetchImpl.calls.length, 2, "tepat di batas jeda harus mengecek lagi");
});

test("4 hasil cek dalam jeda tetap melaporkan update yang sudah ketahuan", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage();
  const now = makeClock();
  const fetchImpl = makeFetch(release("v1"), release("v2"));
  await checkVersion({ fetchImpl, storage, now });
  now.advance(HOUR);
  await checkVersion({ fetchImpl, storage, now });
  now.advance(60_000);
  const again = await checkVersion({ fetchImpl, storage, now });
  assert.deepEqual(again, { installed: "v1", latest: "v2", available: true });
  assert.equal(fetchImpl.calls.length, 2);
});

test("5 respons 404, 403, dan fetch yang melempar menghasilkan hasil kosong tanpa reject", async () => {
  const { checkVersion } = await load();
  for (const queue of [[release("v9", 404)], [release("v9", 403)], [new TypeError("Failed to fetch")]]) {
    const storage = makeStorage();
    const result = await checkVersion({ fetchImpl: makeFetch(...queue), storage, now: makeClock() });
    assert.deepEqual(result, NONE);
    assert.equal(storage.getItem("spkrt-app-version"), null, "kegagalan tidak boleh menyimpan versi terpasang");
  }
});

test("6 kegagalan tidak menghapus versi terpasang yang sudah tersimpan", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage();
  const now = makeClock();
  await checkVersion({ fetchImpl: makeFetch(release("v1")), storage, now });
  now.advance(HOUR);
  const result = await checkVersion({ fetchImpl: makeFetch(release("x", 403)), storage, now });
  assert.deepEqual(result, NONE);
  assert.equal(storage.getItem("spkrt-app-version"), "v1");
});

test("7 respons HTTP gagal dicatat sebagai percobaan (jeda satu jam), galat jaringan tidak", async () => {
  const { checkVersion } = await load();
  // 403 (mis. batas laju) tidak boleh diulang tiap aplikasi dibuka atau tiap peristiwa online.
  const storage = makeStorage();
  const now = makeClock();
  const blocked = makeFetch(release("v1", 403));
  await checkVersion({ fetchImpl: blocked, storage, now });
  now.advance(60_000);
  assert.deepEqual(await checkVersion({ fetchImpl: blocked, storage, now }), NONE);
  assert.equal(blocked.calls.length, 1, "403 harus menahan cek berikutnya selama jeda");
  now.advance(HOUR);
  await checkVersion({ fetchImpl: blocked, storage, now });
  assert.equal(blocked.calls.length, 2);

  // Jaringan putus: begitu tersambung lagi, cek harus boleh jalan segera.
  const storage2 = makeStorage();
  const down = makeFetch(new TypeError("Failed to fetch"), release("v1"));
  const now2 = makeClock();
  assert.deepEqual(await checkVersion({ fetchImpl: down, storage: storage2, now: now2 }), NONE);
  const back = await checkVersion({ fetchImpl: down, storage: storage2, now: now2 });
  assert.deepEqual(back, { installed: "v1", latest: "v1", available: false });
  assert.equal(down.calls.length, 2);
});

test("8 galat storage ditelan: tidak reject dan hasil tetap sah", async () => {
  const { checkVersion, markInstalled } = await load();
  const broken = {
    getItem() {
      throw new Error("diblokir");
    },
    setItem() {
      throw new Error("kuota");
    },
  };
  const result = await checkVersion({ fetchImpl: makeFetch(release("v1")), storage: broken, now: makeClock() });
  assert.deepEqual(result, { installed: "v1", latest: "v1", available: false });
  assert.doesNotThrow(() => markInstalled(broken, "v2"));
  // storage tidak ada sama sekali juga tidak boleh membuat reject.
  const none = await checkVersion({ fetchImpl: makeFetch(release("v1")), storage: undefined, now: makeClock() });
  assert.deepEqual(none, { installed: "v1", latest: "v1", available: false });
});

test("9 tag_name bukan string, kosong, atau lebih dari 40 karakter diperlakukan sebagai gagal", async () => {
  const { checkVersion } = await load();
  const bad = [
    new Response(JSON.stringify({ tag_name: 123 }), { status: 200 }),
    new Response(JSON.stringify({ tag_name: "" }), { status: 200 }),
    new Response(JSON.stringify({ tag_name: "   " }), { status: 200 }),
    new Response(JSON.stringify({ tag_name: "v".repeat(41) }), { status: 200 }),
    new Response(JSON.stringify({ tag_name: null }), { status: 200 }),
    new Response(JSON.stringify({}), { status: 200 }),
    new Response("bukan json", { status: 200 }),
  ];
  for (const response of bad) {
    const storage = makeStorage();
    const result = await checkVersion({ fetchImpl: makeFetch(response), storage, now: makeClock() });
    assert.deepEqual(result, NONE);
    assert.equal(storage.getItem("spkrt-app-version"), null);
  }
  const edge = "v".repeat(40);
  const ok = await checkVersion({ fetchImpl: makeFetch(release(edge)), storage: makeStorage(), now: makeClock() });
  assert.deepEqual(ok, { installed: edge, latest: edge, available: false });
});

test("10 markInstalled menyimpan tag sehingga cek berikutnya tidak lagi available", async () => {
  const { checkVersion, markInstalled } = await load();
  const storage = makeStorage();
  const now = makeClock();
  const fetchImpl = makeFetch(release("v1"), release("v2"));
  await checkVersion({ fetchImpl, storage, now });
  now.advance(HOUR);
  assert.equal((await checkVersion({ fetchImpl, storage, now })).available, true);
  markInstalled(storage, "v2");
  assert.equal(storage.getItem("spkrt-app-version"), "v2");
  now.advance(1000);
  assert.deepEqual(await checkVersion({ fetchImpl, storage, now }), { installed: "v2", latest: "v2", available: false });
});

// ---------- applyUpdate ----------

function makeWorker(state = "installed", onMessage?: OnMessage) {
  const listeners = new Map<string, () => void>();
  const worker = {
    state,
    posted: [] as unknown[],
    postMessage(message: unknown, ports?: Transferable[]) {
      worker.posted.push(message);
      onMessage?.(message as { type: string }, ports as MessagePort[]);
    },
    addEventListener(type: string, handler: () => void) {
      listeners.set(type, handler);
    },
    removeEventListener(type: string) {
      listeners.delete(type);
    },
    setState(next: string) {
      worker.state = next;
      listeners.get("statechange")?.();
    },
  };
  return worker;
}

function makeContainer({ controller = {}, registration }: { controller?: object | null; registration?: Registration } = {}) {
  const listeners = new Map<string, () => void>();
  return {
    controller: controller as WorkerLike | null,
    getRegistration: async () => registration,
    addEventListener: (type: string, handler: () => void) => listeners.set(type, handler),
    removeEventListener: (type: string) => listeners.delete(type),
    emit: (type: string) => listeners.get(type)?.(),
    hasListener: (type: string) => listeners.has(type),
  };
}

function makeReload() {
  const reload = Object.assign(
    (): void => {
      reload.count++;
    },
    { count: 0 },
  );
  return reload;
}

const replyShell = (ok: boolean): OnMessage => (message, ports) => {
  if (message.type === "refresh-shell") ports[0].postMessage({ ok });
};

test("11 applyUpdate tanpa controller memanggil reload dan mengembalikan true", async () => {
  const { applyUpdate } = await load();
  const reload = makeReload();
  const container = makeContainer({ controller: null });
  assert.equal(await applyUpdate({ container, reload }), true);
  assert.equal(reload.count, 1);
  // Tanpa service worker sama sekali (container tidak ada) sama saja.
  assert.equal(await applyUpdate({ container: undefined, reload }), true);
  assert.equal(reload.count, 2);
});

test("12 worker baru menunggu: kirim skip-waiting dan reload hanya saat controllerchange", async () => {
  const { applyUpdate } = await load();
  const waiting = makeWorker("installed");
  const active = makeWorker("activated", replyShell(true));
  const registration = { waiting, installing: null, active, update: async () => {} };
  const container = makeContainer({ registration });
  const reload = makeReload();
  const pending = applyUpdate({ container, reload });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(waiting.posted, [{ type: "skip-waiting" }]);
  assert.equal(active.posted.length, 0, "jalur refresh-shell tidak dipakai bila ada worker baru");
  assert.equal(reload.count, 0, "reload sebelum controllerchange memuat shell lama");
  container.emit("controllerchange");
  assert.equal(await pending, true);
  assert.equal(reload.count, 1);
  assert.equal(container.hasListener("controllerchange"), false, "pendengar harus dilepas");
});

test("13 worker baru masih installing: tunggu installed dulu, redundant berarti gagal tanpa reload", async () => {
  const { applyUpdate } = await load();
  const installing = makeWorker("installing");
  const registration = { waiting: null, installing, active: makeWorker("activated"), update: async () => {} };
  const container = makeContainer({ registration });
  const reload = makeReload();
  const pending = applyUpdate({ container, reload });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(installing.posted, [], "belum boleh skip-waiting sebelum installed");
  installing.setState("installed");
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(installing.posted, [{ type: "skip-waiting" }]);
  container.emit("controllerchange");
  assert.equal(await pending, true);
  assert.equal(reload.count, 1);

  // Instalasi gagal (mis. jaringan putus di tengah precache): worker redundant, shell lama utuh, tanpa reload.
  const failing = makeWorker("installing");
  const registration2 = { waiting: null, installing: failing, active: makeWorker("activated"), update: async () => {} };
  const reload2 = makeReload();
  const pending2 = applyUpdate({ container: makeContainer({ registration: registration2 }), reload: reload2 });
  await new Promise((resolve) => setTimeout(resolve, 10));
  failing.setState("redundant");
  assert.equal(await pending2, false);
  assert.equal(failing.posted.length, 0);
  assert.equal(reload2.count, 0);
});

test("14 tanpa worker baru: refresh-shell lewat port, reload hanya bila ok", async () => {
  const { applyUpdate } = await load();
  const okActive = makeWorker("activated", replyShell(true));
  const reloadOk = makeReload();
  const resultOk = await applyUpdate({
    container: makeContainer({ registration: { waiting: null, installing: null, active: okActive, update: async () => {} } }),
    reload: reloadOk,
  });
  assert.equal(resultOk, true);
  assert.deepEqual(okActive.posted, [{ type: "refresh-shell" }]);
  assert.equal(reloadOk.count, 1);

  const badActive = makeWorker("activated", replyShell(false));
  const reloadBad = makeReload();
  const resultBad = await applyUpdate({
    container: makeContainer({ registration: { waiting: null, installing: null, active: badActive, update: async () => {} } }),
    reload: reloadBad,
  });
  assert.equal(resultBad, false);
  assert.equal(reloadBad.count, 0, "shell gagal diperbarui: jangan reload");
});

test("15 refresh-shell tanpa balasan berakhir false sesudah batas waktu; update() yang menolak berarti false", async () => {
  const { applyUpdate } = await load();
  const silent = makeWorker("activated");
  const reload = makeReload();
  const timedOut = await applyUpdate({
    container: makeContainer({ registration: { waiting: null, installing: null, active: silent, update: async () => {} } }),
    reload,
    timeoutMs: 30,
  });
  assert.equal(timedOut, false);
  assert.equal(reload.count, 0);

  const offline = await applyUpdate({
    container: makeContainer({
      registration: {
        waiting: makeWorker("installed"),
        installing: null,
        active: makeWorker("activated"),
        update: async () => {
          throw new TypeError("Failed to update a ServiceWorker");
        },
      },
    }),
    reload,
  });
  assert.equal(offline, false);
  assert.equal(reload.count, 0);

  // Worker baru menunggu tetapi controllerchange tidak pernah datang: berhenti dengan false, tanpa reload.
  const stuck = await applyUpdate({
    container: makeContainer({
      registration: { waiting: makeWorker("installed"), installing: null, active: makeWorker("activated"), update: async () => {} },
    }),
    reload,
    timeoutMs: 30,
  });
  assert.equal(stuck, false);
  assert.equal(reload.count, 0);
});

test("16 versi tertanam sama dengan rilis -> available false walau simpanan lama", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage({ "spkrt-app-version": "v1" });
  const now = makeClock();
  const fetchImpl = makeFetch(release("v2"));
  const result = await checkVersion({ fetchImpl, storage, now, installed: "v2" } as CheckOptions & { installed?: string | null });
  assert.deepEqual(result, { installed: "v2", latest: "v2", available: false });
});

test("17 versi tertanam berbeda dari rilis -> available true dengan installed tertanam", async () => {
  const { checkVersion } = await load();
  const storage = makeStorage({ "spkrt-app-version": "v2" });
  const now = makeClock();
  const fetchImpl = makeFetch(release("v2"));
  const result = await checkVersion({ fetchImpl, storage, now, installed: "v1" } as CheckOptions & { installed?: string | null });
  assert.deepEqual(result, { installed: "v1", latest: "v2", available: true });
});

test("18 versi tertanam kosong atau null memakai spkrt-app-version dari storage", async () => {
  const { checkVersion } = await load();
  for (const installed of ["", "   ", null, undefined]) {
    const storage = makeStorage({ "spkrt-app-version": "v1" });
    const result = await checkVersion({
      fetchImpl: makeFetch(release("v2")),
      storage,
      now: makeClock(),
      installed,
    } as CheckOptions & { installed?: string | null });
    assert.deepEqual(result, { installed: "v1", latest: "v2", available: true });
  }
});
