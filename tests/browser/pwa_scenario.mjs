// Skenario browser T-010/T-015 (mode `webcheck run`): PWA shell, service worker, dan offline (23 cek).
// Menjalankan: node tools/webcheck.mjs run tests/browser/pwa_scenario.mjs
// Spec: D-026, D-027, D-028 dan docs/superpowers/plans/2026-12-13-pwa-shell-offline.md (Step 3),
// docs/superpowers/plans/2026-12-14-ikon-pwa-png.md (Step 3).
export const name = "pwa_scenario";

// Playwright baru meneruskan request milik service worker ke context.route() (Request.serviceWorker())
// bila env var ini terpasang SEBELUM browser diluncurkan. webcheck meng-import modul ini sebelum launch,
// jadi cukup diatur di level modul (tanpa mengubah tools/ dan tanpa `set` di shell). Dipakai di Fase C.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

const DB_PATH = "/data/master-komoditas.sqlite";
const HIERARCHY_PATH = "/data/hierarchy.json";
const ACT_MS = 5000;
const RELEASE_MS = 500;
const DATA_CACHE = "spkrt-data-v1";
const SHELL_PREFIX = "spkrt-shell-";
const SQLITE_DIR = "https://cdn.jsdelivr.net/npm/@sqlite.org/sqlite-wasm@3.46.1-build4/sqlite-wasm/jswasm/";

const LOCAL_ASSETS = [
  "index.html",
  "manifest.json",
  "css/app.css",
  "js/app.js",
  "js/theme.js",
  "js/toast.js",
  "js/db.js",
  "js/db-worker.js",
  "js/db-queries.js",
  "js/sync.js",
  "pages/search/search.js",
  "pages/search/controller.js",
  "pages/search/format.js",
  "pages/search/drilldown.js",
  "pages/search/highlight.js",
  "pages/scan/match.js",
  "pages/scan/gemini.js",
  "pages/scan/rows.js",
  "pages/scan/store.js",
  "pages/scan/crop-math.js",
  "pages/scan/crop.js",
  "pages/scan/scan.js",
  "assets/icons/camera.png",
  "assets/icons/search.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/favicon.ico",
];
const CDN_ASSETS = [
  "https://cdn.jsdelivr.net/npm/daisyui@5",
  "https://cdn.jsdelivr.net/npm/daisyui@5/themes.css",
  "https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4",
  `${SQLITE_DIR}sqlite3.mjs`,
  `${SQLITE_DIR}sqlite3.wasm`,
];

const role = (value) => `[data-role="${value}"]`;

export async function run({ page, context, baseUrl, timeout }) {
  const log = [];
  let pass = 0;
  let fail = 0;
  let shellSeen = false;

  function record(id, label, ok, detail) {
    if (ok) pass++;
    else fail++;
    log.push(`${ok ? "PASS" : "FAIL"} ${id} ${label}${detail !== undefined ? ` | ${detail}` : ""}`);
  }

  // Setiap cek mensyaratkan elemen shell agar tidak lulus hampa.
  async function check(id, label, fn) {
    try {
      await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
      shellSeen = true;
      const [ok, detail] = await fn();
      record(id, label, ok, detail);
    } catch (error) {
      record(id, label, false, `aksi gagal: ${String(error?.message ?? error).split("\n")[0]}`);
    }
  }

  // --- Sinyal browser. ---
  let offline = false;
  // Hanya tiga sinyal yang diizinkan (D-028 butir 4): ERR_ABORTED pada .sqlite, dan dua sinyal
  // hierarchy.json saat offline. Tidak ada izin ikon: seluruh ikon PNG/ICO harus termuat tanpa galat.
  const ignored = { aborted: 0, offline: 0 };
  const unexpected = [];
  const dbUrl = `${baseUrl}${DB_PATH}`;
  const hierarchyUrl = `${baseUrl}${HIERARCHY_PATH}`;
  // Pengecualian /favicon.ico hanya untuk jalur akar persis; assets/icons/favicon.ico yang gagal TIDAK tertutup.
  const isRootFavicon = (value) => {
    try {
      return new URL(value).pathname === "/favicon.ico";
    } catch {
      return false;
    }
  };

  page.on("requestfailed", (r) => {
    const err = r.failure()?.errorText ?? "";
    if (err === "net::ERR_ABORTED" && r.url() === dbUrl) ignored.aborted++;
    else if (offline && err === "net::ERR_INTERNET_DISCONNECTED" && r.url() === hierarchyUrl) ignored.offline++;
    else unexpected.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location()?.url ?? "";
    if (isRootFavicon(url)) return;
    if (offline && url === hierarchyUrl && /Failed to load resource.*ERR_INTERNET_DISCONNECTED/.test(msg.text())) {
      ignored.offline++;
      return;
    }
    unexpected.push(`console.error: ${msg.text()} ${url}`);
  });
  page.on("pageerror", (e) => unexpected.push(`pageerror: ${e.message}`));
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (isRootFavicon(res.url())) return;
    unexpected.push(`http: ${res.status()} ${res.url()}`);
  });

  // --- Unduhan ikon manifest (D-029 opsi B). ---
  // Chromium mengunduh ikon manifest di latar belakang; navigasi di tengah unduhan membatalkannya
  // (net::ERR_ABORTED). Karena itu setiap goto/reload didahului tunggu sampai unduhan reda. G1 tetap ketat.
  const manifestIconUrls = new Set(
    ["icon-192.png", "icon-512.png", "icon-maskable-512.png"].map((file) => `${baseUrl}/assets/icons/${file}`),
  );
  const pendingIcons = new Set();
  let iconRequests = 0;
  let lastIconActivity = 0;
  page.on("request", (r) => {
    if (!manifestIconUrls.has(r.url())) return;
    pendingIcons.add(r);
    iconRequests++;
    lastIconActivity = Date.now();
  });
  const iconSettled = (r) => {
    if (pendingIcons.delete(r)) lastIconActivity = Date.now();
  };
  page.on("requestfinished", iconSettled);
  page.on("requestfailed", iconSettled);
  // Reda = tidak ada unduhan berjalan dan tidak ada aktivitas ikon selama quietMs; dibatasi maxMs.
  const settleIcons = async (quietMs = 1500, maxMs = 10000) => {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (pendingIcons.size === 0 && Date.now() - Math.max(start, lastIconActivity) >= quietMs) return;
      await page.waitForTimeout(100);
    }
  };

  // --- Bantuan halaman. ---
  const count = (value) => page.locator(role(value)).count();
  const text = async (value) => ((await page.locator(role(value)).textContent({ timeout: ACT_MS })) ?? "").trim();
  const waitText = (value, expected, ms) =>
    page.waitForFunction(
      ([selector, wanted]) => document.querySelector(selector)?.textContent?.trim() === wanted,
      [role(value), expected],
      { timeout: ms },
    );
  const waitRows = (value, min, ms) =>
    page.waitForFunction(
      ([selector, n]) => document.querySelectorAll(selector).length >= n,
      [role(value), min],
      { timeout: ms },
    );
  const searchBeras = async () => {
    await page.locator(role("search-input")).fill("beras", { timeout: ACT_MS });
    await waitRows("komoditas-row", 1, timeout);
    return count("komoditas-row");
  };
  const setMarker = () =>
    page.locator(role("search-input")).evaluate((el) => {
      el.dataset.marker = "lama";
    });
  const readMarker = () => page.locator(role("search-input")).evaluate((el) => el.dataset.marker ?? null);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });

  // ---------- Fase A: online, tanpa ?sw=1 ----------
  await page.goto(`${baseUrl}/index.html`, { waitUntil: "load", timeout }).catch(() => {});

  await check("A1", "judul dan tema default sunset (mengikuti dark), toggle ke corporate bertahan sesudah reload, toggle kembali ke sunset", async () => {
    const snap = () =>
      page.evaluate(() => ({
        title: document.title,
        theme: document.documentElement.dataset.theme,
        scheme: getComputedStyle(document.documentElement).colorScheme,
        stored: localStorage.getItem("spkrt-theme"),
      }));
    const initial = await snap();
    const heading = await text("app-title");
    await page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    const afterFirstClick = await snap();
    await settleIcons();
    await page.reload({ waitUntil: "load", timeout }).catch(() => {});
    await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
    const afterReload = await snap();
    await page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    const afterSecondClick = await snap();
    const ok =
      initial.title === "SPKRT Toolkit" &&
      heading === "SPKRT Toolkit" &&
      initial.theme === "sunset" &&
      initial.scheme.includes("dark") &&
      afterFirstClick.theme === "corporate" &&
      afterFirstClick.scheme.includes("light") &&
      afterFirstClick.stored === "corporate" &&
      afterReload.theme === "corporate" &&
      afterReload.scheme.includes("light") &&
      afterSecondClick.theme === "sunset" &&
      afterSecondClick.scheme.includes("dark") &&
      afterSecondClick.stored === "sunset";
    return [
      ok,
      JSON.stringify({ initial, afterFirstClick, afterReload, afterSecondClick, heading }),
    ];
  });

  await check("A2", "header >= 44 px, drawer brand + menu tanpa padding/radius + collapse Lembar Bantu, panel cari aktif, footer SPKRT Toolkit", async () => {
    const headerBoxes = {};
    for (const value of ["menu-button", "update-button", "theme-toggle"]) {
      const box = await page.locator(role(value)).boundingBox();
      headerBoxes[value] = { w: box?.width ?? 0, h: box?.height ?? 0 };
    }
    const headerOk = Object.values(headerBoxes).every((b) => Math.round(b.w) >= 44 && Math.round(b.h) >= 44);
    const drawerClosed = !(await page.locator(role("app-drawer")).isChecked());
    const navCariActive = await page.locator(role("nav-cari")).evaluate(
      (el) => el.classList.contains("menu-active") && el.getAttribute("aria-current") === "page",
    );
    const navLkInactive = await page.locator(role("nav-lk")).evaluate(
      (el) => !el.classList.contains("menu-active") && el.getAttribute("aria-current") === null,
    );
    const navSInactive = await page.locator(role("nav-s")).evaluate(
      (el) => !el.classList.contains("menu-active") && el.getAttribute("aria-current") === null,
    );
    const panelCari = await page.locator(role("panel-cari")).isVisible();
    const panelLk = await page.locator(role("panel-lk")).isVisible();
    const panelS = await page.locator(role("panel-s")).isVisible();
    const footerText = await text("drawer-footer");
    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).waitFor({ state: "visible", timeout: ACT_MS });
    const menuHeights = {};
    for (const value of ["nav-cari", "nav-lembar", "nav-lk", "nav-s"]) {
      menuHeights[value] = (await page.locator(role(value)).boundingBox())?.height ?? 0;
    }
    const drawerStructure = await page.evaluate(() => {
      const brand = document.querySelector('[data-role="drawer-brand"]');
      const brandImg = brand?.querySelector("img");
      const menu = document.querySelector("aside ul.menu");
      const navCari = document.querySelector('[data-role="nav-cari"]');
      const lembar = document.querySelector('[data-role="nav-lembar"]');
      const navLk = document.querySelector('[data-role="nav-lk"]');
      const navS = document.querySelector('[data-role="nav-s"]');
      const details = lembar?.parentElement;
      const brandStyle = brand ? getComputedStyle(brand) : null;
      const menuStyle = menu ? getComputedStyle(menu) : null;
      const navCariRect = navCari?.querySelector("span")?.getBoundingClientRect();
      const navLkRect = navLk?.querySelector("span")?.getBoundingClientRect();
      const navSRect = navS?.querySelector("span")?.getBoundingClientRect();
      const brandRect = brand?.getBoundingClientRect();
      const menuRect = menu?.getBoundingClientRect();
      return {
        brandText: brand?.textContent?.trim() ?? null,
        brandImgComplete: brandImg?.complete ?? false,
        brandImgWidth: brandImg?.naturalWidth ?? 0,
        brandImgSize: brandImg ? Math.round(brandImg.getBoundingClientRect().width) : 0,
        brandDivider: brandStyle ? parseFloat(brandStyle.borderBottomWidth) > 0 : false,
        brandAboveMenu: Boolean(brandRect && menuRect && brandRect.bottom <= menuRect.top),
        menuPadding: menuStyle?.padding ?? null,
        navCariRadius: navCari ? getComputedStyle(navCari).borderRadius : null,
        lembarRadius: lembar ? getComputedStyle(lembar).borderRadius : null,
        navLkRadius: navLk ? getComputedStyle(navLk).borderRadius : null,
        navSRadius: navS ? getComputedStyle(navS).borderRadius : null,
        lembarTag: lembar?.tagName ?? null,
        detailsTag: details?.tagName ?? null,
        detailsOpen: details?.open ?? false,
        lembarHasSvg: Boolean(lembar?.querySelector("svg")),
        subButtonCount: details?.querySelectorAll(":scope > ul button").length ?? 0,
        navLkHasSvg: Boolean(navLk?.querySelector("svg")),
        navSHasSvg: Boolean(navS?.querySelector("svg")),
        navLkIndented: Boolean(navLkRect && navCariRect && navLkRect.x > navCariRect.x),
        navSIndented: Boolean(navSRect && navCariRect && navSRect.x > navCariRect.x),
      };
    });
    await page.locator(role("nav-lembar")).click({ timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        document.querySelector('[data-role="nav-lk"]')?.checkVisibility?.() === false &&
        document.querySelector('[data-role="nav-s"]')?.checkVisibility?.() === false,
      null,
      { timeout: ACT_MS },
    );
    const afterCollapse = await page.evaluate(() => {
      const lembar = document.querySelector('[data-role="nav-lembar"]');
      const lk = document.querySelector('[data-role="nav-lk"]');
      const s = document.querySelector('[data-role="nav-s"]');
      const drawer = document.querySelector('[data-role="app-drawer"]');
      const panelCariEl = document.querySelector('[data-role="panel-cari"]');
      return {
        detailsClosed: lembar?.parentElement?.open === false,
        lkHidden: lk?.checkVisibility?.() === false,
        sHidden: s?.checkVisibility?.() === false,
        drawerOpen: drawer?.checked === true,
        panelCariVisible: panelCariEl?.checkVisibility?.() === true,
      };
    });
    await page.locator(role("nav-lembar")).click({ timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        document.querySelector('[data-role="nav-lk"]')?.checkVisibility?.() === true &&
        document.querySelector('[data-role="nav-s"]')?.checkVisibility?.() === true,
      null,
      { timeout: ACT_MS },
    );
    const afterExpand = await page.evaluate(() => {
      const lembar = document.querySelector('[data-role="nav-lembar"]');
      const lk = document.querySelector('[data-role="nav-lk"]');
      const s = document.querySelector('[data-role="nav-s"]');
      const drawer = document.querySelector('[data-role="app-drawer"]');
      return {
        detailsOpen: lembar?.parentElement?.open === true,
        lkVisible: lk?.checkVisibility?.() === true,
        sVisible: s?.checkVisibility?.() === true,
        drawerOpen: drawer?.checked === true,
      };
    });
    await page.keyboard.press("Escape");
    const closedAfterEsc = !(await page.locator(role("app-drawer")).isChecked());
    const structureOk =
      drawerStructure.brandText === "SPKRT Toolkit" &&
      drawerStructure.brandImgComplete &&
      drawerStructure.brandImgWidth === 192 &&
      drawerStructure.brandImgSize === 32 &&
      drawerStructure.brandDivider &&
      drawerStructure.brandAboveMenu &&
      drawerStructure.menuPadding === "0px" &&
      drawerStructure.navCariRadius === "0px" &&
      drawerStructure.lembarRadius === "0px" &&
      drawerStructure.navLkRadius === "0px" &&
      drawerStructure.navSRadius === "0px" &&
      drawerStructure.lembarTag === "SUMMARY" &&
      drawerStructure.detailsTag === "DETAILS" &&
      drawerStructure.detailsOpen === true &&
      drawerStructure.lembarHasSvg &&
      drawerStructure.subButtonCount === 2 &&
      !drawerStructure.navLkHasSvg &&
      !drawerStructure.navSHasSvg &&
      drawerStructure.navLkIndented &&
      drawerStructure.navSIndented;
    return [
      headerOk &&
        drawerClosed &&
        navCariActive &&
        navLkInactive &&
        navSInactive &&
        panelCari &&
        !panelLk &&
        !panelS &&
        footerText === "SPKRT Toolkit" &&
        Object.values(menuHeights).every((h) => Math.round(h) >= 44) &&
        structureOk &&
        afterCollapse.detailsClosed &&
        afterCollapse.lkHidden &&
        afterCollapse.sHidden &&
        afterCollapse.drawerOpen &&
        afterCollapse.panelCariVisible &&
        afterExpand.detailsOpen &&
        afterExpand.lkVisible &&
        afterExpand.sVisible &&
        afterExpand.drawerOpen &&
        closedAfterEsc,
      `header=${JSON.stringify(headerBoxes)} menuH=${JSON.stringify(menuHeights)} structure=${JSON.stringify(drawerStructure)} collapse=${JSON.stringify(afterCollapse)} expand=${JSON.stringify(afterExpand)} drawer=${drawerClosed}/${closedAfterEsc}`,
    ];
  });

  await check("A3", "12 hierarchy-row dan cari beras menemukan hasil", async () => {
    await waitRows("hierarchy-row", 12, timeout);
    const rows = await count("hierarchy-row");
    const found = await searchBeras();
    return [rows === 12 && found >= 1, `rows=${rows} komoditas=${found}`];
  });

  await check("A4", "drawer beralih panel tanpa membongkar state dan Escape menutup drawer", async () => {
    const before = await count("komoditas-row");
    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-lk")).click({ timeout: ACT_MS });
    const drawerClosedLk = !(await page.locator(role("app-drawer")).isChecked());
    const lkVisible = await page.locator(role("panel-lk")).isVisible();
    const lkText = await text("panel-lk");
    const cariHidden = !(await page.locator(role("panel-cari")).isVisible());
    const cariAttached = (await count("panel-cari")) === 1;
    const navLkActive = await page.locator(role("nav-lk")).evaluate(
      (el) => el.classList.contains("menu-active") && el.getAttribute("aria-current") === "page",
    );

    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-s")).click({ timeout: ACT_MS });
    const sVisible = await page.locator(role("panel-s")).isVisible();
    const sText = await text("panel-s");

    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    const opened = await page.locator(role("app-drawer")).isChecked();
    await page.keyboard.press("Escape");
    const closedEsc = !(await page.locator(role("app-drawer")).isChecked());
    const sStillVisible = await page.locator(role("panel-s")).isVisible();

    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).click({ timeout: ACT_MS });
    const drawerClosedCari = !(await page.locator(role("app-drawer")).isChecked());
    const cariVisible = await page.locator(role("panel-cari")).isVisible();
    const value = await page.locator(role("search-input")).inputValue({ timeout: ACT_MS });
    const after = await count("komoditas-row");
    return [
      drawerClosedLk &&
        lkVisible &&
        lkText === "Masih dalam pengembangan." &&
        cariHidden &&
        cariAttached &&
        navLkActive &&
        sVisible &&
        sText === "Masih dalam pengembangan." &&
        opened &&
        closedEsc &&
        sStillVisible &&
        drawerClosedCari &&
        cariVisible &&
        value === "beras" &&
        before >= 1 &&
        after === before,
      `value=${value} rows=${before}/${after} lk=${lkText} s=${sText} esc=${opened}/${closedEsc}`,
    ];
  });

  await check("A5", "host lokal tanpa ?sw=1: tidak ada registrasi service worker", async () => {
    await page.waitForTimeout(RELEASE_MS);
    const n = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
    return [n === 0, `registrations=${n}`];
  });

  await check("A6", "tanpa scroll horizontal di 390 px", async () => {
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    return [r[0] <= r[1], `scroll=${r[0]} client=${r[1]}`];
  });

  await check("A7", "bilah cari tetap menempel sesudah digulir", async () => {
    await page.locator(role("search-input")).fill("", { timeout: ACT_MS });
    await waitRows("hierarchy-row", 12, ACT_MS);
    // Viewport dipendekkan agar 12 baris pasti bisa digulir melewati header (bukan lulus hampa).
    await page.setViewportSize({ width: 390, height: 480 });
    try {
      const r = await page.evaluate(async () => {
        window.scrollTo(0, 400);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const input = document.querySelector('[data-role="search-input"]');
        return { top: input.getBoundingClientRect().top, scrollY: window.scrollY };
      });
      return [r.scrollY >= 200 && r.top >= 0 && r.top <= 100, `top=${r.top} scrollY=${r.scrollY}`];
    } finally {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.setViewportSize({ width: 390, height: 844 });
    }
  });

  await check("A8", "link ikon kepala menunjuk favicon.ico dan apple-touch-icon yang bisa diambil", async () => {
    const r = await page.evaluate(async () => {
      const hrefOf = (rel) => document.querySelector(`link[rel="${rel}"]`)?.href ?? null;
      const icon = hrefOf("icon");
      const apple = hrefOf("apple-touch-icon");
      const sizeOf = async (url) => {
        if (!url) return { ok: false, bytes: 0 };
        const res = await fetch(url);
        return { ok: res.ok, bytes: (await res.arrayBuffer()).byteLength };
      };
      return { icon, apple, iconFetch: await sizeOf(icon), appleFetch: await sizeOf(apple) };
    });
    return [
      !!r.icon &&
        !!r.apple &&
        r.icon.endsWith("/assets/icons/favicon.ico") &&
        r.apple.endsWith("/assets/icons/apple-touch-icon.png") &&
        r.iconFetch.ok &&
        r.iconFetch.bytes > 0 &&
        r.appleFetch.ok &&
        r.appleFetch.bytes > 0,
      JSON.stringify(r),
    ];
  });

  // ---------- Fase B: ?sw=1 ----------
  await settleIcons();
  await page.goto(`${baseUrl}/index.html?sw=1`, { waitUntil: "load", timeout }).catch(() => {});

  await check("B1", "service worker terdaftar, aktif, dan mengendalikan halaman", async () => {
    const r = await page.evaluate(async (ms) => {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(() => reject(new Error("serviceWorker.ready timeout")), ms)),
      ]);
      return { scope: reg.scope, script: reg.active.scriptURL, state: reg.active.state };
    }, timeout);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout });
    return [
      r.scope === `${baseUrl}/` && r.script === `${baseUrl}/sw.js` && ["activating", "activated"].includes(r.state),
      JSON.stringify(r),
    ];
  });

  const inspectShell = () =>
    page.evaluate(
      async ([prefix, urls]) => {
        const keys = await caches.keys();
        const shells = keys.filter((k) => k.startsWith(prefix));
        const missing = [];
        const paths = [];
        for (const shell of shells) {
          const cache = await caches.open(shell);
          for (const url of urls) {
            if (!(await cache.match(url, { ignoreVary: true }))) missing.push(url);
          }
          for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
        }
        return { keys, shells, missing, paths };
      },
      [SHELL_PREFIX, [...LOCAL_ASSETS.map((p) => `${baseUrl}/${p}`), ...CDN_ASSETS]],
    );

  await check("B2", "satu cache shell berisi 29 berkas lokal dan 5 URL CDN", async () => {
    const r = await inspectShell();
    return [r.shells.length === 1 && r.missing.length === 0, `shells=${r.shells} missing=${r.missing}`];
  });

  await check("B3", "cache data selamat dan cache shell tanpa /data/", async () => {
    const r = await inspectShell();
    const data = r.paths.filter((p) => p.startsWith("/data/"));
    return [
      r.shells.length === 1 && r.keys.includes(DATA_CACHE) && data.length === 0,
      `keys=${r.keys} data=${data}`,
    ];
  });

  await check("B4", "tidak ada .sqlite di cache shell", async () => {
    const r = await inspectShell();
    const sqlite = r.paths.filter((p) => p.endsWith(".sqlite"));
    return [r.paths.length > 0 && sqlite.length === 0, `entri=${r.paths.length} sqlite=${sqlite}`];
  });

  await check("B5", "Chromium mem-parse manifest tanpa galat dan memuat tiga ikon (any, any, maskable)", async () => {
    const session = await context.newCDPSession(page);
    try {
      const m = await session.send("Page.getAppManifest");
      const icons = JSON.parse(m.data || "{}").icons ?? [];
      const purposes = icons.map((icon) => icon.purpose);
      // Informasi saja, tanpa ditegaskan: galat lingkungan (mis. in-incognito) mungkin muncul di Playwright.
      const install = await session.send("Page.getInstallabilityErrors").catch(() => ({ installabilityErrors: [] }));
      log.push(`info installability errorId=${JSON.stringify((install.installabilityErrors ?? []).map((e) => e.errorId))}`);
      return [
        (m.errors ?? []).length === 0 &&
          m.url.endsWith("/manifest.json") &&
          icons.length === 3 &&
          purposes.join(",") === "any,any,maskable",
        `errors=${JSON.stringify(m.errors)} url=${m.url} purposes=${purposes}`,
      ];
    } finally {
      await session.detach().catch(() => {});
    }
  });

  // ---------- Fase C: reload offline ----------
  // context.setOffline(true) hanya memutus request halaman; request yang dikirim service worker tetap
  // lolos ke jaringan, sehingga SW yang meneruskan ke jaringan juga akan lulus reload offline. Karena itu
  // request milik SW digagalkan lewat route dan dihitung (C1): reload hanya bisa lulus bila SW melayani
  // dari cache. Request lain diteruskan (fallback) ke setOffline.
  let swBlocked = 0;
  const blockServiceWorkerNetwork = (route) => {
    if (route.request().serviceWorker()) {
      swBlocked++;
      return route.abort("internetdisconnected");
    }
    return route.fallback();
  };
  await settleIcons();
  await page.reload({ waitUntil: "load", timeout }).catch(() => {});
  await waitRows("hierarchy-row", 12, timeout).catch(() => {});
  await settleIcons();
  await context.route("**/*", blockServiceWorkerNetwork);
  offline = true;
  await context.setOffline(true);
  await page.reload({ waitUntil: "load", timeout }).catch(() => {});

  await check("C1", "reload offline dilayani service worker (request SW ke jaringan digagalkan)", async () => {
    const controlled = await page.evaluate(() => navigator.serviceWorker.controller !== null);
    const online = await page.evaluate(() => navigator.onLine);
    return [
      controlled && !online && swBlocked > 0,
      `controlled=${controlled} onLine=${online} request SW yang digagalkan=${swBlocked}`,
    ];
  });

  await check("C2", "gaya DaisyUI dan Tailwind dari cache", async () => {
    await page.waitForFunction(
      () => {
        const input = document.querySelector('[data-role="search-input"]');
        if (!input) return false;
        const style = getComputedStyle(input);
        return style.borderTopWidth === "1px" && style.height === "44px";
      },
      null,
      { timeout: ACT_MS },
    );
    return [true, "border=1px height=44px"];
  });

  await check("C3", "12 hierarchy-row dan badge Offline", async () => {
    await waitRows("hierarchy-row", 12, timeout);
    const rows = await count("hierarchy-row");
    const visible = await page.locator(role("net-badge")).isVisible();
    const badge = await text("net-badge");
    return [rows === 12 && visible && badge === "Offline", `rows=${rows} badge=${badge} visible=${visible}`];
  });

  await check("C4", "pencarian offline menemukan beras", async () => {
    const found = await searchBeras();
    return [found >= 1, `komoditas=${found}`];
  });

  await check("C5", "banner sync menyatakan memakai database di perangkat", async () => {
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-role="sync-banner"]')
          ?.textContent?.includes("Offline: memakai database di perangkat."),
      null,
      { timeout },
    );
    return [true, await text("sync-banner")];
  });

  await check("C6", "Cek Pembaruan offline memunculkan toast peringatan", async () => {
    await page.locator(role("update-button")).click({ timeout: ACT_MS });
    await waitText("app-toast", "Offline: tidak bisa memeriksa pembaruan.", timeout);
    const toastMeta = await page.locator(role("app-toast")).evaluate((el) => ({
      role: el.getAttribute("role"),
      warning: el.classList.contains("alert-warning"),
    }));
    const enabled = await page.locator(role("update-button")).isEnabled();
    return [
      enabled && toastMeta.role === "status" && toastMeta.warning,
      `enabled=${enabled} toast=${JSON.stringify(toastMeta)}`,
    ];
  });

  // C7 harus berada sebelum context.unroute: request SW ke jaringan masih digagalkan, jadi fetch berikut
  // hanya lulus bila SW melayani keempat ikon dari cache (D-028 butir 3).
  await check("C7", "ikon aplikasi tersaji offline dari cache service worker", async () => {
    const urls = [
      "./assets/icons/icon-192.png",
      "./assets/icons/icon-maskable-512.png",
      "./assets/icons/apple-touch-icon.png",
      "./assets/icons/favicon.ico",
    ];
    const r = await page.evaluate(async (list) => {
      const out = [];
      for (const url of list) {
        try {
          const res = await fetch(url);
          out.push({ url, ok: res.ok, bytes: (await res.arrayBuffer()).byteLength });
        } catch (error) {
          out.push({ url, ok: false, bytes: 0, error: String(error) });
        }
      }
      return out;
    }, urls);
    return [r.length === 4 && r.every((x) => x.ok && x.bytes > 0), JSON.stringify(r)];
  });

  // ---------- Fase D: online lagi ----------
  await context.unroute("**/*", blockServiceWorkerNetwork).catch(() => {});
  await context.setOffline(false);
  offline = false;

  await check("D1", "database sudah terbaru memunculkan toast sukses dan halaman cari tidak dipasang ulang", async () => {
    await page.locator(role("net-badge")).waitFor({ state: "hidden", timeout: ACT_MS });
    await setMarker();
    await page.locator(role("update-button")).click({ timeout: ACT_MS });
    await waitText("app-toast", "Database sudah terbaru.", timeout);
    const success = await page.locator(role("app-toast")).evaluate((el) => el.classList.contains("alert-success"));
    const marker = await readMarker();
    return [success && marker === "lama", `success=${success} marker=${marker}`];
  });

  await check("D2", "database diperbarui: spinner saat cek, toast peringatan, halaman cari dipasang ulang", async () => {
    await page.route("**/data/hierarchy.json", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await new Promise((r) => setTimeout(r, 150));
      await route.fulfill({ response, json: { ...json, excel_sha256: "0".repeat(64) } });
    });
    await setMarker();
    await page.locator(role("update-button")).click({ timeout: ACT_MS });
    const duringCheck = await page.evaluate(() => {
      const btn = document.querySelector('[data-role="update-button"]');
      return {
        disabled: btn?.disabled === true,
        spinner: Boolean(btn?.querySelector(".loading.loading-spinner")),
      };
    });
    await waitText("app-toast", "Versi database belum cocok; muat ulang nanti.", timeout);
    const warning = await page.locator(role("app-toast")).evaluate((el) => el.classList.contains("alert-warning"));
    const marker = await readMarker();
    await waitRows("hierarchy-row", 12, timeout);
    const rows = await count("hierarchy-row");
    const found = await searchBeras();
    return [
      duringCheck.disabled && duringCheck.spinner && warning && marker === null && rows === 12 && found >= 1,
      `during=${JSON.stringify(duringCheck)} warning=${warning} marker=${marker} rows=${rows} komoditas=${found}`,
    ];
  });

  await check("D3", "toast hilang sendiri dalam 3000 ms", async () => {
    await page.waitForFunction(() => document.querySelectorAll('[data-role="app-toast"]').length === 0, null, {
      timeout: 3000,
    });
    return [(await count("app-toast")) === 0, "toast=0"];
  });

  await page.unroute("**/data/hierarchy.json").catch(() => {});
  await settleIcons();
  await page.goto("about:blank").catch(() => {});
  await page.waitForTimeout(RELEASE_MS);

  log.push(`info unduhan ikon manifest teramati=${iconRequests} belum selesai=${pendingIcons.size}`);
  log.push(`sinyal diizinkan: ERR_ABORTED .sqlite=${ignored.aborted} offline hierarchy=${ignored.offline}`);
  record(
    "G1",
    "tidak ada sinyal browser tak terduga",
    shellSeen && unexpected.length === 0,
    unexpected.length ? unexpected.join(" ; ") : `shellSeen=${shellSeen}`,
  );
  log.push(`RESULT pwa_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
