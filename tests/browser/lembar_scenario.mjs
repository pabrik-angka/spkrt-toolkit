// Skenario browser T-036 (mode `webcheck run`): bukti nyata penyimpanan bertingkat RT Lembar Bantu
// (pages/lembar/rt-store.js) pada IndexedDB dan localStorage Chromium (D-054, D-055).
// Menjalankan: node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs
// Cek I1-I6 mengikuti Step 5 pada docs/superpowers/plans/2026-12-20-lembar-bantu-blok-iv1.md (Task 2).
// Skenario ini diperluas oleh T-038 (U1-U10), T-039 (V1-V6), T-040 (W1-W4), T-046 (X1-X14), T-047 (Y1-Y12):
// tambahkan grup baru sebelum G1 dengan pola `await group(id, [label...], async () => [[ok, detail], ...])`,
// dan buka sesi dengan `openSession(label, query)`.
export const name = "lembar_scenario";

const HARNESS = "tests/browser/lembar_check.html";

// Dipasang sebelum skrip halaman mana pun pada SETIAP navigasi. Kegagalan penyimpanan disimulasikan lewat
// parameter query: `idb=fail` membuat indexedDB.open melempar, `ls=fail` membuat localStorage.setItem melempar.
function failureSwitches() {
  const params = new URLSearchParams(location.search);
  if (params.get("idb") === "fail") {
    Object.defineProperty(IDBFactory.prototype, "open", {
      configurable: true,
      writable: true,
      value() {
        throw new DOMException("simulasi: IndexedDB diblokir", "SecurityError");
      },
    });
  }
  if (params.get("ls") === "fail") {
    Storage.prototype.setItem = function setItem() {
      throw new DOMException("simulasi: kuota localStorage penuh", "QuotaExceededError");
    };
  }
}

// Dipasang di halaman sesudah harness siap: pembantu untuk membuka penyimpanan bertingkat seperti layar kelak.
function installHelpers() {
  const t = {};
  t.lsKeys = () => Object.keys(localStorage).filter((key) => key.startsWith("spkrt-lembar-rt:"));
  t.reset = async () => {
    try {
      localStorage.clear();
    } catch {
      // diabaikan: sesi yang sengaja merusak storage tidak memanggil reset
    }
    await new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.deleteDatabase("spkrt-lembar");
      } catch {
        resolve();
        return;
      }
      const timer = setTimeout(() => reject(new Error("deleteDatabase tidak selesai (diblokir?)")), 8000);
      request.onsuccess = () => {
        clearTimeout(timer);
        resolve();
      };
      request.onerror = () => {
        clearTimeout(timer);
        reject(request.error);
      };
    });
  };
  t.sampleRt = () => {
    const rt = window.__lembar.createRt({ tahun: 2027, triwulan: 1, nomorRt: "03" });
    rt.art = [
      { k3: 1, k4: 1, k5: 40, k6: 2, k7: 2, k8: 5, k9: 5, k10: 1, k11: 1, k12: 1, k13: 1, k14: 1, k15: 1 },
      { k3: 2, k4: 2, k5: "?", k6: 1, k7: 2, k8: 4, k9: 4, k10: 1, k11: 2, k12: 2, k13: null, k14: null, k15: null },
    ];
    rt.dicek = ["S4-JENJANG-UMUR#1"];
    return rt;
  };
  t.openTiered = async () => {
    const L = window.__lembar;
    let primary = null;
    let primaryError = null;
    try {
      primary = await L.openIdbBackend();
    } catch (error) {
      primaryError = { name: error?.name ?? null, message: error?.message ?? null };
    }
    const secondary = L.createLocalStorageBackend(window.localStorage);
    const backend = L.createFallbackBackend(primary, secondary);
    const store = L.createRtStore(backend);
    Object.assign(t, { primary, secondary, backend, store, primaryError });
    return { primaryError };
  };
  window.__t = t;
}

export async function run({ page, baseUrl, timeout }) {
  const log = [];
  let pass = 0;
  let fail = 0;

  function record(id, label, ok, detail) {
    if (ok) pass++;
    else fail++;
    log.push(`${ok ? "PASS" : "FAIL"} ${id} ${label}${detail !== undefined ? ` | ${detail}` : ""}`);
  }

  // Satu grup = beberapa cek dari satu aksi; bila aksi melempar, semua cek grup itu dicatat FAIL.
  async function group(id, labels, fn) {
    let results;
    try {
      results = await fn();
    } catch (error) {
      const msg = String(error?.message ?? error).split("\n")[0];
      for (const label of labels) record(id, label, false, `aksi gagal: ${msg}`);
      return;
    }
    labels.forEach((label, i) => {
      const [ok, detail] = results[i];
      record(id, label, ok, detail);
    });
  }

  // Penyaring sinyal browser: skenario ini tidak mengizinkan galat apa pun. Kegagalan penyimpanan yang
  // disimulasikan harus ditangani kode (StoreUnavailableError), bukan bocor sebagai galat konsol atau halaman.
  const unexpected = [];
  const requests = [];
  page.on("request", (r) => requests.push({ url: r.url(), type: r.resourceType() }));
  page.on("requestfailed", (r) => unexpected.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`.trim()));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (/favicon\.ico/.test(msg.location()?.url ?? "")) return;
    unexpected.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (e) => unexpected.push(`pageerror: ${e.message}`));
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (new URL(res.url()).pathname === "/favicon.ico") return;
    unexpected.push(`http: ${res.status()} ${res.url()}`);
  });

  await page.addInitScript(failureSwitches);

  async function readyPage() {
    await page.waitForFunction(() => window.__ready === true, null, { timeout });
    await page.evaluate(installHelpers);
  }
  async function openSession(label, query = "") {
    await page.goto(`${baseUrl}/${HARNESS}?s=${label}${query}`, { waitUntil: "load", timeout });
    await readyPage();
    log.push(`--- sesi ${label}${query} ---`);
  }
  async function reloadSession() {
    await page.reload({ waitUntil: "load", timeout });
    await readyPage();
  }

  // ---------- I1: simpan, muat ulang, RT masih ada ----------
  await openSession("I1");
  await group(
    "I1",
    ["simpan RT lalu muat ulang halaman: RT masih ada dengan data utuh", "penyimpanan utama dipakai: status 'utama' dan tanpa salinan localStorage"],
    async () => {
      const before = await page.evaluate(async () => {
        const t = window.__t;
        await t.reset();
        const { primaryError } = await t.openTiered();
        const saved = await t.store.save(t.sampleRt());
        return { saved, primaryError, status: t.store.status(), keys: t.lsKeys() };
      });
      await reloadSession();
      const after = await page.evaluate(async () => {
        const t = window.__t;
        const { primaryError } = await t.openTiered();
        return { list: await t.store.list(), primaryError, status: t.store.status(), keys: t.lsKeys() };
      });
      const same = after.list.length === 1 && JSON.stringify(after.list[0]) === JSON.stringify(before.saved);
      const utama =
        before.primaryError === null &&
        after.primaryError === null &&
        before.status === "utama" &&
        after.status === "utama" &&
        before.keys.length === 0 &&
        after.keys.length === 0;
      return [
        [same, `jumlah=${after.list.length} sama=${same}`],
        [utama, `status=${before.status}/${after.status} lsKeys=${before.keys.length}/${after.keys.length} galatPrimer=${JSON.stringify(after.primaryError)}`],
      ];
    },
  );

  // ---------- I2: ekspor, hapus, impor ----------
  await openSession("I2");
  await group(
    "I2",
    ["ekspor, hapus, lalu impor: RT kembali persis seperti semula", "impor ulang berkas yang sama melewati RT (dilewati 1)"],
    async () => {
      const r = await page.evaluate(async () => {
        const t = window.__t;
        await t.reset();
        await t.openTiered();
        const saved = await t.store.save(t.sampleRt());
        const text = await t.store.exportAll();
        await t.store.remove(saved.id);
        const afterRemove = await t.store.list();
        const first = await t.store.importAll(text);
        const restored = await t.store.list();
        const second = await t.store.importAll(text);
        const parsed = JSON.parse(text);
        return { saved, afterRemoveCount: afterRemove.length, first, restored, second, meta: [parsed.app, parsed.format, parsed.versi] };
      });
      const back =
        r.afterRemoveCount === 0 &&
        r.first.ditambah === 1 &&
        r.first.diganti === 0 &&
        r.first.dilewati === 0 &&
        r.first.ditolak === 0 &&
        r.restored.length === 1 &&
        JSON.stringify(r.restored[0]) === JSON.stringify(r.saved) &&
        r.meta.join("|") === "spkrt-toolkit|lembar-bantu|1";
      return [
        [back, `setelahHapus=${r.afterRemoveCount} impor=${JSON.stringify(r.first)} meta=${r.meta.join("|")}`],
        [r.second.dilewati === 1 && r.second.ditambah === 0 && r.second.diganti === 0, `impor2=${JSON.stringify(r.second)}`],
      ];
    },
  );

  // ---------- I3: IndexedDB dipaksa gagal sebelum halaman dimuat ----------
  await openSession("I3pra");
  await page.evaluate(() => window.__t.reset());
  await openSession("I3", "&idb=fail");
  await group(
    "I3",
    [
      "indexedDB.open melempar: openIdbBackend menolak dengan StoreUnavailableError",
      "simpan tetap berhasil lewat localStorage: status 'cadangan' dan kunci cadangan ada",
      "muat ulang (IndexedDB masih gagal): RT masih ada, dibaca dari cadangan",
    ],
    async () => {
      const first = await page.evaluate(async () => {
        const t = window.__t;
        const direct = await window.__lembar.openIdbBackend().then(
          () => null,
          (error) => ({ name: error?.name ?? null }),
        );
        const { primaryError } = await t.openTiered();
        const statusBefore = t.store.status();
        const saved = await t.store.save(t.sampleRt());
        return { direct, primaryError, statusBefore, statusAfter: t.store.status(), keys: t.lsKeys(), saved };
      });
      await reloadSession();
      const second = await page.evaluate(async () => {
        const t = window.__t;
        await t.openTiered();
        return { list: await t.store.list(), status: t.store.status(), keys: t.lsKeys() };
      });
      const sameAfterReload = second.list.length === 1 && JSON.stringify(second.list[0]) === JSON.stringify(first.saved);
      return [
        [
          first.direct?.name === "StoreUnavailableError" && first.primaryError?.name === "StoreUnavailableError",
          `langsung=${JSON.stringify(first.direct)} bertingkat=${JSON.stringify(first.primaryError)}`,
        ],
        [
          first.statusBefore === "cadangan" &&
            first.statusAfter === "cadangan" &&
            first.keys.length === 1 &&
            first.keys[0] === "spkrt-lembar-rt:2027-T1-03",
          `status=${first.statusBefore}/${first.statusAfter} kunci=${JSON.stringify(first.keys)}`,
        ],
        [sameAfterReload && second.status === "cadangan", `jumlah=${second.list.length} sama=${sameAfterReload} status=${second.status}`],
      ];
    },
  );

  // ---------- I5: IndexedDB pulih, heal memindahkan RT ----------
  // Keadaan awal dibuat sendiri: RT hanya ada di localStorage (disimpan saat IndexedDB gagal), lalu halaman
  // dimuat dengan IndexedDB sehat.
  await openSession("I5pra");
  await page.evaluate(() => window.__t.reset());
  await openSession("I5pra2", "&idb=fail");
  let i5Saved = null;
  let i5SetupError = null;
  try {
    i5Saved = await page.evaluate(async () => {
      const t = window.__t;
      await t.openTiered();
      return t.store.save(t.sampleRt());
    });
  } catch (error) {
    i5SetupError = String(error?.message ?? error).split("\n")[0];
  }
  await openSession("I5");
  await group(
    "I5",
    [
      "sebelum heal: IndexedDB kosong dan RT hanya ada di localStorage",
      "heal() memberi 1: RT pindah ke IndexedDB dan kunci localStorage terhapus",
      "sesudah heal: status 'utama' dan RT tetap tunggal serta utuh di list",
    ],
    async () => {
      if (i5SetupError) throw new Error(`persiapan gagal (simpan saat IndexedDB gagal): ${i5SetupError}`);
      const r = await page.evaluate(async () => {
        const t = window.__t;
        const { primaryError } = await t.openTiered();
        const idbBefore = await t.primary.getAll();
        const keysBefore = t.lsKeys();
        const healed = await t.backend.heal();
        const idbAfter = await t.primary.getAll();
        const keysAfter = t.lsKeys();
        return { primaryError, idbBefore: idbBefore.length, keysBefore, healed, idbAfterIds: idbAfter.map((d) => d.id), keysAfter, status: t.store.status(), list: await t.store.list() };
      });
      return [
        [
          r.primaryError === null && r.idbBefore === 0 && r.keysBefore.length === 1,
          `galatPrimer=${JSON.stringify(r.primaryError)} idb=${r.idbBefore} lsKeys=${r.keysBefore.length}`,
        ],
        [
          r.healed === 1 && r.idbAfterIds.length === 1 && r.idbAfterIds[0] === i5Saved.id && r.keysAfter.length === 0,
          `healed=${r.healed} idb=${JSON.stringify(r.idbAfterIds)} lsKeys=${r.keysAfter.length}`,
        ],
        [
          r.status === "utama" && r.list.length === 1 && JSON.stringify(r.list[0]) === JSON.stringify(i5Saved),
          `status=${r.status} jumlah=${r.list.length}`,
        ],
      ];
    },
  );

  // ---------- I6: IndexedDB dan localStorage sama-sama gagal ----------
  await openSession("I6pra");
  await page.evaluate(() => window.__t.reset());
  await openSession("I6", "&idb=fail&ls=fail");
  await group(
    "I6",
    [
      "simulasi aktif: indexedDB.open dan localStorage.setItem sama-sama melempar",
      "save menolak dengan StoreUnavailableError (galat tidak ditelan)",
      "status() 'gagal' dan tidak ada RT yang tersimpan di penyimpanan mana pun",
    ],
    async () => {
      const r = await page.evaluate(async () => {
        const t = window.__t;
        let setItemThrows = false;
        try {
          localStorage.setItem("uji", "1");
        } catch {
          setItemThrows = true;
        }
        const { primaryError } = await t.openTiered();
        let saveError = null;
        try {
          await t.store.save(t.sampleRt());
        } catch (error) {
          saveError = { name: error?.name ?? null, message: error?.message ?? null };
        }
        return { setItemThrows, primaryError, saveError, status: t.store.status(), list: await t.store.list(), keys: t.lsKeys() };
      });
      return [
        [r.setItemThrows && r.primaryError?.name === "StoreUnavailableError", `setItemMelempar=${r.setItemThrows} primer=${JSON.stringify(r.primaryError)}`],
        [r.saveError?.name === "StoreUnavailableError", `galat=${JSON.stringify(r.saveError)}`],
        [r.status === "gagal" && r.list.length === 0 && r.keys.length === 0, `status=${r.status} jumlah=${r.list.length} lsKeys=${r.keys.length}`],
      ];
    },
  );

  // ---------- I4: tanpa permintaan jaringan selain berkas halaman ----------
  await group(
    "I4",
    ["selama seluruh skenario hanya ada permintaan same-origin untuk harness dan dua modul (tanpa fetch, XHR, atau pihak ketiga)"],
    async () => {
      const origin = new URL(baseUrl).origin;
      const allowedPaths = new Set(["/tests/browser/lembar_check.html", "/pages/lembar/rt-store.js", "/pages/lembar/art-model.js"]);
      const relevant = requests.filter((r) => new URL(r.url).pathname !== "/favicon.ico");
      const violations = relevant.filter((r) => {
        const url = new URL(r.url);
        return url.origin !== origin || !allowedPaths.has(url.pathname) || !["document", "script"].includes(r.type);
      });
      const uniquePaths = [...new Set(relevant.map((r) => new URL(r.url).pathname))].sort();
      return [
        [
          violations.length === 0 && uniquePaths.length === allowedPaths.size,
          violations.length ? `pelanggaran=${violations.map((r) => `${r.type} ${r.url}`).join(" ; ")}` : `jalur=${uniquePaths.join(",")} total=${relevant.length}`,
        ],
      ];
    },
  );

  // ---------- G1: sinyal browser ----------
  record("G1", "tidak ada sinyal browser tak terduga", unexpected.length === 0, unexpected.length ? unexpected.join(" ; ") : "bersih");
  log.push(`RESULT lembar_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
