// Skenario browser T-036 + T-038 + T-056 (mode `webcheck run` terhadap dist/ lewat WEBCHECK_ROOT=dist):
// bukti penyimpanan bertingkat RT Lembar Bantu pada IndexedDB dan localStorage Chromium (D-054, D-055, D-059),
// layar Dokumen S (U1-U10) dengan Theme Sky (.dark / light), serta baca RT format lama T-038 (U11).
// Menjalankan: WEBCHECK_ROOT=dist node tools/webcheck.mjs run tests/browser/lembar_scenario.mjs
export const name = "lembar_scenario";

const HARNESS = "index.html";
const GITHUB_API = "https://api.github.com/";
const GEMINI = "https://generativelanguage.googleapis.com/";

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
    const originalSetItem = Storage.prototype.setItem;
    // Dipakai U8b untuk "mencabut kegagalan" sebelum simpan ulang.
    window.__restoreLs = () => {
      Storage.prototype.setItem = originalSetItem;
    };
    Storage.prototype.setItem = function setItem() {
      throw new DOMException("simulasi: kuota localStorage penuh", "QuotaExceededError");
    };
  }
}

// Dijalankan di halaman index.html (T-038, U1-U10): menghapus data Lembar Bantu agar tiap sesi mulai bersih.
async function resetLembarStorage() {
  try {
    localStorage.clear();
  } catch {
    // diabaikan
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
}

// Menanam satu RT lewat penyimpanan bertingkat yang sama dengan layar (untuk U7/U9/U10 yang butuh data banyak).
async function seedRt({ tahun, triwulan, nomorRt, art }) {
  const L = window.__lembar;
  const primary = await L.openIdbBackend();
  const store = L.createRtStore(L.createFallbackBackend(primary, L.createLocalStorageBackend(localStorage)));
  const rt = L.createRt({ tahun, triwulan, nomorRt });
  rt.art = art.map((row) => L.normalizeRt({ tahun, triwulan, nomorRt, art: [row] }).art[0]);
  await store.save(rt);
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

export async function run({ page, context, baseUrl, timeout }) {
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
  const pendingIcons = new Set();
  const dbUrl = `${baseUrl}/data/master-komoditas.sqlite`;
  let appPhase = false;
  // D-029 opsi A (T-089): izin sempit ERR_ABORTED ikon manifest dan galat console-nya, dinilai di G1.
  const MAX_ICON_ABORTS = 3;
  const ICON_CONSOLE_PREFIX = "Error while trying to use the following icon from the Manifest: ";
  const manifestIconUrls = new Set(
    ["icon-192.png", "icon-512.png", "icon-maskable-512.png"].map((file) => `${baseUrl}/assets/icons/${file}`),
  );
  const iconAborts = [];
  const iconConsoleErrors = [];

  await context.route(`${GITHUB_API}**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ tag_name: "v1" }),
    }),
  );

  page.on("request", (r) => {
    requests.push({ url: r.url(), type: r.resourceType(), appPhase });
    if (r.url().startsWith(`${baseUrl}/assets/icons/icon-`)) pendingIcons.add(r);
  });
  page.on("requestfinished", (r) => {
    pendingIcons.delete(r);
  });
  page.on("requestfailed", (r) => {
    pendingIcons.delete(r);
    const err = r.failure()?.errorText ?? "";
    // Unduhan latar belakang shell (DB dan hierarchy.json) wajar dibatalkan oleh goto/reload skenario.
    if (err === "net::ERR_ABORTED" && (r.url() === dbUrl || r.url() === `${baseUrl}/data/hierarchy.json`)) return;
    // Font yang masih diunduh juga dibatalkan oleh goto/reload. 404 tetap tertangkap lewat "response".
    if (err === "net::ERR_ABORTED" && r.url().startsWith(`${baseUrl}/assets/`) && r.url().endsWith(".woff2")) return;
    if (err === "net::ERR_ABORTED" && manifestIconUrls.has(r.url())) {
      iconAborts.push(r.url());
      return;
    }
    unexpected.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error" || msg.location()?.url?.startsWith(GEMINI)) return;
    // Hanya /favicon.ico akar (pathname persis); assets/icons/favicon.ico tidak diizinkan.
    const source = msg.location()?.url;
    if (source && new URL(source).pathname === "/favicon.ico") return;
    if (msg.text().startsWith(ICON_CONSOLE_PREFIX)) {
      const iconUrl = msg.text().slice(ICON_CONSOLE_PREFIX.length).split(" ")[0];
      if (manifestIconUrls.has(iconUrl)) {
        iconConsoleErrors.push({ url: iconUrl, text: msg.text() });
        return;
      }
    }
    unexpected.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (e) => unexpected.push(`pageerror: ${e.message}`));
  page.on("response", (res) => {
    if (res.status() < 400 || res.url().startsWith(GEMINI)) return;
    if (new URL(res.url()).pathname === "/favicon.ico") return;
    unexpected.push(`http: ${res.status()} ${res.url()}`);
  });

  await page.addInitScript(failureSwitches);

  const settleIcons = async (maxMs = 2000) => {
    const deadline = Date.now() + maxMs;
    while (pendingIcons.size > 0 && Date.now() < deadline) {
      await page.waitForTimeout(50);
    }
  };
  async function readyPage() {
    await page.waitForFunction(() => window.__ready === true && Boolean(window.__lembar), null, { timeout });
    await page.evaluate(installHelpers);
  }
  async function openSession(label, query = "") {
    await settleIcons();
    await page.goto(`${baseUrl}/${HARNESS}?s=${label}${query}`, { waitUntil: "load", timeout });
    await readyPage();
    log.push(`--- sesi ${label}${query} ---`);
  }
  async function reloadSession() {
    await settleIcons();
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

  // ---------- I4: tanpa permintaan jaringan dari penyimpanan RT ----------
  await group(
    "I4",
    ["selama I1-I6 hanya ada permintaan same-origin/GitHub API shell (tanpa fetch rules atau pihak ketiga dari penyimpanan RT), dan tidak pernah ke jsdelivr"],
    async () => {
      const origin = new URL(baseUrl).origin;
      const relevant = requests.filter((r) => !r.appPhase && new URL(r.url).pathname !== "/favicon.ico");
      // Permintaan ke jsdelivr gagal di fase mana pun, termasuk saat aplikasi dimuat (D-083).
      const jsdelivr = requests.filter((r) => new URL(r.url).hostname === "cdn.jsdelivr.net");
      const violations = jsdelivr.concat(relevant.filter((r) => {
        if (r.url.startsWith(GITHUB_API)) return false;
        const url = new URL(r.url);
        if (url.origin !== origin) return true;
        return url.pathname.includes("/rules/");
      }));
      const uniquePaths = [...new Set(relevant.filter((r) => new URL(r.url).origin === origin).map((r) => new URL(r.url).pathname))].sort();
      return [
        [
          violations.length === 0 && uniquePaths.includes("/index.html"),
          violations.length ? `pelanggaran=${violations.map((r) => `${r.type} ${r.url}`).join(" ; ")}` : `jalur=${uniquePaths.join(",")} total=${relevant.length}`,
        ],
      ];
    },
  );

  // ---------- U1-U10 (T-038): layar Dokumen S pada index.html asli ----------
  // Ditaruh SESUDAH I4 agar I4 tetap hanya melihat request harness. Tiap sesi dimulai dari penyimpanan bersih.
  appPhase = true;
  await page.setViewportSize({ width: 390, height: 844 });
  const ACT = 8000;
  const role = (value) => `[data-role="${value}"]`;
  const at = (value) => page.locator(role(value));
  const findings = (level) => page.locator(`${role("s-finding")}[data-level="${level}"]`);
  const cell = (row, col) => at("s-art-row").nth(row).locator(role(`s-cell-${col}`));
  const until = async (fn, ms = ACT) => {
    const end = Date.now() + ms;
    let last;
    while (Date.now() < end) {
      last = await fn();
      if (last) return last;
      await page.waitForTimeout(50);
    }
    return last;
  };
  const summaryText = () =>
    until(async () => {
      const text = ((await at("s-summary").first().innerText().catch(() => "")) ?? "").trim();
      return /^\d+ error, \d+ peringatan$/.test(text) ? text : "";
    });
  const openDrawer = async () => {
    // Drawer yang sedang menutup masih "terlihat"; tunggu sampai lepas sebelum memeriksa.
    await page.locator('[data-slot="sheet-content"][data-ending-style]').waitFor({ state: "detached", timeout: ACT });
    if (!(await at("nav-ruta-add").isVisible().catch(() => false))) {
      await at("menu-button").click({ timeout: ACT });
      await at("nav-ruta-add").waitFor({ state: "visible", timeout: ACT });
    }
    // Daftar RUTA dimuat tak serempak sesudah drawer pertama kali dibuka.
    await page.waitForTimeout(400);
  };
  const closeOverlays = async () => {
    for (let i = 0; i < 3 && (await at("nav-ruta-add").count()) > 0; i += 1) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
    }
  };
  const listRuta = async () => {
    await openDrawer();
    const items = await at("nav-ruta").evaluateAll((nodes) =>
      nodes.map((n) => ({ id: n.getAttribute("data-id"), nomor: n.getAttribute("data-nomor"), text: n.textContent.replace(/\s+/g, " ") })),
    );
    await closeOverlays();
    return items;
  };
  const clickRtArt = async (ruta) => {
    if ((await ruta.getAttribute("aria-expanded")) !== "true") await ruta.click({ timeout: ACT });
    await at("nav-art").click({ timeout: ACT });
    await at("nav-art").waitFor({ state: "detached", timeout: ACT });
  };
  const ROMAN = ["I", "II", "III", "IV"];
  const runningTriwulan = () =>
    page.evaluate(() => {
      const d = new Date();
      return d.getFullYear() < 2027 ? 1 : d.getFullYear() > 2027 ? 4 : Math.floor(d.getMonth() / 3) + 1;
    });
  const openDashboard = async () => {
    await openDrawer();
    await at("nav-dashboard").click({ timeout: ACT });
    await at("dash-triwulan").waitFor({ state: "visible", timeout: ACT });
  };
  const dashQuarterBtn = (q) => page.locator(`${role("dash-triwulan")} button[data-triwulan="${q}"]`);
  const openApp = async (label, { query = "", open = true } = {}) => {
    await settleIcons();
    await page.goto(`${baseUrl}/${HARNESS}?s=${label}${query}`, { waitUntil: "load", timeout });
    await page.waitForFunction(() => window.__ready === true && Boolean(window.__lembar), null, { timeout });
    await page.evaluate(resetLembarStorage);
    if (open) await openDashboard();
  };
  const pick = async (triwulan) => {
    if (!(await at("dash-triwulan").isVisible().catch(() => false))) await openDashboard();
    const btn = dashQuarterBtn(triwulan);
    if ((await btn.getAttribute("aria-pressed")) === "true") return;
    const running = await runningTriwulan();
    await btn.click({ timeout: ACT });
    if (triwulan !== running) {
      await at("dash-periode-dialog").waitFor({ state: "visible", timeout: ACT });
      await at("dash-periode-confirm").click({ timeout: ACT });
      await at("dash-periode-dialog").waitFor({ state: "detached", timeout: ACT });
    }
    await until(async () => (await btn.getAttribute("aria-pressed")) === "true");
  };
  const addRt = async (nomor) => {
    await openDrawer();
    await at("nav-ruta-add").click({ timeout: ACT });
    await at("nav-ruta-nomor").fill(nomor);
    await at("nav-ruta-save").click({ timeout: ACT });
    await page.waitForTimeout(300);
  };
  const openRtFromList = async (nomor) => {
    await openDrawer();
    await clickRtArt(page.locator(`${role("nav-ruta")}[data-nomor="${nomor}"]`).first());
    await at("s-art-add").waitFor({ state: "visible", timeout: ACT }).catch(async (error) => {
      // Dengan draf scan, pindah RUTA berhenti di dialog buang draf.
      if ((await at("s-discard-dialog").count()) === 0) throw error;
    });
  };
  // D-092: ekspor/impor ada di kartu Cadangan Dashboard. "Tutup" = kembali ke Keterangan ART bila berasal dari sana.
  let backToArt = false;
  const openCadangan = async ({ discard = false } = {}) => {
    backToArt = await at("panel-art").isVisible();
    await openDrawer();
    await at("nav-dashboard").click({ timeout: ACT });
    if (discard) await at("s-discard-ok").click({ timeout: ACT });
    await at("dash-export").waitFor({ state: "visible", timeout: ACT });
    await page.waitForTimeout(600);
  };
  const closeCadangan = async () => {
    if (!backToArt) return;
    await openDrawer();
    await at("nav-art").first().click({ timeout: ACT });
    await at("panel-art").waitFor({ state: "visible", timeout: ACT });
  };
  const fillRow = async (row, values) => {
    for (const [col, value] of Object.entries(values)) await cell(row, col).fill(value, { timeout: ACT });
  };
  const reloadApp = async () => {
    await settleIcons();
    await page.reload({ waitUntil: "load", timeout });
    await page.waitForFunction(() => window.__ready === true && Boolean(window.__lembar), null, { timeout });
    await pick(1);
  };
  const beforeUnloadPrevented = () =>
    page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  const lsKeys = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("spkrt-lembar-rt:")));
  const drainAnimations = async (locator) => {
    await locator.evaluate(async (node) => {
      const waitFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
      await waitFrame();
      await waitFrame();
      for (let round = 0; round < 30; round += 1) {
        const active = node
          .getAnimations({ subtree: true })
          .filter((a) => a.playState !== "finished" && a.playState !== "idle");
        if (active.length === 0) break;
        await Promise.allSettled(active.map((a) => a.finished));
        await waitFrame();
      }
    });
  };
  const ratioOf = async (locator) => {
    await drainAnimations(locator);
    return locator.evaluate((node) => {
      const style = getComputedStyle(node);
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const [a, b] = [style.color, style.backgroundColor].map((value) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, bl, alpha] = ctx.getImageData(0, 0, 1, 1).data;
        if (alpha !== 255) throw new Error(`warna tidak opak: ${value}`);
        const lin = [r, g, bl].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      });
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  };
  // Semua kontrol Dokumen S yang dirender harus >= 44 x 44 px; `required` menjaga cek tidak lulus hampa.
  const touchCheck = async (required) => {
    const all = await page.evaluate(() =>
      [...document.querySelectorAll('#app-keterangan-art :is(button, input, select), [data-role="dash-cadangan"] :is(button, input, select)')]
        .map((n) => {
          const r = n.getBoundingClientRect();
          return { name: n.getAttribute("data-role") ?? n.tagName, w: Math.round(r.width), h: Math.round(r.height) };
        })
        .filter((c) => c.w > 0 || c.h > 0),
    );
    const small = all.filter((c) => c.w < 44 || c.h < 44);
    const missing = required.filter((name) => !all.some((c) => c.name === name));
    return [small.length === 0 && missing.length === 0, `kontrol=${all.length} kecil=${JSON.stringify(small)} hilang=${JSON.stringify(missing)}`];
  };

  // ----- U1: panel terpasang saat dibuka, status penyimpanan tampil, bawaan tahun dan triwulan -----
  await group(
    "U1",
    [
      "sebelum Dashboard dibuka belum ada dash-triwulan; sesudahnya Dashboard memuat dash-triwulan, kartu 'Ruta didata', dan sesudah tambah RUTA panel ART & LK sesuai",
      "tanpa input tahun dan tanpa s-triwulan di ART; triwulan bawaan mengikuti periode tahun 2027",
      "toast s-store-toast tampil dengan data-state 'utama' (IndexedDB sehat)",
    ],
    async () => {
      await openApp("U1", { open: false });
      const mountedBefore = await at("dash-triwulan").count();
      await openDashboard();
      const dashText = await page.locator(role("panel-dashboard")).innerText();
      const expected = await page.evaluate(() => {
        const d = new Date();
        const q = d.getFullYear() < 2027 ? 1 : d.getFullYear() > 2027 ? 4 : Math.floor(d.getMonth() / 3) + 1;
        return { tahun: 0, triwulan: String(q) };
      });
      const activeBeforeRt = await page.locator(`${role("dash-triwulan")} button[aria-pressed="true"]`).getAttribute("data-triwulan");
      await addRt("01");
      await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
      const panelS = await page.locator(role("panel-art")).innerText();
      const panelLk = await page.locator(role("panel-lk")).textContent();
      const got = { tahun: await at("s-tahun").count(), sTriwulan: await at("s-triwulan").count(), triwulan: activeBeforeRt };
      const status = at("s-store-toast");
      const state = await until(() => status.getAttribute("data-state").catch(() => null));
      return [
        [
          mountedBefore === 0 && dashText.includes("Triwulan") && dashText.includes("Ruta didata") && panelS.includes("Keterangan ART") && panelLk.includes("Belum tersedia"),
          `sebelum=${mountedBefore} dash="${dashText.slice(0, 40).replace(/\s+/g, " ")}" panelS="${panelS.slice(0, 40).replace(/\s+/g, " ")}" panelLk=${panelLk.includes("Belum tersedia")}`,
        ],
        [got.tahun === expected.tahun && got.sTriwulan === 0 && got.triwulan === expected.triwulan, `dapat=${JSON.stringify(got)} harap=${JSON.stringify(expected)}`],
        [state === "utama" && (await status.isVisible()), `state=${state}`],
      ];
    },
  );

  // ----- U2 dan U3: tambah RT, tetap ada setelah muat ulang, nomor ganda ditolak -----
  await group(
    "U2",
    ["tambah RT 03 triwulan 1: muncul di s-rt-list dengan jumlah error dan peringatan", "RT 03 tetap ada setelah muat ulang halaman"],
    async () => {
      await openApp("U2", { open: false });
      await pick(1);
      await addRt("03");
      await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
      const text = await until(async () => {
        const t = (await listRuta()).find((r) => r.nomor === "03")?.text ?? "";
        return /RUTA 03.*\d+ (error|peringatan)/.test(t) ? t : "";
      });
      await reloadApp();
      const again = await until(async () => (await listRuta()).filter((r) => r.nomor === "03").length === 1);
      return [
        [Boolean(text), `teks="${text}"`],
        [again === true, `sesudahMuatUlang=${again}`],
      ];
    },
  );
  await group("U3", ["nomor ganda ditolak dengan pesan", "tidak ada RT kedua di s-rt-list"], async () => {
    await addRt("03");
    const message = await until(async () => {
      const t = ((await at("nav-ruta-msg").first().innerText().catch(() => "")) ?? "").trim();
      return /sudah ada/i.test(t) ? t : "";
    });
    await at("nav-ruta-cancel").click({ timeout: ACT });
    await closeOverlays();
    const count = (await listRuta()).length;
    return [
      [Boolean(message), `pesan="${message}"`],
      [count === 1, `jumlahRt=${count}`],
    ];
  });

  // ----- U4: isi baris, temuan error -----
  // Plan menyebut k3=1,k4=1,k5=30,k6=2 saja untuk "0 error", tetapi umur 30 mewajibkan k7 (S4-SEKOLAH-ISI) dan
  // k12 (S4-KERJA-ISI) di rules/blok-iv1.json; baris sah memakai k7=1 dan k12=2 (ruling dicatat di Bukti).
  await group(
    "U4",
    ["baris sah (k3=1,k4=1,k5=30,k6=2,k7=1,k12=2): s-summary '0 error'", "k5=2 dengan k7=2: muncul s-finding level error bertuliskan 'Error'"],
    async () => {
      await openRtFromList("03");
      await at("s-art-add").click({ timeout: ACT });
      await fillRow(0, { k3: "1", k4: "1", k5: "30", k6: "2", k7: "1", k12: "2" });
      const valid = await summaryText();
      await fillRow(0, { k5: "2", k7: "2" });
      const errorText = await until(async () => (await findings("error").count()) > 0 && (await findings("error").first().innerText()));
      const after = await summaryText();
      return [
        [valid === "0 error, 0 peringatan", `summary="${valid}"`],
        [typeof errorText === "string" && /Error/.test(errorText) && !/^0 error/.test(after), `finding="${String(errorText).replace(/\s+/g, " ").slice(0, 80)}" summary="${after}"`],
      ];
    },
  );

  // ----- U5: sel "?" hanya menghasilkan warning TAK-TERBACA -----
  await group("U5", ["sel diisi huruf (jadi '?'): satu warning TAK-TERBACA dan nol error baru"], async () => {
    await fillRow(0, { k5: "30", k7: "1" });
    const clean = await summaryText();
    await fillRow(0, { k6: "x" });
    const summary = await until(async () => ((await summaryText()) === "0 error, 1 peringatan" ? "0 error, 1 peringatan" : ""));
    const tak = page.locator(`${role("s-finding")}[data-key^="TAK-TERBACA"]`);
    const errors = await findings("error").count();
    return [[clean === "0 error, 0 peringatan" && summary === "0 error, 1 peringatan" && (await tak.count()) === 1 && (await tak.first().getAttribute("data-level")) === "warning" && errors === 0, `awal="${clean}" sesudah="${summary}" tak=${await tak.count()} error=${errors}`]];
  });

  // ----- U6: "Sudah dicek" hanya untuk warning, bertahan setelah muat ulang -----
  await group(
    "U6",
    ["warning punya tombol 'Sudah dicek'; setelah ditekan hilang dari hitungan dan s-finding", "tanda tetap ada setelah muat ulang halaman", "temuan error tidak punya tombol 'Sudah dicek'"],
    async () => {
      const tak = page.locator(`${role("s-finding")}[data-key^="TAK-TERBACA"]`);
      await tak.first().locator(role("s-finding-dismiss")).click({ timeout: ACT });
      const afterDismiss = await until(async () => ((await summaryText()) === "0 error, 0 peringatan" ? "ok" : ""));
      const gone = (await tak.count()) === 0;
      await reloadApp();
      await openRtFromList("03");
      const persisted = await summaryText();
      const goneAgain = (await tak.count()) === 0;
      await fillRow(0, { k5: "2", k7: "2" });
      await until(async () => (await findings("error").count()) > 0);
      const errorCount = await findings("error").count();
      const dismissOnError = await page.locator(`${role("s-finding")}[data-level="error"] ${role("s-finding-dismiss")}`).count();
      return [
        [afterDismiss === "ok" && gone, `sesudahDicek=${afterDismiss} hilang=${gone}`],
        [persisted === "0 error, 0 peringatan" && goneAgain, `sesudahMuatUlang="${persisted}" hilang=${goneAgain}`],
        [errorCount > 0 && dismissOnError === 0, `error=${errorCount} tombolPadaError=${dismissOnError}`],
      ];
    },
  );

  // ----- U7: menghapus baris tidak memindahkan tanda "sudah dicek" ke ART lain -----
  await group("U7", ["hapus baris 1 dari dua baris yang berwarning: tanda dicek baris 1 tidak pindah ke baris yang tersisa"], async () => {
    await addRt("04");
    await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
    await at("s-art-add").click({ timeout: ACT });
    await at("s-art-add").click({ timeout: ACT });
    await fillRow(0, { k5: "10", k8: "4" });
    await fillRow(1, { k5: "10", k8: "4" });
    const w0 = page.locator(`${role("s-finding")}[data-key="S4-JENJANG-UMUR#0"]`);
    const w1 = page.locator(`${role("s-finding")}[data-key="S4-JENJANG-UMUR#1"]`);
    const both = (await w0.count()) === 1 && (await w1.count()) === 1;
    await w0.locator(role("s-finding-dismiss")).click({ timeout: ACT });
    const onlyOneLeft = (await w0.count()) === 0 && (await w1.count()) === 1;
    // Hapus butuh dua ketukan (penjaga salah ketuk): ketukan pertama menandai, kedua menghapus.
    await at("s-art-row").nth(0).locator(role("s-art-remove")).click({ timeout: ACT });
    await at("s-art-row").nth(0).locator(role("s-art-remove")).click({ timeout: ACT });
    await until(async () => (await at("s-art-row").count()) === 1);
    const rows = await at("s-art-row").count();
    const remaining = await until(async () => (await w0.count()) === 1);
    const visibleDismiss = (await w0.locator(role("s-finding-dismiss")).count()) === 1;
    const checked = await page.locator(role("s-finding-checked")).count();
    return [[both && onlyOneLeft && rows === 1 && remaining === true && visibleDismiss && checked === 0, `awal=${both} satuTersisa=${onlyOneLeft} baris=${rows} peringatanBaris1Muncul=${remaining} tombol=${visibleDismiss} sudahDicek=${checked}`]];
  });

  // ----- U8: IndexedDB gagal -> penyimpanan cadangan -----
  await group(
    "U8",
    ["indexedDB.open dipaksa gagal: s-store-status data-state 'cadangan' dengan teks penyimpanan cadangan", "RT tetap bisa ditambah, tersimpan di localStorage, dan bertahan setelah muat ulang"],
    async () => {
      await openApp("U8", { query: "&idb=fail" });
      await pick(1);
      await addRt("05");
      await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
      const status = at("s-store-status");
      const state = await until(() => status.getAttribute("data-state").catch(() => null));
      const text = ((await status.innerText()) ?? "").replace(/\s+/g, " ");
      const stateAfter = await status.getAttribute("data-state");
      const keys = await lsKeys();
      await reloadApp();
      const back = await until(async () => (await listRuta()).filter((r) => r.nomor === "05").length === 1);
      return [
        [state === "cadangan" && /cadangan/i.test(text), `state=${state} teks="${text.slice(0, 90)}"`],
        [stateAfter === "cadangan" && keys.includes("spkrt-lembar-rt:2027-T1-05") && back === true, `sesudahTambah=${stateAfter} kunci=${JSON.stringify(keys)} setelahMuatUlang=${back}`],
      ];
    },
  );

  // ----- U8b: IndexedDB dan localStorage sama-sama gagal -----
  await group(
    "U8b",
    [
      "simpan gagal di kedua tingkat: s-store-status data-state 'gagal' terlihat dan RT tetap di layar",
      "isian tetap bisa diedit di layar (k5=33 bertahan)",
      "s-fail-download menghasilkan berkas JSON berisi RT yang ada di layar",
      "s-fail-copy menyalin RT yang sama",
      "peringatan beforeunload hanya selama belum tersimpan; s-fail-retry setelah kegagalan dicabut menyimpan (status 'cadangan') dan melepas peringatan",
      "saat status gagal semua kontrol, termasuk s-fail-download, s-fail-copy, dan s-fail-retry, >= 44 px",
    ],
    async () => {
      await openApp("U8b", { query: "&idb=fail&ls=fail" });
      await pick(1);
      const status = at("s-store-status");
      const preventedBefore = await beforeUnloadPrevented();
      await addRt("06");
      const failed = await until(async () => ((await status.getAttribute("data-state")) === "gagal" ? "gagal" : ""));
      await at("s-art-add").click({ timeout: ACT });
      await fillRow(0, { k5: "33" });
      const value = await cell(0, "k5").inputValue();
      const stillFailed = (await status.getAttribute("data-state")) === "gagal";
      const rtOnScreen = (await listRuta()).filter((r) => r.nomor === "06").length;
      const preventedDuring = await beforeUnloadPrevented();

      const failTargets = await touchCheck([
        "s-fail-download",
        "s-fail-copy",
        "s-fail-retry",
        "s-art-add",
        "s-art-remove",
        "s-cell-k3",
      ]);

      const [download] = await Promise.all([page.waitForEvent("download", { timeout: ACT }), at("s-fail-download").click({ timeout: ACT })]);
      const { readFile } = await import("node:fs/promises");
      const fileText = await readFile(await download.path(), "utf8");
      const file = JSON.parse(fileText);
      const fileOk =
        file.app === "spkrt-toolkit" &&
        file.format === "lembar-bantu" &&
        Array.isArray(file.rts) &&
        file.rts.length === 1 &&
        file.rts[0].id === "2027-T1-06" &&
        file.rts[0].art?.[0]?.k5 === 33 &&
        /\.json$/.test(download.suggestedFilename());

      await page.evaluate(() => {
        window.__copied = null;
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (text) => {
              window.__copied = text;
            },
          },
        });
      });
      // Jam dibekukan sejak unduhan ulang agar unduh dan salin memberi waktu cadangan yang sama (D-082).
      await page.evaluate(() => {
        const Real = Date;
        const fixed = Real.now();
        window.Date = class extends Real {
          constructor(...args) {
            super(...(args.length ? args : [fixed]));
          }
          static now() {
            return fixed;
          }
        };
      });
      const [second] = await Promise.all([page.waitForEvent("download", { timeout: ACT }), at("s-fail-download").click({ timeout: ACT })]);
      const secondRts = JSON.parse(await readFile(await second.path(), "utf8")).rts;
      await at("s-fail-copy").click({ timeout: ACT });
      const copied = await until(() => page.evaluate(() => window.__copied));
      const copiedRts = copied ? JSON.parse(copied).rts : null;
      const copyOk = Boolean(copied) && JSON.stringify(copiedRts) === JSON.stringify(secondRts);

      await page.evaluate(() => window.__restoreLs());
      await at("s-fail-retry").click({ timeout: ACT });
      const recovered = await until(async () => ((await status.getAttribute("data-state")) === "cadangan" ? "cadangan" : ""));
      const preventedAfter = await beforeUnloadPrevented();
      const keys = await lsKeys();
      return [
        [failed === "gagal" && stillFailed && rtOnScreen === 1 && (await status.isVisible()), `state=${failed} rt=${rtOnScreen}`],
        [value === "33", `k5="${value}"`],
        [fileOk, `berkas=${fileText.slice(0, 60).replace(/\s+/g, " ")} nama=${download.suggestedFilename()}`],
        [copyOk, `disalin=${Boolean(copied)} samaDenganBerkas=${copyOk}`],
        [
          preventedBefore === false && preventedDuring === true && recovered === "cadangan" && preventedAfter === false && keys.includes("spkrt-lembar-rt:2027-T1-06"),
          `sebelum=${preventedBefore} saatGagal=${preventedDuring} setelahRetry=${preventedAfter} status=${recovered} kunci=${JSON.stringify(keys)}`,
        ],
        failTargets,
      ];
    },
  );

  // ----- U10 dan U9: rekap dan tampilan (data contoh sama dengan tes computeRekap T-035) -----
  const SAMPLE_ART = [
    { k3: 1, k4: 1, k5: 40, k6: 2, k7: 1, k12: 2 },
    { k3: 2, k4: 2, k5: 38, k6: 2, k7: 1, k12: 2 },
    { k3: 3, k4: 2, k5: 14, k6: 1, k7: 2, k8: 3, k9: 3, k10: 1, k11: 1, k12: 2 },
    { k3: 3, k4: 1, k5: 4, k6: 1, k7: 1 },
    { k3: 3, k4: 2, k5: 4, k6: 1, k7: 1 },
  ];
  let u10SetupError = null;
  try {
    await openApp("U10", { open: false });
    await page.evaluate(seedRt, { tahun: 2027, triwulan: 1, nomorRt: "07", art: SAMPLE_ART });
    await pick(1);
    await openRtFromList("07");
  } catch (error) {
    u10SetupError = String(error?.message ?? error).split("\n")[0];
  }
  const rekapMap = async () =>
    page.evaluate(() =>
      Object.fromEntries([...document.querySelectorAll('[data-role="s-rekap-item"]')].map((n) => [n.getAttribute("data-id"), n.textContent.replace(/\s+/g, " ").trim()])),
    );
  await group(
    "U10",
    ["s-rekap memuat delapan s-rekap-item dengan angka data contoh: 5, 2, 3, 1, 2, 2, 0, 0", "sel '?' pada kolom rekap dilaporkan 'belum pasti', tidak dihitung diam-diam"],
    async () => {
      if (u10SetupError) throw new Error(`persiapan gagal: ${u10SetupError}`);
      await at("s-rekap").waitFor({ state: "visible", timeout: ACT });
      await until(async () => (await at("s-rekap-item").count()) === 8);
      const base = await rekapMap();
      const num = (id, map) => (map[id] ?? "").match(/(\d+)\s*(\(\+(\d+) belum pasti\))?\s*$/);
      const wanted = { "ART-TOTAL": 5, "ART-LAKI": 2, "ART-PEREMPUAN": 3, "ART-SEKOLAH": 1, "ART-WANITA-DEWASA": 2, "ART-BALITA": 2, "ART-BEKERJA": 0, "ART-PENGUSAHA": 0 };
      const baseOk = Object.entries(wanted).every(([id, n]) => {
        const m = num(id, base);
        return m && Number(m[1]) === n && !m[2];
      });
      await fillRow(4, { k4: "x" });
      await until(async () => /belum pasti/.test((await rekapMap())["ART-LAKI"] ?? ""));
      const after = await rekapMap();
      const laki = num("ART-LAKI", after);
      const perempuan = num("ART-PEREMPUAN", after);
      const dewasa = num("ART-WANITA-DEWASA", after);
      const total = num("ART-TOTAL", after);
      const uncertainOk =
        laki && Number(laki[1]) === 2 && Number(laki[3]) === 1 && perempuan && Number(perempuan[1]) === 2 && Number(perempuan[3]) === 1 && dewasa && Number(dewasa[1]) === 2 && !dewasa[2] && total && Number(total[1]) === 5 && !total[2];
      return [
        [baseOk && Object.keys(base).length === 8, `rekap=${JSON.stringify(base)}`],
        [Boolean(uncertainOk), `laki="${after["ART-LAKI"]}" perempuan="${after["ART-PEREMPUAN"]}" dewasa="${after["ART-WANITA-DEWASA"]}"`],
      ];
    },
  );
  await group(
    "U9",
    ["kontras teks temuan (error dan warning) >= 4,5:1 di mode light dan dark", "target sentuh semua kontrol Dokumen S (termasuk semua s-cell-*) >= 44 px", "tanpa scroll horizontal di 390 px"],
    async () => {
      await fillRow(0, { k5: "2", k7: "2" }); // memastikan ada error dan warning sekaligus
      await until(async () => (await findings("error").count()) > 0 && (await findings("warning").count()) > 0);
      const ratios = {};
      const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      try {
        for (const modeName of ["light", "dark"]) {
          await page.evaluate((dark) => {
            document.documentElement.classList.toggle("dark", dark);
          }, modeName === "dark");
          ratios[modeName] = {
            error: await ratioOf(findings("error").first()),
            warning: await ratioOf(findings("warning").first()),
            tombol: await ratioOf(at("s-finding-dismiss").first()),
          };
        }
      } finally {
        await page.evaluate((dark) => {
          document.documentElement.classList.toggle("dark", dark);
        }, wasDark);
      }
      const contrastOk = Object.values(ratios).every((r) => Object.values(r).every((v) => v >= 4.5));
      const [controlsOk, controlsDetail] = await touchCheck([
        "s-art-add",
        "s-art-remove",
        "s-finding-dismiss",
      ]);
      const cellSizes = await page.evaluate(() =>
        [...document.querySelectorAll('[data-role^="s-cell-"]')].map((n) => {
          const r = n.getBoundingClientRect();
          return [Math.round(r.width), Math.round(r.height)];
        }),
      );
      const targetsOk = controlsOk && cellSizes.length === 13 * SAMPLE_ART.length && cellSizes.every(([w, h]) => w >= 44 && h >= 44);
      const noScroll = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      return [
        [contrastOk, JSON.stringify(ratios)],
        [targetsOk, `${controlsDetail} sel=${cellSizes.length} terkecil=${JSON.stringify(cellSizes.reduce((m, s) => (s[0] * s[1] < m[0] * m[1] ? s : m), [1e9, 1e9]))}`],
        [noScroll.scroll <= noScroll.inner, `scrollWidth=${noScroll.scroll} innerWidth=${noScroll.inner}`],
      ];
    },
  );

  // ----- U11 (T-056): baca RT format lama T-038 di IndexedDB spkrt-lembar & cadangan localStorage -----
  await group(
    "U11",
    [
      "RT format lama T-038 yang ditulis langsung ke IndexedDB spkrt-lembar tampil utuh beserta tanda dicek",
      "RT format lama di localStorage dipulihkan (heal) ke IndexedDB spkrt-lembar dan terbuka utuh",
    ],
    async () => {
      await openApp("U11", { open: false });
      await page.evaluate(async () => {
        const legacyIdbRt = {
          id: "2027-T2-09",
          tahun: 2027,
          triwulan: 2,
          nomorRt: "09",
          art: [
            { k3: 1, k4: 1, k5: 30, k6: 2, k7: 1, k8: null, k9: null, k10: null, k11: null, k12: 2, k13: null, k14: null, k15: null },
            { k3: 2, k4: 2, k5: 10, k6: 1, k7: 2, k8: 4, k9: 3, k10: 1, k11: 1, k12: 2, k13: null, k14: null, k15: null },
          ],
          dicek: ["S4-JENJANG-UMUR#1"],
          dibuat: "2026-12-18T10:00:00.000Z",
          diubah: "2026-12-18T10:05:00.000Z",
        };
        await new Promise((resolve, reject) => {
          const req = indexedDB.open("spkrt-lembar", 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains("rt")) req.result.createObjectStore("rt", { keyPath: "id" });
          };
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("rt", "readwrite");
            tx.objectStore("rt").put(legacyIdbRt);
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
          req.onerror = () => reject(req.error);
        });
        localStorage.setItem(
          "spkrt-lembar-rt:2027-T2-10",
          JSON.stringify({
            id: "2027-T2-10",
            tahun: 2027,
            triwulan: 2,
            nomorRt: "10",
            art: [{ k3: 1, k4: 1, k5: 25, k6: 2, k7: 1, k12: 2 }],
            dicek: [],
            dibuat: "2026-12-18T10:00:00.000Z",
            diubah: "2026-12-18T10:06:00.000Z",
          }),
        );
      });
      await pick(2);
      await until(async () => (await listRuta()).some((r) => r.nomor === "09"));
      await openRtFromList("09");
      const summary09 = await summaryText();
      const rows09 = await at("s-art-row").count();
      const k5Row0 = await cell(0, "k5").inputValue();
      const k8Row1 = await cell(1, "k8").inputValue();
      const findings09 = await at("s-finding").count();

      await openRtFromList("10");
      const summary10 = await summaryText();
      const k5Rt10 = await cell(0, "k5").inputValue();
      const keysAfterHeal = await lsKeys();
      return [
        [
          rows09 === 2 && k5Row0 === "30" && k8Row1 === "4" && summary09 === "0 error, 0 peringatan" && findings09 === 0,
          `rows=${rows09} k5=${k5Row0} k8=${k8Row1} summary="${summary09}" findings=${findings09}`,
        ],
        [
          k5Rt10 === "25" && summary10 === "0 error, 0 peringatan" && keysAfterHeal.length === 0,
          `k5=${k5Rt10} summary="${summary10}" lsKeys=${JSON.stringify(keysAfterHeal)}`,
        ],
      ];
    },
  );

  // ----- Z1-Z4 (T-049, D-058): salinan cadangan yang bentrok -----
  const CONFLICT_ID = "2027-T1-03";
  const CONFLICT_KEY = `spkrt-lembar-rt:${CONFLICT_ID}`;
  // Primer: RT 03 satu baris. localStorage: RT 03 kosong, lebih baru, bertanda tanpaUtama.
  const openConflict = async (label, row = { k3: 1 }) => {
    await openApp(label, { open: false });
    await page.evaluate(async ([key, art]) => {
      const L = window.__lembar;
      const rt = L.createRt({ tahun: 2027, triwulan: 1, nomorRt: "03" });
      const filled = L.normalizeRt({ ...rt, art: [art] });
      await (await L.openIdbBackend()).put(filled);
      const copy = { ...rt, diubah: new Date(Date.now() + 60000).toISOString(), tanpaUtama: true };
      localStorage.setItem(key, JSON.stringify(copy));
    }, [CONFLICT_KEY, row]);
    await pick(1);
    await openRtFromList("03");
    await at("s-conflict").first().waitFor({ state: "visible", timeout: ACT });
  };
  const primaryRows = () =>
    page.evaluate(async (id) => (await (await window.__lembar.openIdbBackend()).get(id))?.art.length, CONFLICT_ID);
  const twice = async (value) => {
    await at(value).click({ timeout: ACT });
    await at(value).click({ timeout: ACT });
  };

  await group("Z1", ["kotak bentrok RT 03 tampil dan salinannya bisa diunduh", "data utama utuh: 1 baris di IndexedDB dan di layar, salinan tetap ada"], async () => {
    await openConflict("Z1");
    const id = await at("s-conflict").getAttribute("data-id");
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: ACT }), at("s-conflict-download").click({ timeout: ACT })]);
    const { readFile } = await import("node:fs/promises");
    const file = JSON.parse(await readFile(await download.path(), "utf8"));
    await openRtFromList("03");
    const rows = await at("s-art-row").count();
    const stored = await primaryRows();
    const keys = await lsKeys();
    return [
      [id === CONFLICT_ID && file.rts.length === 1 && file.rts[0].art.length === 0, `id=${id} unduhan=${file.rts[0]?.art.length}`],
      [rows === 1 && stored === 1 && keys.includes(CONFLICT_KEY), `layar=${rows} idb=${stored} kunci=${JSON.stringify(keys)}`],
    ];
  });

  await group("Z4", ["satu ketukan pada tombol pilihan tidak mengubah data", "tombol kotak bentrok >= 44 px"], async () => {
    await openConflict("Z4");
    await at("s-conflict-utama").click({ timeout: ACT });
    await at("s-conflict-cadangan").click({ timeout: ACT });
    const stored = await primaryRows();
    const keys = await lsKeys();
    const boxes = await at("s-conflict").count();
    return [
      [stored === 1 && keys.includes(CONFLICT_KEY) && boxes === 1, `idb=${stored} kunci=${JSON.stringify(keys)} kotak=${boxes}`],
      await touchCheck(["s-conflict-download", "s-conflict-utama", "s-conflict-cadangan"]),
    ];
  });

  await group("Z2", ["pilih utama: kotak hilang, salinan terhapus, data utama tetap"], async () => {
    await openConflict("Z2");
    await twice("s-conflict-utama");
    await until(async () => (await at("s-conflict").count()) === 0);
    const boxes = await at("s-conflict").count();
    const stored = await primaryRows();
    const keys = await lsKeys();
    return [[boxes === 0 && stored === 1 && keys.length === 0, `kotak=${boxes} idb=${stored} kunci=${JSON.stringify(keys)}`]];
  });

  await group("Z3", ["pilih cadangan: versi cadangan dipakai dan bertahan sesudah muat ulang"], async () => {
    await openConflict("Z3");
    await twice("s-conflict-cadangan");
    await until(async () => (await at("s-conflict").count()) === 0);
    await reloadApp();
    await openRtFromList("03");
    const rows = await at("s-art-row").count();
    const stored = await primaryRows();
    const boxes = await at("s-conflict").count();
    const keys = await lsKeys();
    return [[rows === 0 && stored === 0 && boxes === 0 && keys.length === 0, `layar=${rows} idb=${stored} kotak=${boxes} kunci=${JSON.stringify(keys)}`]];
  });

  // ----- Z5 (T-066, D-078): edit RT terkunci selama pilihan versi bentrok diproses -----
  const editLocked = async () => {
    const controls = ["s-cell-k3", "s-art-add", "s-art-remove"];
    const states = await Promise.all(controls.map((value) => at(value).first().isDisabled()));
    const dismiss = await at("s-finding-dismiss").all();
    states.push(...(await Promise.all(dismiss.map((button) => button.isDisabled()))));
    return { all: states.every(Boolean), none: !states.some(Boolean), states };
  };
  // Transaksi tulis yang ditahan membuat semua transaksi IndexedDB aplikasi mengantre sampai dilepas.
  const holdIdb = () =>
    page.evaluate(
      () =>
        new Promise((ready, reject) => {
          const req = indexedDB.open("spkrt-lembar", 1);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const transaction = db.transaction("rt", "readwrite");
            const store = transaction.objectStore("rt");
            let release = false;
            window.__releaseIdb = () => {
              release = true;
            };
            transaction.oncomplete = () => db.close();
            const spin = () => {
              store.get("-").onsuccess = () => {
                ready();
                if (!release) spin();
              };
            };
            spin();
          };
        }),
    );

  await group(
    "Z5",
    [
      "selama pilih cadangan diproses: sel, tambah dan hapus ART, dan Sudah dicek RT itu nonaktif; RT lain tetap bisa diedit",
      "versi cadangan bertahan sesudah muat ulang",
      "pilihan gagal disimpan: kunci dilepas",
    ],
    async () => {
      await openConflict("Z5", { k3: 1, k5: 2, k7: 2 });
      await addRt("04");
      await openRtFromList("04");
      await at("s-art-add").click({ timeout: ACT });
      await until(async () => !(await beforeUnloadPrevented()));
      await openRtFromList("03");
      await at("s-finding-dismiss").first().waitFor({ state: "visible", timeout: ACT });
      await holdIdb();
      await twice("s-conflict-cadangan");
      const locked = await editLocked();
      // Tanpa kunci, ketukan ini membuat edit yang menimpa versi yang dipilih.
      if (!locked.states[1]) await at("s-art-add").click({ timeout: ACT });
      await openRtFromList("04");
      const other = await editLocked();
      await page.evaluate(() => window.__releaseIdb());
      await until(async () => (await at("s-conflict").count()) === 0);
      await until(async () => !(await beforeUnloadPrevented()));
      await reloadApp();
      await openRtFromList("03");
      const rows = await at("s-art-row").count();
      const stored = await primaryRows();

      await openConflict("Z5b");
      await openRtFromList("03");
      await page.evaluate(() => {
        IDBObjectStore.prototype.put = () => {
          throw new DOMException("simulasi: tulis gagal", "UnknownError");
        };
      });
      await twice("s-conflict-cadangan");
      await at("s-conflict-error").waitFor({ state: "visible", timeout: ACT });
      const released = await until(async () => (await editLocked()).none);

      return [
        [locked.all && other.none, `rt03=${JSON.stringify(locked.states)} rt04=${JSON.stringify(other.states)}`],
        [rows === 0 && stored === 0, `layar=${rows} idb=${stored}`],
        [released === true, `dilepas=${released}`],
      ];
    },
  );

  // ----- Z6-Z7 (T-067, D-079): IndexedDB gagal baca dan tulis lalu pulih dalam satu sesi -----
  const primaryK3 = () =>
    page.evaluate(async (id) => (await (await window.__lembar.openIdbBackend()).get(id))?.art.map((row) => row.k3), CONFLICT_ID);
  const copyRows = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.art.length ?? null, CONFLICT_KEY);
  const saved = () => until(async () => !(await beforeUnloadPrevented()));
  // Primer: RT 03 satu baris yang tidak pernah dibaca sesi ini. Saat IndexedDB gagal, RT 03 dibuat kosong.
  const openSick = async (label) => {
    await openApp(label, { open: false });
    await page.evaluate(async () => {
      const L = window.__lembar;
      const rt = L.createRt({ tahun: 2027, triwulan: 1, nomorRt: "03" });
      await (await L.openIdbBackend()).put(L.normalizeRt({ ...rt, art: [{ k3: 1 }] }));
    });
    await pick(2);
    await page.evaluate(() => {
      const proto = IDBObjectStore.prototype;
      const original = { get: proto.get, getAll: proto.getAll, put: proto.put };
      for (const key of Object.keys(original)) {
        proto[key] = () => {
          throw new DOMException("simulasi: IndexedDB sakit", "UnknownError");
        };
      }
      window.__healIdb = () => Object.assign(proto, original);
      window.__noReload = true;
    });
    await pick(1);
    await addRt("03");
    await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
    await saved();
    await page.evaluate(() => window.__healIdb());
  };

  await group(
    "Z6",
    [
      "simpan sesudah pulih: isi primer tidak berubah dan salinan sesi tetap ada",
      "kotak bentrok tampil dan layar memuat versi utama tanpa muat ulang halaman; kunci dilepas",
      "edit berikutnya ditulis ke IndexedDB dan salinan dipertahankan",
    ],
    async () => {
      await openSick("Z6");
      await at("s-art-add").click({ timeout: ACT });
      await at("s-conflict").first().waitFor({ state: "visible", timeout: ACT });
      await until(async () => !(await at("s-art-add").isDisabled()));
      const k3 = await primaryK3();
      const copy = await copyRows();
      const rows = await at("s-art-row").count();
      const screenK3 = await cell(0, "k3").inputValue();
      const sameDocument = await page.evaluate(() => window.__noReload === true);
      const errors = await at("s-conflict-error").count();
      const unlocked = !(await at("s-art-add").isDisabled());
      await fillRow(0, { k4: "2" });
      await saved();
      const k4 = await page.evaluate(async (id) => (await (await window.__lembar.openIdbBackend()).get(id))?.art[0]?.k4, CONFLICT_ID);
      const copyAfter = await copyRows();
      return [
        [JSON.stringify(k3) === "[1]" && copy === 1, `primerK3=${JSON.stringify(k3)} salinanBaris=${copy}`],
        [
          rows === 1 && screenK3 === "1" && sameDocument && errors === 0 && unlocked,
          `baris=${rows} k3=${screenK3} tanpaMuatUlang=${sameDocument} galat=${errors} terbuka=${unlocked}`,
        ],
        [k4 === 2 && copyAfter === 1, `k4=${k4} salinanBaris=${copyAfter}`],
      ];
    },
  );

  await group(
    "Z7",
    ["edit tertunda dan ganti periode: id tidak diakui, simpan ulang tidak menimpa primer"],
    async () => {
      await openSick("Z7");
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = () => {
          throw new DOMException("simulasi: kuota penuh", "QuotaExceededError");
        };
        window.__restoreLs = () => {
          Storage.prototype.setItem = original;
        };
      });
      await at("s-art-add").click({ timeout: ACT });
      await at("s-fail-retry").waitFor({ state: "visible", timeout: ACT });
      await pick(2);
      await pick(1);
      await openRtFromList("03");
      await at("s-conflict").first().waitFor({ state: "visible", timeout: ACT });
      await page.evaluate(() => window.__restoreLs());
      await at("s-fail-retry").click({ timeout: ACT });
      await saved();
      const k3 = await primaryK3();
      const copy = await copyRows();
      return [[JSON.stringify(k3) === "[1]" && copy === 1, `primerK3=${JSON.stringify(k3)} salinanBaris=${copy}`]];
    },
  );

  // ----- V1-V8 (T-039): scan Blok IV.1 sebagai draf, Gemini tiruan -----
  const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  const geminiRow = (values) => {
    const row = {};
    for (let n = 3; n <= 15; n += 1) row[`k${n}`] = values[`k${n}`] ?? "";
    return row;
  };
  const SCAN_ROWS = [
    geminiRow({ k3: "1", k4: "1", k5: "3 0", k6: "2", k7: "1", k12: "2" }),
    geminiRow({ k3: "2", k4: "2", k5: "28", k6: "x", k7: "1", k12: "2" }),
  ];
  const geminiOk = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows: SCAN_ROWS }) }] } }] });
  const sent = [];
  let geminiMode = "ok";
  let releaseGemini = null;
  await context.route(`${GEMINI}**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    sent.push({ url: request.url(), headers: request.headers(), body: request.postData() });
    if (geminiMode === "429") return route.fulfill({ status: 429, headers: CORS, body: "kuota" });
    if (geminiMode === "hold") await new Promise((resolve) => (releaseGemini = resolve));
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: geminiOk });
  });

  const OLD_ROW = { k3: 1, k4: 1, k5: 50, k6: 2, k7: 1, k12: 2 };
  const storedRt = () =>
    page.evaluate(async () => (await (await window.__lembar.openIdbBackend()).get("2027-T1-03")) ?? null);
  const storedK5 = async () => JSON.stringify((await storedRt())?.art.map((row) => row.k5));
  const screenK5 = async () => {
    const values = [];
    const count = await at("s-art-row").count();
    for (let i = 0; i < count; i += 1) values.push(await cell(i, "k5").inputValue());
    return values.join(",");
  };
  const openScan = async (label, { key = true } = {}) => {
    geminiMode = "ok";
    sent.length = 0;
    await openApp(label, { open: false });
    await page.evaluate(seedRt, { tahun: 2027, triwulan: 1, nomorRt: "03", art: [OLD_ROW] });
    await page.evaluate(async () => {
      const backend = await window.__lembar.openIdbBackend();
      const rt = await backend.get("2027-T1-03");
      await backend.put({ ...rt, dicek: ["S4-JENJANG-UMUR#0"] });
    });
    if (key) await page.evaluate(() => localStorage.setItem("spkrt-gemini-key", "k-uji"));
    await pick(1);
    await openRtFromList("03");
  };
  const choosePhoto = async () => {
    const data = await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 1200, height: 800 });
      canvas.getContext("2d").fillRect(100, 100, 300, 300);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    });
    await at("s-scan-file").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") }, { timeout: ACT });
    await at("crop-send").waitFor({ state: "visible", timeout: ACT });
  };
  const sendPhoto = async () => {
    await choosePhoto();
    await at("crop-send").click({ timeout: ACT });
  };
  const scanDraft = async () => {
    await sendPhoto();
    await at("s-scan-draft").waitFor({ state: "visible", timeout: ACT });
  };

  await group(
    "V1",
    ["s-scan-privacy menyebut kolom Nama dan hanya kolom (3) sampai (15)", "tombol scan >= 44 px dan tanpa scroll horizontal"],
    async () => {
      await openScan("V1");
      const text = ((await at("s-scan-privacy").innerText()) ?? "").replace(/\s+/g, " ");
      const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      const targets = await touchCheck(["s-scan-open-camera", "s-scan-open-file"]);
      return [
        [/kolom Nama/i.test(text) && /\(3\)/.test(text) && /\(15\)/.test(text), `teks="${text}"`],
        [targets[0] && size.scroll <= size.inner, `${targets[1]} scroll=${size.scroll}`],
      ];
    },
  );

  await group("V2", ["tanpa API key: kotak key tampil dan tidak ada permintaan", "key disimpan sebagai spkrt-gemini-key lalu dikirim lewat header"], async () => {
    await openScan("V2", { key: false });
    await sendPhoto();
    await at("s-scan-key-input").waitFor({ state: "visible", timeout: ACT });
    const before = sent.length;
    await at("s-scan-key-input").fill("k-baru");
    await at("s-scan-key-save").click({ timeout: ACT });
    await at("s-scan-draft").waitFor({ state: "visible", timeout: ACT });
    const saved = await page.evaluate(() => localStorage.getItem("spkrt-gemini-key"));
    return [
      [before === 0, `permintaan=${before}`],
      [saved === "k-baru" && sent[0]?.headers["x-goog-api-key"] === "k-baru", `simpan=${saved}`],
    ];
  });

  await group(
    "V3",
    ["draf tampil di tabel dengan banner, penyimpanan RT tidak berubah", "muat ulang: baris lama utuh dan draf hilang"],
    async () => {
      await openScan("V3");
      await scanDraft();
      const screen = await screenK5();
      const stored = await storedK5();
      const copies = await lsKeys();
      await reloadApp();
      await openRtFromList("03");
      const after = await screenK5();
      const banner = await at("s-scan-draft").count();
      return [
        [screen === "30,28" && stored === "[50]" && copies.length === 0, `layar=${screen} idb=${stored} ls=${copies.length}`],
        [after === "50" && banner === 0, `layar=${after} banner=${banner}`],
      ];
    },
  );

  await group("V4", ["peringatan 'Baris lama akan diganti' tampil sebelum kirim"], async () => {
    await openScan("V4");
    await choosePhoto();
    const shown = await page.getByText("Baris lama akan diganti").isVisible();
    return [[shown && sent.length === 0, `tampil=${shown} permintaan=${sent.length}`]];
  });

  await group(
    "V4b",
    ["sel, tambah, dan hapus baris hanya mengubah draf; temuan dan rekap mengikuti", "tombol 'Sudah dicek' nonaktif selama draf"],
    async () => {
      await openScan("V4b");
      await scanDraft();
      const disabled = await at("s-finding-dismiss").first().isDisabled();
      await fillRow(0, { k5: "31" });
      await at("s-art-add").click({ timeout: ACT });
      const added = await at("s-art-row").count();
      const total = async () => (await page.locator(`${role("s-rekap-item")}[data-id="ART-TOTAL"]`).innerText()).trim();
      const rekapAdded = await total();
      await at("s-art-row").nth(2).locator(role("s-art-remove")).click({ timeout: ACT });
      await at("s-art-row").nth(2).locator(role("s-art-remove")).click({ timeout: ACT });
      const screen = await screenK5();
      const stored = await storedK5();
      return [
        [added === 3 && /3$/.test(rekapAdded) && screen === "31,28" && stored === "[50]", `baris=${added} rekap="${rekapAdded}" layar=${screen} idb=${stored}`],
        await (async () => {
          const [ok, detail] = await touchCheck(["s-scan-save"]);
          return [disabled && ok, `nonaktif=${disabled} ${detail}`];
        })(),
      ];
    },
  );

  await group(
    "V4c",
    [
      "modal memuat jumlah baris, sel belum terbaca, error, dan warning",
      "'Kembali periksa' dan Escape tidak menyimpan",
      "'Sudah sesuai, simpan' mengganti baris, mengosongkan dicek, toast 'Tersimpan', sel ? tidak memblokir",
    ],
    async () => {
      await openScan("V4c");
      await scanDraft();
      const summary = await summaryText();
      const [errorCount, warningCount] = summary.match(/\d+/g);
      await at("s-scan-save").click({ timeout: ACT });
      const text = ((await at("s-scan-confirm-summary").innerText()) ?? "").replace(/\s+/g, " ");
      const heights = await at("s-scan-confirm").locator("button").evaluateAll((nodes) => nodes.map((node) => node.offsetHeight));
      if (heights.length !== 2 || heights.some((height) => height < 44)) throw new Error(`tombol modal ${heights}`);
      await at("s-scan-confirm-back").click({ timeout: ACT });
      await at("s-scan-confirm").waitFor({ state: "detached", timeout: ACT });
      const afterBack = await storedK5();
      await at("s-scan-save").click({ timeout: ACT });
      await at("s-scan-confirm").waitFor({ state: "visible", timeout: ACT });
      await page.keyboard.press("Escape");
      await at("s-scan-confirm").waitFor({ state: "detached", timeout: ACT });
      const afterEscape = await storedK5();
      const stillDraft = await at("s-scan-draft").count();
      await at("s-scan-save").click({ timeout: ACT });
      await at("s-scan-confirm-ok").click({ timeout: ACT });
      await page.locator("[data-sonner-toast]").filter({ hasText: /^Tersimpan$/ }).waitFor({ state: "visible", timeout: ACT });
      const rt = await storedRt();
      const k5 = JSON.stringify(rt.art.map((row) => row.k5));
      const banner = await at("s-scan-draft").count();
      return [
        [
          /2 baris/.test(text) && /1 sel belum terbaca/.test(text) && text.includes(`${errorCount} error`) && text.includes(`${warningCount} peringatan`),
          `ringkasan="${text}" summary="${summary}"`,
        ],
        [afterBack === "[50]" && afterEscape === "[50]" && stillDraft === 1, `kembali=${afterBack} escape=${afterEscape}`],
        [k5 === "[30,28]" && rt.dicek.length === 0 && banner === 0 && rt.art[1].k6 === "?", `idb=${k5} dicek=${rt.dicek.length} banner=${banner}`],
      ];
    },
  );

  await group(
    "V4d",
    [
      "buka RT lain, tambah RT, atau menuju Dashboard saat ada draf memunculkan s-discard-dialog; kembali mempertahankan draf",
      "buang: draf hilang dan menuju Dashboard, baris lama utuh",
      "simpan dari modal gagal: draf tetap ada dan status 'gagal'; simpan ulang berhasil",
      "simpan ulang draf yang tetap gagal menampilkan catatan gagal",
    ],
    async () => {
      await openScan("V4d");
      await addRt("04");
      await openRtFromList("03");
      await until(async () => !(await beforeUnloadPrevented()));
      await scanDraft();
      const asked = [];
      for (const action of [
        () => openRtFromList("04"),
        () => addRt("05"),
        async () => {
          await openDrawer();
          await at("nav-dashboard").click({ timeout: ACT });
        },
      ]) {
        await action();
        await at("s-discard-dialog").waitFor({ state: "visible", timeout: ACT });
        await at("s-discard-back").click({ timeout: ACT });
        await at("s-discard-dialog").waitFor({ state: "detached", timeout: ACT });
        await closeOverlays();
        asked.push((await at("s-scan-draft").count()) === 1 && (await screenK5()) === "30,28");
      }
      await openDrawer();
      await at("nav-dashboard").click({ timeout: ACT });
      await at("s-discard-ok").click({ timeout: ACT });
      await at("panel-dashboard").waitFor({ state: "visible", timeout: ACT });
      const dashVisible = await at("panel-dashboard").isVisible();
      const draftGone = (await at("s-scan-draft").count()) === 0;
      const old = await storedK5();

      await openScan("V4e");
      await scanDraft();
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        const setItem = Storage.prototype.setItem;
        IDBObjectStore.prototype.put = () => {
          throw new DOMException("simulasi: tulis gagal", "UnknownError");
        };
        Storage.prototype.setItem = () => {
          throw new DOMException("simulasi: kuota penuh", "QuotaExceededError");
        };
        window.__restore = () => {
          IDBObjectStore.prototype.put = put;
          Storage.prototype.setItem = setItem;
        };
      });
      await at("s-scan-save").click({ timeout: ACT });
      await at("s-scan-confirm-ok").click({ timeout: ACT });
      const status = at("s-store-status");
      const failed = await until(async () => (await status.getAttribute("data-state")) === "gagal");
      const kept = (await at("s-scan-draft").count()) === 1 && (await screenK5()) === "30,28";
      const guarded = await beforeUnloadPrevented();
      await at("s-fail-retry").click({ timeout: ACT });
      const note = async () => ((await at("s-fail-note").textContent().catch(() => "")) ?? "").trim();
      await until(async () => /masih gagal/.test(await note()), 3000);
      const failNote = await note();
      await page.evaluate(() => window.__restore());
      await at("s-fail-retry").click({ timeout: ACT });
      await until(async () => (await at("s-scan-draft").count()) === 0);
      const retried = await storedK5();
      return [
        [asked.length === 3 && asked.every(Boolean), JSON.stringify(asked)],
        [dashVisible && draftGone && old === "[50]", `dashboard=${dashVisible} draf=${!draftGone} idb=${old}`],
        [failed === true && kept && guarded && retried === "[30,28]", `gagal=${failed} draf=${kept} beforeunload=${guarded} ulang=${retried}`],
        [/masih gagal/.test(failNote), `catatan="${failNote}"`],
      ];
    },
  );

  await group(
    "V9",
    [
      "RT menjadi belum tersimpan saat crop terbuka: Kirim tidak memanggil Gemini dan tidak membuat draf",
      "sesudah tersimpan, 'Kirim ulang' mengirim foto yang sama",
    ],
    async () => {
      await openScan("V9");
      await choosePhoto();
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        const setItem = Storage.prototype.setItem;
        IDBObjectStore.prototype.put = () => {
          throw new DOMException("simulasi: tulis gagal", "UnknownError");
        };
        Storage.prototype.setItem = () => {
          throw new DOMException("simulasi: kuota penuh", "QuotaExceededError");
        };
        window.__restore = () => {
          IDBObjectStore.prototype.put = put;
          Storage.prototype.setItem = setItem;
        };
      });
      await at("s-art-add").click({ timeout: ACT });
      await until(async () => (await at("s-store-status").getAttribute("data-state")) === "gagal");
      await at("crop-send").click({ timeout: ACT });
      await until(async () => sent.length > 0 || (await at("s-scan-retry").count()) > 0, 4000);
      await page.waitForTimeout(300);
      const requestsSent = sent.length;
      const drafts = await at("s-scan-draft").count();
      await page.evaluate(() => window.__restore());
      await at("s-fail-retry").click({ timeout: ACT });
      await until(async () => !(await beforeUnloadPrevented()));
      const retry = (await at("s-scan-retry").count()) > 0;
      if (retry) {
        await at("s-scan-retry").click({ timeout: ACT });
        await at("s-scan-draft").waitFor({ state: "visible", timeout: ACT });
      }
      return [
        [requestsSent === 0 && drafts === 0, `permintaan=${requestsSent} draf=${drafts}`],
        [retry && sent.length === 1, `tombol=${retry} permintaan=${sent.length}`],
      ];
    },
  );

  await group(
    "V10",
    ["Tambah RT dengan nomor kosong, tidak sah, atau sudah ada saat ada draf: pesan tampil, tanpa dialog, draf utuh"],
    async () => {
      await openScan("V10");
      await scanDraft();
      const seen = [];
      for (const [nomor, pattern] of [["", /angka/], ["ab", /angka/], ["03", /sudah ada/]]) {
        await addRt(nomor);
        const message = async () => ((await at("nav-ruta-msg").textContent({ timeout: 500 }).catch(() => "")) ?? "").trim();
        await until(async () => (await at("s-discard-dialog").count()) > 0 || pattern.test(await message()), 3000);
        const dialog = await at("s-discard-dialog").count();
        if (dialog) {
          await at("s-discard-back").click({ timeout: ACT });
          await at("s-discard-dialog").waitFor({ state: "detached", timeout: ACT });
        }
        const pesan = pattern.test(await message());
        if ((await at("nav-ruta-cancel").count()) > 0) await at("nav-ruta-cancel").click({ timeout: ACT });
        await closeOverlays();
        const draftKept = (await at("s-scan-draft").count()) === 1 && (await screenK5()) === "30,28";
        seen.push({ nomor, dialog, pesan, draftKept });
      }
      return [[seen.every((item) => item.dialog === 0 && item.pesan && item.draftKept), JSON.stringify(seen)]];
    },
  );

  await group("V5", ["429 pada dua model: s-scan-error dan s-scan-retry, baris lama utuh", "kirim ulang menghasilkan draf"], async () => {
    await openScan("V5");
    geminiMode = "429";
    await sendPhoto();
    await at("s-scan-retry").waitFor({ state: "visible", timeout: ACT });
    const error = await at("s-scan-error").isVisible();
    const requestsSent = sent.length;
    const screen = await screenK5();
    const stored = await storedK5();
    geminiMode = "ok";
    await at("s-scan-retry").click({ timeout: ACT });
    await at("s-scan-draft").waitFor({ state: "visible", timeout: ACT });
    return [
      [error && requestsSent === 2 && screen === "50" && stored === "[50]", `permintaan=${requestsSent} layar=${screen} idb=${stored}`],
      [(await screenK5()) === "30,28", "draf sesudah kirim ulang"],
    ];
  });

  await group("V6", ["body hanya gambar dan prompt; API key tidak ada di URL"], async () => {
    await openScan("V6");
    await scanDraft();
    const parts = JSON.parse(sent[0].body).contents[0].parts;
    const kinds = parts.map((part) => Object.keys(part).join("+")).sort().join(",");
    const clean = !sent[0].url.includes("k-uji") && !sent[0].url.includes("key=") && !sent[0].body.includes("k-uji") && !sent[0].body.includes("RT 03");
    return [[kinds === "inline_data,text" && clean, `bagian=${kinds} bersih=${clean}`]];
  });

  await group("V7", ["respons terlambat sesudah pindah RT tidak membuat draf"], async () => {
    await openScan("V7");
    await addRt("04");
    await openRtFromList("03");
    await until(async () => !(await beforeUnloadPrevented()));
    geminiMode = "hold";
    await sendPhoto();
    await until(async () => Boolean(releaseGemini));
    await openRtFromList("04");
    const response = page.waitForResponse((r) => r.url().startsWith(GEMINI) && r.request().method() === "POST", { timeout: ACT });
    releaseGemini();
    releaseGemini = null;
    await response;
    await page.waitForTimeout(300);
    const other = await at("s-scan-draft").count();
    const otherRows = await at("s-art-row").count();
    await openRtFromList("03");
    const back = await at("s-scan-draft").count();
    return [[other === 0 && otherRows === 0 && back === 0 && (await screenK5()) === "50", `rt04=${other}/${otherRows} rt03=${back}`]];
  });

  await group("V8", ["RT dengan salinan bentrok tidak bisa mulai scan"], async () => {
    await openConflict("V8");
    await openRtFromList("03");
    const camera = await at("s-scan-camera").isDisabled();
    const file = await at("s-scan-file").isDisabled();
    return [[camera && file, `kamera=${camera} galeri=${file}`]];
  });

  // ---------- W1-W7 (T-040): ekspor dan impor cadangan ----------
  const W_ROW = { k3: 1, k4: 1, k5: 40, k6: 2, k7: 1, k12: 2 };
  const seed = (tahun, triwulan, nomorRt) => page.evaluate(seedRt, { tahun, triwulan, nomorRt, art: [W_ROW] });
  const openBackup = async (label) => {
    await openApp(label, { open: false });
    await seed(2027, 1, "03");
    await seed(2027, 2, "07");
    await pick(1);
  };
  const exportFile = async (options) => {
    const { readFile } = await import("node:fs/promises");
    await openCadangan(options);
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: ACT }),
      at("dash-export").click({ timeout: ACT }),
    ]);
    const text = await readFile(await download.path(), "utf8");
    await closeCadangan();
    return { name: download.suggestedFilename(), text, data: JSON.parse(text) };
  };
  // Mengimpor lewat dialog Cadangan dan mengembalikan teks hasilnya.
  const importFile = async (text, options) => {
    await openCadangan(options);
    await at("dash-import").setInputFiles(
      { name: "cadangan.json", mimeType: "application/json", buffer: Buffer.from(text, "utf8") },
      { timeout: ACT },
    );
    const result = await until(async () => ((await at("s-import-result").textContent({ timeout: 200 }).catch(() => "")) ?? "").trim());
    await closeCadangan();
    return result || "";
  };
  const storedIds = () =>
    page.evaluate(async () => (await (await window.__lembar.openIdbBackend()).getAll()).map((rt) => rt.id).sort().join(","));
  const removeStored = (id) => page.evaluate(async (key) => (await window.__lembar.openIdbBackend()).delete(key), id);
  // Tulis IndexedDB berhasil `allowed` kali lagi, lalu gagal; localStorage selalu gagal.
  const breakWrites = (allowed) =>
    page.evaluate((left) => {
      const put = IDBObjectStore.prototype.put;
      const fail = () => {
        throw new DOMException("simulasi: kuota penuh", "QuotaExceededError");
      };
      let remaining = left;
      IDBObjectStore.prototype.put = function patched(...args) {
        if (remaining-- > 0) return put.apply(this, args);
        return fail();
      };
      Storage.prototype.setItem = fail;
    }, allowed);

  await group("W1", ["ekspor: nama berkas bertanggal, format lembar-bantu, semua periode", "RT belum tersimpan ikut dengan isi terbaru", "draf scan tidak ikut"], async () => {
    await openBackup("W1");
    const first = await exportFile();
    const ids = first.data.rts.map((rt) => rt.id).sort().join(",");
    await openRtFromList("03");
    await breakWrites(0);
    await cell(0, "k5").fill("77", { timeout: ACT });
    await until(beforeUnloadPrevented);
    const unsaved = (await exportFile()).data.rts.find((rt) => rt.id === "2027-T1-03")?.art[0].k5;
    await openScan("W1d");
    await scanDraft();
    const draft = (await exportFile({ discard: true })).data.rts.find((rt) => rt.id === "2027-T1-03")?.art.map((row) => row.k5).join(",");
    return [
      [/^spkrt-lembar-\d{4}-\d{2}-\d{2}\.json$/.test(first.name) && first.data.format === "lembar-bantu" && ids === "2027-T1-03,2027-T2-07", `nama=${first.name} ids=${ids}`],
      [unsaved === 77, `k5=${unsaved}`],
      [draft === "50", `k5=${draft}`],
    ];
  });

  await group("W2", ["hapus RT lalu impor: RT kembali dan daftar dimuat ulang", "hasil menyebut ditambah, diganti, dilewati, ditolak; tabel terbuka dan rekap dimuat ulang"], async () => {
    await openBackup("W2");
    const backup = await exportFile();
    await removeStored("2027-T1-03");
    await reloadApp();
    const gone = (await listRuta()).length;
    const added = await importFile(backup.text);
    await until(async () => (await listRuta()).some((r) => r.nomor === "03"));
    await openRtFromList("03");
    const changed = structuredClone(backup.data);
    const target = changed.rts.find((rt) => rt.id === "2027-T1-03");
    target.art[0].k5 = 3;
    target.diubah = new Date(Date.now() + 60000).toISOString();
    changed.rts.push({ tahun: 1, nomorRt: "x" });
    const before = (await at("s-rekap").innerText()).trim();
    const replaced = await importFile(JSON.stringify(changed));
    const k5 = await until(async () => ((await cell(0, "k5").inputValue()) === "3" ? "3" : ""));
    const after = (await at("s-rekap").innerText()).trim();
    return [
      [gone === 0 && /1 ditambah/.test(added) && (await storedIds()) === "2027-T1-03,2027-T2-07", `sebelum=${gone} hasil="${added}"`],
      [/0 ditambah, 1 diganti, 1 dilewati, 1 ditolak/.test(replaced) && k5 === "3" && before !== after, `hasil="${replaced}" k5=${k5}`],
    ];
  });

  await group("W3", ["berkas rusak, format salah, versi asing: pesan ImportError, data tidak berubah", "galat simpan di tengah impor tampil dan daftar dimuat ulang"], async () => {
    await openBackup("W3");
    const backup = await exportFile();
    const cases = [
      ["{rusak", /bukan JSON/],
      [JSON.stringify({ ...backup.data, format: "lain" }), /bukan cadangan/],
      [JSON.stringify({ ...backup.data, versi: 999 }), /tidak didukung/],
    ];
    const seen = [];
    for (const [text, pattern] of cases) {
      const message = await importFile(text);
      seen.push(pattern.test(message) && (await storedIds()) === "2027-T1-03,2027-T2-07");
    }
    await removeStored("2027-T1-03");
    await removeStored("2027-T2-07");
    await reloadApp();
    await breakWrites(1);
    const failed = await importFile(backup.text);
    const listed = await until(async () => (await listRuta()).length === 1);
    return [
      [seen.every(Boolean), JSON.stringify(seen)],
      [/galat simpan/.test(failed) && Boolean(listed), `hasil="${failed}" daftar=${listed}`],
    ];
  });

  await group("W4", ["s-export dan s-import >= 44 px, tanpa scroll horizontal di 390 px"], async () => {
    await openBackup("W4");
    await openCadangan();
    const [ok, detail] = await touchCheck(["dash-export", "dash-import"]);
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    return [[ok && size[0] <= size[1], `${detail} lebar=${size}`]];
  });

  await group("W5", ["pengingat ekspor tampil sesudah simpan pertama yang berhasil"], async () => {
    await openApp("W5");
    await pick(1);
    const before = await at("s-export-reminder").count();
    await addRt("03");
    await at("s-export-reminder").waitFor({ state: "visible", timeout: ACT });
    return [[before === 0, `sebelum=${before}`]];
  });

  await group("W6", ["RT bentrok: impor nonaktif dengan alasan", "RT belum tersimpan: impor nonaktif dengan alasan", "draf scan: dialog buang draf dulu; Kembali tidak mengimpor, Buang mengimpor"], async () => {
    const reason = async () => ((await at("s-import-reason").textContent({ timeout: 2000 }).catch(() => "")) ?? "").trim();
    await openConflict("W6");
    await openCadangan();
    const conflictOff = await at("dash-import").isDisabled({ timeout: ACT });
    const conflictReason = await reason();
    await closeCadangan();
    await openBackup("W6u");
    await openRtFromList("03");
    await breakWrites(0);
    await cell(0, "k5").fill("77", { timeout: ACT });
    await until(beforeUnloadPrevented);
    await openCadangan();
    const unsavedOff = await at("dash-import").isDisabled({ timeout: ACT });
    const unsavedReason = await reason();
    await closeCadangan();
    await openScan("W6d");
    const backup = await exportFile();
    await removeStored("2027-T1-03");
    await seed(2027, 1, "03");
    await scanDraft();
    const extra = structuredClone(backup.data);
    extra.rts.push({ ...extra.rts[0], id: "2027-T1-09", nomorRt: "09" });
    await openDrawer();
    await at("nav-dashboard").click({ timeout: ACT });
    await at("s-discard-back").click({ timeout: ACT });
    await at("s-discard-dialog").waitFor({ state: "detached", timeout: ACT });
    const kept = (await at("s-scan-draft").count()) === 1 && (await at("dash-export").count()) === 0;
    const done = await importFile(JSON.stringify(extra), { discard: true });
    return [
      [conflictOff && /bentrok/.test(conflictReason), `nonaktif=${conflictOff} alasan="${conflictReason}"`],
      [unsavedOff && /belum tersimpan/.test(unsavedReason), `nonaktif=${unsavedOff} alasan="${unsavedReason}"`],
      [kept && /1 ditambah/.test(done) && (await at("s-scan-draft").count()) === 0, `bertahan=${kept} hasil="${done}"`],
    ];
  });

  await group("W7", ["input impor dikosongkan sehingga berkas yang sama memicu impor lagi"], async () => {
    await openBackup("W7");
    const backup = await exportFile();
    await openCadangan();
    const choose = () =>
      at("dash-import").setInputFiles({ name: "cadangan.json", mimeType: "application/json", buffer: Buffer.from(backup.text, "utf8") }, { timeout: ACT });
    const shown = (pattern) =>
      until(async () => {
        const text = ((await at("s-import-result").textContent({ timeout: 200 }).catch(() => "")) ?? "").trim();
        return pattern.test(text) ? text : "";
      });
    await choose();
    await shown(/2 dilewati/);
    const value = await at("dash-import").inputValue();
    await removeStored("2027-T1-03");
    await choose();
    const again = await shown(/1 ditambah/);
    return [[value === "" && Boolean(again), `value="${value}" hasil="${again}"`]];
  });

  await group("W8", ["cadangan RT belum tersimpan dipulihkan impor sesudah muat ulang", "RT tanpa suntingan tertunda diekspor dengan diubah aslinya"], async () => {
    await openBackup("W8");
    const stamps = (backup) => Object.fromEntries(backup.data.rts.map((rt) => [rt.id, rt.diubah]));
    const clean = stamps(await exportFile());
    await openRtFromList("03");
    await breakWrites(0);
    await cell(0, "k5").fill("77", { timeout: ACT });
    await until(beforeUnloadPrevented);
    const backup = await exportFile();
    const dirty = stamps(backup);
    await reloadApp();
    await openRtFromList("03");
    const result = await importFile(backup.text);
    const k5 = await until(async () => ((await cell(0, "k5").inputValue()) === "77" ? "77" : ""), 3000);
    return [
      [/1 diganti/.test(result) && k5 === "77", `hasil="${result}" k5=${k5}`],
      [dirty["2027-T2-07"] === clean["2027-T2-07"], `asli=${clean["2027-T2-07"]} ekspor=${dirty["2027-T2-07"]}`],
    ];
  });

  // ---------- W9-W10 (T-069, D-082): cadangan dari kotak gagal simpan bisa dipulihkan impor ----------
  const failDownload = async () => {
    const { readFile } = await import("node:fs/promises");
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: ACT }),
      at("s-fail-download").click({ timeout: ACT }),
    ]);
    const text = await readFile(await download.path(), "utf8");
    return { text, data: JSON.parse(text) };
  };

  await group(
    "W9",
    ["cadangan gagal simpan diimpor sesudah muat ulang: 1 diganti dan nilai baru pulih", "RT tanpa suntingan tertunda dicadangkan dengan diubah aslinya"],
    async () => {
      await openBackup("W9");
      await seed(2027, 1, "04");
      await reloadApp();
      const stamps = (backup) => Object.fromEntries(backup.data.rts.map((rt) => [rt.id, rt.diubah]));
      const clean = stamps(await exportFile());
      await openRtFromList("03");
      await breakWrites(0);
      await cell(0, "k5").fill("77", { timeout: ACT });
      await at("s-fail-download").waitFor({ state: "visible", timeout: ACT });
      await openRtFromList("04");
      const backup = await failDownload();
      await reloadApp();
      await openRtFromList("03");
      const result = await importFile(backup.text);
      const k5 = await until(async () => ((await cell(0, "k5").inputValue()) === "77" ? "77" : ""), 3000);
      const kept = stamps(backup)["2027-T1-04"];
      return [
        [/1 diganti/.test(result) && k5 === "77", `hasil="${result}" k5=${k5}`],
        [kept === clean["2027-T1-04"], `asli=${clean["2027-T1-04"]} cadangan=${kept}`],
      ];
    },
  );

  await group("W10", ["cadangan draf scan yang gagal disimpan diimpor memulihkan baris draf"], async () => {
    await openScan("W10");
    await scanDraft();
    await breakWrites(0);
    await at("s-scan-save").click({ timeout: ACT });
    await at("s-scan-confirm-ok").click({ timeout: ACT });
    await at("s-fail-download").waitFor({ state: "visible", timeout: ACT });
    const backup = await failDownload();
    await reloadApp();
    await openRtFromList("03");
    const result = await importFile(backup.text);
    const rows = await until(async () => ((await screenK5()) === "30,28" ? "30,28" : ""), 3000);
    return [[/1 diganti/.test(result) && rows === "30,28", `hasil="${result}" layar=${await screenK5()}`]];
  });

  // ---------- P1-P3 (T-076, T-077, D-086, D-087, D-096): periode berjalan saat dibuka, spkrt-periode diabaikan, nomor lama, data di luar 2027 ----------
  await group("P1", ["pilihan triwulan tidak disimpan ke spkrt-periode dan muat ulang kembali ke periode berjalan"], async () => {
    await openApp("P1");
    const running = await runningTriwulan();
    const other = running === 3 ? 2 : 3;
    await pick(other);
    await openDrawer();
    const drawerBefore = ((await at("drawer-periode").textContent()) ?? "").trim();
    await closeOverlays();
    const storedAfterPick = await page.evaluate(() => localStorage.getItem("spkrt-periode"));
    await page.evaluate(() => localStorage.setItem("spkrt-periode", "4"));
    await settleIcons();
    await page.reload({ waitUntil: "load", timeout });
    await page.waitForFunction(() => window.__ready === true && Boolean(window.__lembar), null, { timeout });
    await openDashboard();
    const activeAfterReload = await page.locator(`${role("dash-triwulan")} button[aria-pressed="true"]`).getAttribute("data-triwulan");
    const storedAfterReload = await page.evaluate(() => localStorage.getItem("spkrt-periode"));
    return [[
      drawerBefore === `Triwulan ${ROMAN[other - 1]} 2027` &&
        storedAfterPick === null &&
        activeAfterReload === String(running) &&
        storedAfterReload === "4",
      `drawer=${drawerBefore} storedPick=${storedAfterPick} afterReload=${activeAfterReload} expected=${running}`,
    ]];
  });

  await group(
    "P2",
    [
      "-1 bersama -01: Alert bentrok menyebut id, kedua dokumen tetap tampil dan tersimpan",
      "-2 tunggal sudah dibakukan menjadi -02 pada daftar pertama",
      "data 2026 tidak tampil tetapi ikut ekspor",
    ],
    async () => {
      await openApp("P2", { open: false });
      await page.evaluate(async () => {
        const backend = await window.__lembar.openIdbBackend();
        const stamp = "2026-12-18T10:00:00.000Z";
        for (const [tahun, nomorRt] of [[2027, "1"], [2027, "01"], [2027, "2"], [2026, "05"]]) {
          await backend.put({ id: `${tahun}-T1-${nomorRt}`, tahun, triwulan: 1, nomorRt, art: [], dicek: [], dibuat: stamp, diubah: stamp });
        }
      });
      await pick(1);
      await openRtFromList("01");
      await at("s-nomor-bentrok").waitFor({ state: "visible", timeout: ACT });
      await until(async () => (await listRuta()).length === 3);
      const alert = ((await at("s-nomor-bentrok").innerText()) ?? "").replace(/\s+/g, " ");
      const shown = (await listRuta()).map((r) => r.id).sort().join(",");
      const stored = await page.evaluate(async () => (await (await window.__lembar.openIdbBackend()).getAll()).map((rt) => rt.id).sort().join(","));
      const exported = (await exportFile()).data.rts.map((rt) => rt.id);
      return [
        [alert.includes("2027-T1-1") && shown.includes("2027-T1-01") && shown.split(",").includes("2027-T1-1") && stored.split(",").includes("2027-T1-1"), `alert="${alert}" tampil=${shown}`],
        [shown.includes("2027-T1-02") && !stored.split(",").includes("2027-T1-2"), `tampil=${shown} idb=${stored}`],
        [!shown.includes("2026") && exported.includes("2026-T1-05"), `tampil=${shown} ekspor=${exported.join(",")}`],
      ];
    },
  );

  await group(
    "N1",
    [
      "urutan menu D-093, tanpa RUTA pun Cadangan bisa dibuka",
      "0001 menjadi RUTA 01 dengan badge '1 error'; 11 ditolak dengan pesan",
      "membuka RUTA 02 menutup RUTA 01",
      "Ringkasan memuat temuan; Dokumen LK memuat enam kelompok",
      "lebar 360 px tanpa gulir samping di dua tema, target menu >= 44 px, footer di bawah",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openApp("N1", { open: false });
      await openDrawer();
      const order = await page.locator('nav[aria-label="Menu utama"] button[data-role]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-role")).join(","));
      await closeOverlays();
      await openCadangan();
      await closeCadangan();
      await addRt("0001");
      await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
      const first = await until(async () => {
        const t = (await listRuta())[0]?.text ?? "";
        return /1 error/.test(t) ? t : "";
      });
      await addRt("11");
      const rejected = ((await at("nav-ruta-msg").textContent()) ?? "").trim();
      await at("nav-ruta-cancel").click({ timeout: ACT });
      await closeOverlays();
      await addRt("2");
      await openDrawer();
      const ruta = (n) => page.locator(`${role("nav-ruta")}[data-nomor="${n}"]`);
      await ruta("01").click({ timeout: ACT });
      await ruta("02").click({ timeout: ACT });
      const expanded = [await ruta("01").getAttribute("aria-expanded"), await ruta("02").getAttribute("aria-expanded")].join(",");
      const layout = [];
      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        layout.push(
          await page.evaluate(() => {
            const content = document.querySelector('[data-slot="sheet-content"]').getBoundingClientRect();
            const footer = document.querySelector('[data-role="drawer-footer"]').getBoundingClientRect();
            const heights = [...document.querySelectorAll('nav[aria-label="Menu utama"] button')].map((n) => n.getBoundingClientRect().height);
            return document.documentElement.scrollWidth <= window.innerWidth && Math.min(...heights) >= 43.5 && Math.abs(content.bottom - footer.bottom) <= 1;
          }),
        );
      }
      await at("nav-ringkasan").click({ timeout: ACT });
      await at("ringkasan-finding").first().waitFor({ state: "visible", timeout: ACT });
      const summaryShown = await at("ringkasan-finding").count();
      await openDrawer();
      await at("nav-lk").click({ timeout: ACT });
      const options = await at("lk-kelompok").locator("option").count();
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [order === "nav-dashboard,nav-cari,nav-ruta-add,nav-bantuan", order],
        [Boolean(first) && /RUTA 01/.test(first) && /1 sampai 10/.test(rejected), `baris="${first}" pesan="${rejected}"`],
        [expanded === "false,true", expanded],
        [summaryShown > 0 && options === 6, `temuan=${summaryShown} opsi=${options}`],
        [layout.every(Boolean), JSON.stringify(layout)],
      ];
    },
  );

  // ---------- N2 (T-077): SplitNav & dialog konfirmasi triwulan di Dashboard ----------
  await group(
    "N2",
    [
      "Dashboard memuat dash-triwulan berlabel 'Triwulan' dengan 4 tombol Tw I-IV >= 44 px, efek belah transisi transform 200 ms, motion-reduce:transition-none, tanpa geser dan tanpa gulir 360 px di tema terang & gelap",
      "klik periode berjalan atau yang sudah aktif tidak membuka dialog; klik di luar periode berjalan membuka AlertDialog, Batal tidak mengubah apa pun",
      "Ya, pilih mengubah drawer-periode dan daftar RUTA; memilih kembali periode berjalan langsung pindah tanpa dialog",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openApp("N2", { open: false });
      const running = await runningTriwulan();
      const other = running === 3 ? 2 : 3;
      await seed(2027, running, "01");
      await seed(2027, other, "02");
      await openDashboard();

      const splitChecks = [];
      const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      try {
        for (const dark of [false, true]) {
          await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
          splitChecks.push(
            await page.evaluate((expectedActive) => {
              const groupEl = document.querySelector('[data-role="dash-triwulan"]');
              const labelEl = document.getElementById(groupEl?.getAttribute("aria-labelledby") ?? "");
              const buttons = [...(groupEl?.querySelectorAll("button[data-triwulan]") ?? [])];
              const rects = buttons.map((b) => b.getBoundingClientRect());
              const activeIdx = buttons.findIndex((b) => b.getAttribute("aria-pressed") === "true");
              const gapSplit =
                activeIdx >= 0
                  ? [
                      activeIdx > 0 ? rects[activeIdx].left - rects[activeIdx - 1].right : null,
                      activeIdx < rects.length - 1 ? rects[activeIdx + 1].left - rects[activeIdx].right : null,
                    ].filter((v) => v !== null)
                  : [];
              const cs = buttons[0] ? getComputedStyle(buttons[0]) : null;
              return {
                dark: document.documentElement.classList.contains("dark"),
                labelText: labelEl?.textContent?.trim() ?? "",
                count: buttons.length,
                labels: buttons.map((b) => b.textContent?.trim()).join(","),
                quarters: buttons.map((b) => b.getAttribute("data-triwulan")).join(","),
                activeQuarter: buttons[activeIdx]?.getAttribute("data-triwulan") ?? null,
                expectedActive: String(expectedActive),
                minH: Math.min(...rects.map((r) => r.height)),
                splitGapsOk: gapSplit.length > 0 && gapSplit.every((g) => g >= 4),
                transitionOk:
                  Boolean(cs) &&
                  cs.transitionProperty.includes("transform") &&
                  cs.transitionDuration === "0.2s" &&
                  cs.transitionTimingFunction === "cubic-bezier(0.22, 1, 0.36, 1)",
                noScroll: document.documentElement.scrollWidth <= window.innerWidth && groupEl.scrollWidth <= groupEl.clientWidth,
              };
            }, running),
          );
        }
      } finally {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), wasDark);
      }

      await page.emulateMedia({ reducedMotion: "reduce" });
      const reducedProp = await dashQuarterBtn(1).evaluate((el) => getComputedStyle(el).transitionProperty);
      await page.emulateMedia({ reducedMotion: "no-preference" });

      // Klik periode aktif (running) -> tidak membuka dialog.
      await dashQuarterBtn(running).click({ timeout: ACT });
      await page.waitForTimeout(150);
      const dialogOnSame = await at("dash-periode-dialog").count();

      // Klik di luar periode berjalan -> AlertDialog muncul dengan teks dan ukuran tombol >= 44 px.
      await dashQuarterBtn(other).click({ timeout: ACT });
      await at("dash-periode-dialog").waitFor({ state: "visible", timeout: ACT });
      await drainAnimations(at("dash-periode-dialog"));
      const dialogInfo = await page.evaluate(() => {
        const dlg = document.querySelector('[data-role="dash-periode-dialog"]');
        const title = dlg?.querySelector('[data-slot="alert-dialog-title"]')?.textContent?.trim() ?? "";
        const desc = dlg?.querySelector('[data-slot="alert-dialog-description"]')?.textContent?.trim() ?? "";
        const cancelRect = dlg?.querySelector('[data-role="dash-periode-cancel"]')?.getBoundingClientRect();
        const confirmRect = dlg?.querySelector('[data-role="dash-periode-confirm"]')?.getBoundingClientRect();
        return {
          title,
          desc,
          cancelH: Math.round(cancelRect?.height ?? 0),
          confirmH: Math.round(confirmRect?.height ?? 0),
        };
      });

      // Batal -> tidak mengubah apa pun.
      await at("dash-periode-cancel").click({ timeout: ACT });
      await at("dash-periode-dialog").waitFor({ state: "detached", timeout: ACT });
      const activeAfterCancel = await page.locator(`${role("dash-triwulan")} button[aria-pressed="true"]`).getAttribute("data-triwulan");
      const rtsAfterCancel = (await listRuta()).map((r) => r.nomor).join(",");
      await openDrawer();
      const drawerAfterCancel = ((await at("drawer-periode").textContent()) ?? "").trim();
      await closeOverlays();

      // Ya, pilih -> mengubah drawer-periode dan daftar RUTA.
      await dashQuarterBtn(other).click({ timeout: ACT });
      await at("dash-periode-dialog").waitFor({ state: "visible", timeout: ACT });
      await at("dash-periode-confirm").click({ timeout: ACT });
      await at("dash-periode-dialog").waitFor({ state: "detached", timeout: ACT });
      await until(async () => (await dashQuarterBtn(other).getAttribute("aria-pressed")) === "true");
      const rtsAfterConfirm = await until(async () => {
        const list = (await listRuta()).map((r) => r.nomor).join(",");
        return list === "02" ? list : "";
      });
      await openDrawer();
      const drawerAfterConfirm = ((await at("drawer-periode").textContent()) ?? "").trim();
      await closeOverlays();

      // Pilih kembali periode berjalan -> tanpa dialog.
      await dashQuarterBtn(running).click({ timeout: ACT });
      await page.waitForTimeout(150);
      const dialogOnRunning = await at("dash-periode-dialog").count();
      await until(async () => (await dashQuarterBtn(running).getAttribute("aria-pressed")) === "true");
      const rtsBackRunning = await until(async () => {
        const list = (await listRuta()).map((r) => r.nomor).join(",");
        return list === "01" ? list : "";
      });

      await page.setViewportSize({ width: 390, height: 844 });

      const splitOk =
        splitChecks.every(
          (c) =>
            c.labelText === "Triwulan" &&
            c.count === 4 &&
            c.labels === "Tw I,Tw II,Tw III,Tw IV" &&
            c.quarters === "1,2,3,4" &&
            c.activeQuarter === c.expectedActive &&
            c.minH >= 43.5 &&
            c.splitGapsOk &&
            c.transitionOk &&
            c.noScroll,
        ) && reducedProp === "none";

      const dialogOk =
        dialogOnSame === 0 &&
        dialogInfo.title === `Pindah ke Tw ${ROMAN[other - 1]}?` &&
        dialogInfo.desc === `Periode berjalan: Tw ${ROMAN[running - 1]}.` &&
        dialogInfo.cancelH >= 44 &&
        dialogInfo.confirmH >= 44 &&
        activeAfterCancel === String(running) &&
        drawerAfterCancel === `Triwulan ${ROMAN[running - 1]} 2027` &&
        rtsAfterCancel === "01";

      const confirmOk =
        rtsAfterConfirm === "02" &&
        drawerAfterConfirm === `Triwulan ${ROMAN[other - 1]} 2027` &&
        dialogOnRunning === 0 &&
        rtsBackRunning === "01";

      return [
        [splitOk, `checks=${JSON.stringify(splitChecks)} reduced=${reducedProp}`],
        [dialogOk, `same=${dialogOnSame} dlg=${JSON.stringify(dialogInfo)} cancel=${activeAfterCancel}/${drawerAfterCancel}/${rtsAfterCancel}`],
        [confirmOk, `confirm=${rtsAfterConfirm}/${drawerAfterConfirm} dlgRun=${dialogOnRunning} back=${rtsBackRunning}`],
      ];
    },
  );

  // ---------- N4 (T-078): kartu Ruta dan progres ----------
  await group(
    "N4",
    [
      "kartu Ruta: 'Ruta didata 1 dari 10', error dan peringatan berlabel teks",
      "ketuk jumlah error menampilkan ruta bermasalah; baris membuka Ringkasan",
      "bar progres memakai transform 500 ms; reduced motion tanpa transisi",
      "lebar 360 px tanpa gulir samping di dua tema, tombol angka >= 44 px",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openApp("N4", { open: false });
      await seed(2027, 1, "03");
      await pick(1);
      await addRt("01");
      await openDashboard();
      const didata = await until(async () => {
        const t = ((await at("dash-didata").textContent()) ?? "").trim();
        return /1 dari 10/.test(t) ? t : "";
      });
      const counts = [await at("dash-error").innerText(), await at("dash-warning").innerText()];
      const bar = page.locator(`${role("dash-progres")} [data-slot="progress-indicator"]`);
      const style = () => bar.evaluate((n) => [getComputedStyle(n).transitionProperty, getComputedStyle(n).transitionDuration, n.style.transform].join("|"));
      const heights = [(await at("dash-error").boundingBox())?.height ?? 0, (await at("dash-warning").boundingBox())?.height ?? 0];
      // Bar bergerak dua frame sesudah data termuat: tunggu nilainya.
      await until(async () => (await style()).includes("translateX(-90%)"));
      const moving = await style();
      await page.emulateMedia({ reducedMotion: "reduce" });
      const reduced = (await until(async () => {
        const s = await style();
        return s.startsWith("none|") ? s : "";
      })) || (await style());
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const layout = [];
      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        layout.push(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      }
      await at("dash-error").click({ timeout: ACT });
      await at("dash-temuan-row").first().click({ timeout: ACT });
      await at("panel-ringkasan").waitFor({ state: "visible", timeout: ACT });
      const summary = await at("ringkasan-finding").count();
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [Boolean(didata) && /[1-9]\d*\s*error/i.test(counts[0]) && /\d+\s*peringatan/i.test(counts[1]), `didata="${didata}" angka=${JSON.stringify(counts)}`],
        [summary > 0, `temuan=${summary}`],
        [moving.startsWith("transform|0.5s|") && /translateX\(-90%\)/.test(moving) && reduced.startsWith("none|"), `gerak=${moving} reduced=${reduced}`],
        [layout.every(Boolean) && Math.min(...heights) >= 43.5, `lebar=${layout} tinggi=${heights}`],
      ];
    },
  );

  // ---------- N3 (T-077 putaran 2): review user ----------
  await group(
    "N3",
    [
      "periode di kepala drawer, di bawah judul, warna primary dengan kontras >= 4,5:1 di dua tema",
      "Dashboard kosong punya Tambah RUTA (dialog sama); hilang sesudah ada RUTA",
      "Keterangan ART: judul sticky di bawah header; status utama jadi toast yang bisa ditutup",
      "Dokumen LK dan S: judul 'Dokumen X | RUTA 01' sticky dan tombol Scan Dokumen membuka ScanDialog",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 640 });
      await openApp("N3", { open: false });
      await openDashboard();
      await at("dash-ruta-add").waitFor({ state: "visible", timeout: ACT });
      const addHeight = (await at("dash-ruta-add").boundingBox())?.height ?? 0;
      const addPos = await page.evaluate(() => {
        const panel = document.querySelector('[data-role="panel-dashboard"]');
        const box = panel.querySelector('[data-role="dash-konten"]').getBoundingClientRect();
        const add = panel.querySelector('[data-role="dash-ruta-add"]').getBoundingClientRect();
        const nav = panel.querySelector('[data-role="dash-triwulan"]').getBoundingClientRect();
        return { navBottom: nav.bottom, boxTop: box.top, boxBottom: box.bottom, boxLeft: box.left, addTop: add.top, addLeft: add.left };
      });
      const addBelow =
        addPos.navBottom <= addPos.boxTop && addPos.boxBottom <= addPos.addTop && Math.abs(addPos.addLeft - addPos.boxLeft) <= 1;

      const brand = [];
      await openDrawer();
      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        await page.waitForTimeout(300);
        brand.push(
          await page.evaluate(() => {
            const head = document.querySelector('[data-role="drawer-brand"]');
            const periode = head?.querySelector('[data-role="drawer-periode"]');
            const title = head?.querySelector('[data-slot="sheet-title"]');
            const canvas = document.createElement("canvas").getContext("2d");
            const lum = (color) => {
              canvas.clearRect(0, 0, 1, 1);
              canvas.fillStyle = color;
              canvas.fillRect(0, 0, 1, 1);
              const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => {
                const c = v / 255;
                return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
              });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            if (!periode || !title) return false;
            const bg = getComputedStyle(document.querySelector('[data-slot="sheet-content"]')).backgroundColor;
            const [hi, lo] = [lum(getComputedStyle(periode).color), lum(bg)].sort((a, b) => b - a);
            const p = periode.getBoundingClientRect();
            const t = title.getBoundingClientRect();
            return p.top >= t.bottom - 1 && Math.abs(p.left - t.left) <= 1 && (hi + 0.05) / (lo + 0.05) >= 4.5;
          }),
        );
      }
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
      await closeOverlays();

      await at("dash-ruta-add").click({ timeout: ACT });
      await at("nav-ruta-nomor").fill("1");
      await at("nav-ruta-save").click({ timeout: ACT });
      await at("s-art-add").waitFor({ state: "visible", timeout: ACT });
      await at("s-store-close").waitFor({ state: "visible", timeout: ACT });
      const closeHeight = (await at("s-store-close").boundingBox())?.height ?? 0;
      await at("s-store-close").click({ timeout: ACT });
      await at("s-store-close").waitFor({ state: "detached", timeout: ACT });

      // Judul harus menempel tepat di bawah header sesudah digulir.
      const stuck = (panel) =>
        page.evaluate((name) => {
          const section = document.querySelector(`[data-role="panel-${name}"]`);
          section.style.minHeight = "200vh";
          window.scrollTo(0, 300);
          const header = document.querySelector('[data-role="app-header-bar"]').getBoundingClientRect();
          const title = section.querySelector('[data-role="page-title"]');
          const top = title.getBoundingClientRect().top;
          const result = { ok: Math.abs(header.top) <= 1 && Math.abs(top - header.bottom) <= 1, text: title.textContent };
          section.style.minHeight = "";
          window.scrollTo(0, 0);
          return result;
        }, panel);
      const art = await stuck("art");

      const docs = [];
      for (const [view, label] of [["lk", "Dokumen LK"], ["s", "Dokumen S"]]) {
        await openDrawer();
        await at(`nav-${view}`).click({ timeout: ACT });
        const title = await stuck(view);
        const scan = page.locator(`${role(`panel-${view}`)} ${role("dokumen-scan")}`);
        const height = (await scan.boundingBox())?.height ?? 0;
        await scan.click({ timeout: ACT });
        await at("scan-dialog").waitFor({ state: "visible", timeout: ACT });
        await page.keyboard.press("Escape");
        await at("scan-dialog").waitFor({ state: "detached", timeout: ACT });
        docs.push({ ...title, height, ok: title.ok && height >= 43.5 && title.text === `${label} | RUTA 01` });
      }

      await openDashboard();
      const addAfter = await at("dash-ruta-add").count();
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [brand.every(Boolean), JSON.stringify(brand)],
        [addHeight >= 43.5 && addBelow && addAfter === 0, `tinggi=${addHeight} posisi=${JSON.stringify(addPos)} sesudah=${addAfter}`],
        [art.ok && closeHeight >= 43.5, `${JSON.stringify(art)} tutup=${closeHeight}`],
        [docs.every((d) => d.ok), JSON.stringify(docs)],
      ];
    },
  );

  // ---------- V11 & TT1-TT3 (T-090, D-098): posisi kotak draf dan tooltip nama kolom ----------
  const COLUMN_LABELS = {
    k3: "Hubungan dengan Kepala Rumah Tangga",
    k4: "Jenis Kelamin",
    k5: "Umur (Tahun)",
    k6: "Status Perkawinan",
    k7: "Partisipasi Sekolah",
    k8: "Jenjang Pendidikan Tertinggi yang Sedang/Pernah Diikuti",
    k9: "Ijazah/STTB Tertinggi yang Dimiliki",
    k10: "Sarana Angkutan yang Biasa Digunakan untuk Sekolah",
    k11: "Cara Pemesanan Sarana Angkutan untuk Sekolah",
    k12: "Apakah Bekerja dalam Periode Survei",
    k13: "Status Pekerjaan Utama",
    k14: "Sarana Angkutan yang Biasa Digunakan untuk Bekerja",
    k15: "Cara Pemesanan Sarana Angkutan untuk Bekerja",
  };
  const tooltip = () => page.locator('[data-slot="tooltip-content"]');
  const openTooltipRt = async (label) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await openApp(label, { open: false });
    await pick(1);
    await addRt("01");
    await at("s-art-add").click({ timeout: ACT });
  };
  const tooltipState = (col) =>
    until(async () => {
      if ((await tooltip().count()) !== 1) return null;
      await drainAnimations(tooltip());
      return page.evaluate((name) => {
        const tip = document.querySelector('[data-slot="tooltip-content"]');
        const input = document.querySelector(`[data-role="s-cell-${name}"]`);
        const t = tip.getBoundingClientRect();
        const i = input.getBoundingClientRect();
        const described = input.getAttribute("aria-describedby");
        const covers = [
          document.querySelector('[data-role="app-header-bar"]'),
          document.querySelector('[data-role="panel-art"] [data-role="page-title"]'),
        ].map((n) => n.getBoundingClientRect().bottom);
        return {
          text: tip.textContent.trim(),
          focused: document.activeElement === input,
          described: described ? document.getElementById(described)?.textContent : null,
          label: input.getAttribute("aria-label"),
          inside: t.left >= 0 && t.right <= window.innerWidth && t.top >= Math.max(...covers) - 1 && t.bottom <= window.innerHeight,
          placed: t.bottom <= i.top + 1 || t.top >= i.bottom - 1,
          above: t.bottom <= i.top + 1,
          width: Math.round(t.width),
          passThrough: getComputedStyle(tip).pointerEvents === "none",
        };
      }, col);
    });

  await group("V11", ["draf scan: urutan tabel, Tambah ART, kotak s-scan-draft, lalu Rekap; kotak di luar fieldset"], async () => {
    await openScan("V11");
    await scanDraft();
    const order = await page.evaluate(() => {
      const list = document.querySelector('[data-role="s-art-list"]');
      const add = document.querySelector('[data-role="s-art-add"]');
      const box = document.querySelector('[data-role="s-scan-draft"]');
      const rekap = document.querySelector('[data-role="s-rekap"]');
      const after = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return { sorted: after(list, add) && after(add, box) && after(box, rekap), outside: box.closest("fieldset") === null };
    });
    return [[order.sorted && order.outside, JSON.stringify(order)]];
  });

  await group("V12", ["kotak s-scan-draft bergaya kartu Temuan dengan badge Peringatan"], async () => {
    await openScan("V12");
    await scanDraft();
    const box = await page.evaluate(() => {
      const node = document.querySelector('[data-role="s-scan-draft"]');
      return {
        badge: node.querySelector('[data-slot="badge"]')?.textContent.trim() ?? null,
        stripe: getComputedStyle(node).borderLeftWidth,
      };
    });
    return [[box.badge === "Peringatan" && box.stripe === "4px", JSON.stringify(box)]];
  });

  await group(
    "TT1",
    ["fokus tiap kolom (3)-(15) menampilkan satu tooltip bertulisan persis, di dalam layar 360 px, tanpa mengganggu input", "ketikan tetap masuk, tooltip hilang saat blur dan Escape, Tab membuka tooltip kolom berikutnya"],
    async () => {
      await openTooltipRt("TT1");
      const bad = [];
      for (const [col, text] of Object.entries(COLUMN_LABELS)) {
        await cell(0, col).click({ timeout: ACT });
        const s = await tooltipState(col);
        const ok =
          s && s.text === text && s.focused && s.described === text && s.label === `ART 1 kolom (${col.slice(1)})` && s.inside && s.placed && s.width <= 256 && s.passThrough;
        if (!ok) bad.push({ col, ...s });
      }
      await cell(0, "k3").click({ timeout: ACT });
      await page.keyboard.type("1");
      const value = await cell(0, "k3").inputValue();
      await page.keyboard.press("Escape");
      const escaped = await until(async () => (await tooltip().count()) === 0);
      await page.keyboard.press("Tab");
      const next = await tooltipState("k4");
      await cell(0, "k4").blur();
      const blurred = await until(async () => (await tooltip().count()) === 0);
      return [
        [bad.length === 0, JSON.stringify(bad)],
        [value === "1" && escaped === true && next?.text === COLUMN_LABELS.k4 && blurred === true, `k3=${value} escape=${escaped} tab=${next?.text} blur=${blurred}`],
      ];
    },
  );

  await group(
    "TT2",
    ["input tepat di bawah judul sticky: tooltip tidak tertutup header atau judul", "kontras tooltip >= 4,5:1 di tema terang dan gelap"],
    async () => {
      await openTooltipRt("TT2");
      await page.evaluate(() => {
        const input = document.querySelector('[data-role="s-cell-k8"]');
        const title = document.querySelector('[data-role="panel-art"] [data-role="page-title"]');
        document.querySelector('[data-role="panel-art"]').style.minHeight = "200vh";
        window.scrollBy(0, input.getBoundingClientRect().top - title.getBoundingClientRect().height - 64 - 4);
      });
      await cell(0, "k8").focus();
      const s = await tooltipState("k8");
      const ratios = [];
      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        ratios.push(await ratioOf(tooltip()));
      }
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [Boolean(s) && s.inside && s.placed && !s.above, JSON.stringify(s)],
        [ratios.every((r) => r >= 4.5), JSON.stringify(ratios)],
      ];
    },
  );

  // ---------- K1-K2 (T-079, D-086): kartu Jadwal ----------
  const jadwalUrl = `${baseUrl}/data/jadwal.json`;
  const dua = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const hariIni = `${now.getFullYear()}-${dua(now.getMonth() + 1)}-${dua(now.getDate())}`;
  const openJadwal = async (label, body) => {
    await page.unroute(jadwalUrl).catch(() => {});
    await page.route(jadwalUrl, (route) => route.fulfill({ status: 200, contentType: "application/json", body }));
    await openApp(label);
    await at("dash-jadwal").waitFor({ state: "visible", timeout: ACT });
  };
  const acaraText = async () => ((await at("dash-acara").textContent()) ?? "").trim();

  await group(
    "K1",
    [
      "kartu Jadwal di antara Ruta dan Cadangan; awal hari ini; baris rusak dilewati",
      "tanggal berjadwal bertitik dan ber-aria-label; tanggal lain menampilkan 'Tidak ada acara.'",
      "sel tanggal dan tombol bulan >= 44 px, 360 px tanpa gulir samping di dua tema",
      "geser bulan dan pilih tanggal tidak mengubah periode aktif",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      await openJadwal(
        "K1",
        JSON.stringify([{ tanggal: hariIni, judul: "Acara uji" }, { tanggal: "2027-02-30", judul: "Rusak" }, { judul: "Tanpa tanggal" }]),
      );
      await until(async () => (await acaraText()).includes("Acara uji"));
      const first = await acaraText();
      const order = await page.evaluate(() =>
        [...document.querySelectorAll('[data-role="dash-ruta"], [data-role="dash-jadwal"], [data-role="dash-cadangan"]')].map((n) => n.getAttribute("data-role")).join(","),
      );
      const today = page.locator(`${role("dash-jadwal")} td[data-today="true"]`).first();
      const dot = await today.evaluate((td) => getComputedStyle(td, "::after").width);
      const aria = (await today.locator("button").getAttribute("aria-label")) ?? "";
      const layout = [];
      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        layout.push(
          await page.evaluate(() => {
            const card = document.querySelector('[data-role="dash-jadwal"]');
            const sizes = [...card.querySelectorAll("table button, nav button")].map((n) => n.getBoundingClientRect());
            return {
              min: Math.min(...sizes.map((r) => Math.min(r.width, r.height))),
              scroll: document.documentElement.scrollWidth,
              inner: window.innerWidth,
              clipped: card.scrollWidth > card.clientWidth,
            };
          }),
        );
      }
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
      const pressed = () => page.locator(`${role("dash-triwulan")} button[aria-pressed="true"]`).getAttribute("data-triwulan");
      const before = await pressed();
      await page.locator(`${role("dash-jadwal")} td:not([data-today]):not([data-outside]) button`).first().click({ timeout: ACT });
      const other = await acaraText();
      await page.locator(`${role("dash-jadwal")} button[aria-label="Bulan berikutnya"]`).click({ timeout: ACT });
      await page.locator(`${role("dash-jadwal")} td:not([data-outside]) button`).nth(10).click({ timeout: ACT });
      const after = await pressed();
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [order === "dash-ruta,dash-jadwal,dash-cadangan" && first.includes("Acara uji") && !first.includes("Rusak"), `urutan=${order} acara="${first}"`],
        [dot === "6px" && aria.includes("ada acara") && other.includes("Tidak ada acara."), `titik=${dot} aria="${aria}" lain="${other}"`],
        [layout.every((l) => l.min >= 43.5 && l.scroll <= l.inner && !l.clipped), JSON.stringify(layout)],
        [before === after, `periode=${before}/${after}`],
      ];
    },
  );

  await group("K2", ["jadwal.json rusak: pesan galat di kartu, Dashboard tetap tampil"], async () => {
    await openJadwal("K2", "{rusak");
    await until(async () => (await acaraText()).includes("tidak bisa dimuat"));
    const text = await acaraText();
    const cards = [await at("dash-ruta").isVisible(), await at("dash-cadangan").isVisible()];
    await page.unroute(jadwalUrl);
    return [[text.includes("tidak bisa dimuat") && cards.every(Boolean), `acara="${text}" kartu=${cards}`]];
  });

  // ---------- K3 (T-093): kartu Dashboard seragam, Skeleton, kalender selebar kartu ----------
  await group(
    "K3",
    [
      "kartu Ruta, Jadwal, Cadangan memakai Card; data-role dan nama region tetap",
      "selama jadwal.json dimuat tampil Skeleton role=status 'Memuat jadwal', hilang sesudah termuat",
      "360 dan 576 px: lebar kalender = area isi kartu (selisih <= 1 px), sel persegi",
      "360 dan 576 px: sel dan tombol bulan >= 44 px, tanpa gulir samping di dua tema",
    ],
    async () => {
      await page.setViewportSize({ width: 360, height: 800 });
      let lepas;
      const tahan = new Promise((resolve) => (lepas = resolve));
      await page.unroute(jadwalUrl).catch(() => {});
      await page.route(jadwalUrl, async (route) => {
        await tahan;
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      });
      let skeleton;
      try {
        await openApp("K3");
        await at("dash-jadwal").waitFor({ state: "visible", timeout: ACT });
        skeleton = await at("dash-acara").evaluate((el) => {
          const node = el.querySelector('[role="status"][aria-label="Memuat jadwal"]');
          return Boolean(node) && (node.matches('[data-slot="skeleton"]') || Boolean(node.querySelector('[data-slot="skeleton"]')));
        });
      } finally {
        lepas();
      }
      await until(async () => (await at("dash-acara").locator('[aria-label="Memuat jadwal"]').count()) === 0);
      const kartu = await page.evaluate(() =>
        [
          ["dash-ruta", "Ruta"],
          ["dash-jadwal", "Jadwal"],
          ["dash-cadangan", "Cadangan"],
        ].map(([role, nama]) => {
          const node = document.querySelector(`[data-role="${role}"]`);
          return Boolean(node?.matches('[data-slot="card"][role="region"]')) && node.getAttribute("aria-label") === nama;
        }),
      );
      const ukuran = [];
      for (const width of [360, 576]) {
        await page.setViewportSize({ width, height: 800 });
        for (const dark of [false, true]) {
          await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
          ukuran.push(
            await page.evaluate(() => {
              const card = document.querySelector('[data-role="dash-jadwal"]');
              const content = card.querySelector('[data-slot="card-content"]');
              const style = getComputedStyle(content);
              const isi = content.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
              const sel = [...card.querySelectorAll("table button")].map((n) => n.getBoundingClientRect());
              const semua = [...sel, ...[...card.querySelectorAll("nav button")].map((n) => n.getBoundingClientRect())];
              return {
                lebar: window.innerWidth,
                isi,
                grid: card.querySelector("table").getBoundingClientRect().width,
                miring: Math.max(...sel.map((r) => Math.abs(r.width - r.height))),
                min: Math.min(...semua.map((r) => Math.min(r.width, r.height))),
                scroll: document.documentElement.scrollWidth,
              };
            }),
          );
        }
      }
      await page.evaluate(() => document.documentElement.classList.remove("dark"));
      await page.setViewportSize({ width: 390, height: 844 });
      await page.unroute(jadwalUrl);
      return [
        [kartu.every(Boolean), `card=${kartu}`],
        [skeleton, `skeleton=${skeleton}`],
        [ukuran.every((u) => Math.abs(u.grid - u.isi) <= 1 && u.miring <= 1), JSON.stringify(ukuran)],
        [ukuran.every((u) => u.min >= 43.5 && u.scroll <= u.lebar), JSON.stringify(ukuran)],
      ];
    },
  );

  // ---------- K4 (T-094): ketuk temuan memfokuskan sel ART terkait ----------
  await group(
    "K4",
    [
      "daftar Temuan ART: ketuk S4-KERJA-1 baris 1 memfokuskan ART 1 kolom (12), terlihat di bawah judul sticky",
      "temuan dijalankan dengan keyboard, >= 44 px, nama memuat pesan, 'Sudah dicek' tidak bersarang; ketuk ulang tetap fokus",
      "temuan tingkat RT menuju baris 1; tabel kosong: temuan tidak bisa diketuk",
      "Ringkasan (halaman ART belum pernah dibuka): ketuk temuan membuka ART dan memfokuskan sel",
      "membuka ART lewat menu sesudahnya tidak memindahkan fokus",
    ],
    async () => {
      const KEY = '[data-key="S4-KERJA-1#0"]';
      const active = () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
      const focused = (label) => until(async () => (await active()) === label);
      const inView = () =>
        until(() =>
          page.evaluate(() => {
            const r = document.activeElement.getBoundingClientRect();
            const title = document.querySelector('[data-role="panel-art"] [data-role="page-title"]').getBoundingClientRect();
            return r.top >= title.bottom && r.bottom <= window.innerHeight;
          }),
        );
      const go = () => page.locator(`${role("s-finding")}${KEY} ${role("s-finding-go")}`);

      await page.setViewportSize({ width: 390, height: 640 });
      await openApp("K4");
      await addRt("1");
      await openRtFromList("01");
      await at("s-art-add").click({ timeout: ACT });
      await fillRow(0, { k3: "1", k4: "1", k5: "30", k6: "2", k7: "1", k12: "1" });
      await go().click({ timeout: ACT });
      const tap = await focused("ART 1 kolom (12)");
      const visible = tap && (await inView());

      const box = await go().boundingBox();
      const name = await go().innerText();
      const nested = await page.locator(`${role("s-finding-go")} button`).count();
      await go().focus();
      await page.keyboard.press("Enter");
      const byKey = await focused("ART 1 kolom (12)");
      await page.evaluate(() => document.activeElement.blur());
      await go().click({ timeout: ACT });
      const again = await focused("ART 1 kolom (12)");

      await cell(0, "k3").fill("2");
      await page.locator(`${role("s-finding")}[data-key="S4-KRT-BARIS-1#-"] ${role("s-finding-go")}`).click({ timeout: ACT });
      const rtLevel = await focused("ART 1 kolom (3)");
      await cell(0, "k3").fill("1");
      await page.waitForTimeout(800);

      await reloadApp();
      await openDrawer();
      await page.locator(`${role("nav-ruta")}[data-nomor="01"]`).click({ timeout: ACT });
      await at("nav-ringkasan").click({ timeout: ACT });
      await page.locator(`${role("ringkasan-finding")}${KEY} ${role("ringkasan-finding-go")}`).click({ timeout: ACT });
      const fromSummary = await focused("ART 1 kolom (12)");
      const summaryVisible = fromSummary && (await inView());

      await openDashboard();
      await openRtFromList("01");
      await page.waitForTimeout(500);
      const after = await active();

      await addRt("2");
      await openRtFromList("02");
      await at("s-finding").first().waitFor({ state: "visible", timeout: ACT });
      const emptyButtons = await at("s-finding-go").count();
      await page.setViewportSize({ width: 390, height: 844 });
      return [
        [tap && visible, `fokus=${tap} terlihat=${visible}`],
        [box.height >= 43.5 && /kolom \(13\)/.test(name) && nested === 0 && byKey && again, `tinggi=${box.height} bersarang=${nested} enter=${byKey} ulang=${again}`],
        [rtLevel && emptyButtons === 0, `rt=${rtLevel} tombolKosong=${emptyButtons}`],
        [fromSummary && summaryVisible, `fokus=${fromSummary} terlihat=${summaryVisible}`],
        [!/^ART \d+ kolom/.test(after), `aktif="${after}"`],
      ];
    },
  );

  // ---------- K5 (T-095): peringatan yang tadinya teks biasa memakai Alert warning berlabel ----------
  // Kontras teks terhadap tumpukan latar leluhurnya (latar badge boleh tembus pandang); nilai terendah dari dua tema.
  const warningBox = async (locator) => {
    await locator.waitFor({ state: "visible", timeout: ACT });
    await drainAnimations(locator);
    const info = await locator.evaluate((node) => ({
      alert: node.matches('[data-slot="alert"]') && node.classList.contains("text-warning"),
      role: node.getAttribute("role"),
      badge: node.querySelector('[data-slot="badge"]')?.textContent.trim() ?? null,
    }));
    const ratios = [];
    for (const dark of [false, true]) {
      await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
      await page.waitForTimeout(300);
      ratios.push(
        await locator.evaluate((node) => {
          const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
          const paint = (color) => {
            ctx.fillStyle = color;
            ctx.fillRect(0, 0, 1, 1);
          };
          const lum = () => {
            const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) =>
              (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
            );
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const targets = [node.querySelector('[data-slot="badge"]'), node.querySelector('[data-slot="badge"] + span')];
          if (targets.some((t) => !t)) return 0;
          return Math.min(
            ...targets.map((target) => {
              const chain = [];
              for (let n = target; n; n = n.parentElement) chain.unshift(n);
              ctx.clearRect(0, 0, 1, 1);
              paint("white");
              for (const n of chain) paint(getComputedStyle(n).backgroundColor);
              const bg = lum();
              paint(getComputedStyle(target).color);
              const fg = lum();
              return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
            }),
          );
        }),
      );
    }
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    const ok = info.alert && info.role === "status" && info.badge === "Peringatan" && ratios.every((r) => r >= 4.5);
    return [ok, JSON.stringify({ ...info, ratios })];
  };

  await group("K5", ["s-export-reminder: Alert warning role=status berlabel 'Peringatan', kontras >= 4,5:1"], async () => {
    await openApp("K5");
    await pick(1);
    await addRt("03");
    return [await warningBox(at("s-export-reminder"))];
  });

  await group("K6", ["s-import-reason: Alert warning berlabel 'Peringatan', kontras >= 4,5:1"], async () => {
    await openConflict("K6");
    await openCadangan();
    return [await warningBox(at("s-import-reason"))];
  });

  await group("K7", ["aturan gagal dimuat di Ringkasan: Alert warning berlabel 'Peringatan', kontras >= 4,5:1"], async () => {
    const rulesUrl = `${baseUrl}/rules/blok-iv1.json`;
    await page.route(rulesUrl, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{rusak" }));
    try {
      await openApp("K7");
      await addRt("1");
      await reloadApp();
      await openDrawer();
      await page.locator(`${role("nav-ruta")}[data-nomor="01"]`).click({ timeout: ACT });
      await at("nav-ringkasan").click({ timeout: ACT });
      return [await warningBox(at("ringkasan-rules-error"))];
    } finally {
      await page.unroute(rulesUrl);
    }
  });

  // ---------- G1: sinyal browser ----------
  const iconDecodes = await page
    .evaluate(async (urls) => {
      const results = [];
      for (const url of urls) {
        try {
          const res = await fetch(url);
          const bitmap = await createImageBitmap(await res.blob());
          results.push({ file: url.split("/").pop(), ok: res.ok && bitmap.width > 0, width: bitmap.width });
        } catch (error) {
          results.push({ file: url.split("/").pop(), ok: false, error: String(error?.message ?? error) });
        }
      }
      return results;
    }, [...manifestIconUrls])
    .catch((error) => [{ ok: false, error: String(error?.message ?? error).split("\n")[0] }]);
  // Galat console ikon tanpa ERR_ABORTED pada URL yang sama tetap dianggap tak terduga.
  for (const entry of iconConsoleErrors) {
    if (!iconAborts.includes(entry.url)) unexpected.push(`console.error: ${entry.text}`);
  }
  if (iconAborts.length > MAX_ICON_ABORTS) unexpected.push(`ikon ERR_ABORTED melebihi batas: ${iconAborts.join(", ")}`);
  if (iconConsoleErrors.length > MAX_ICON_ABORTS) unexpected.push(`galat console ikon melebihi batas: ${iconConsoleErrors.length}`);
  const iconsDecoded = iconDecodes.length === 3 && iconDecodes.every((icon) => icon.ok);
  const iconDetail = `ikon ERR_ABORTED=${iconAborts.length}/${MAX_ICON_ABORTS} consoleIkon=${iconConsoleErrors.length} decode=${JSON.stringify(iconDecodes)}`;
  log.push(`info ${iconDetail}`);
  record(
    "G1",
    "tidak ada sinyal browser tak terduga dan tiga ikon manifest bisa di-fetch serta di-decode",
    iconsDecoded && unexpected.length === 0,
    unexpected.length ? `${unexpected.join(" ; ")} | ${iconDetail}` : `${iconsDecoded ? "bersih" : "ikon gagal"} ${iconDetail}`,
  );
  log.push(`RESULT lembar_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
