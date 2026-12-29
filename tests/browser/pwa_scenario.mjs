// Skenario browser T-057 (mode `webcheck run` terhadap dist/ lewat WEBCHECK_ROOT=dist):
// PWA shell, service worker VitePWA (injectManifest), penghapusan cache spkrt-shell-v14,
// sajian offline halaman + ikon + rules/blok-iv1.json (teknik D-028), dan alur update versi (D-045).
export const name = "pwa_scenario";

// Playwright baru meneruskan request milik service worker ke context.route() (Request.serviceWorker())
// bila env var ini terpasang SEBELUM browser diluncurkan. webcheck meng-import modul ini sebelum launch,
// jadi cukup diatur di level modul (tanpa mengubah tools/ dan tanpa `set` di shell). Dipakai di Fase C.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

const DB_PATH = "/data/master-komoditas.sqlite";
const HIERARCHY_PATH = "/data/hierarchy.json";
const PROBE_PATH = "/__sw_probe_nonexistent__";
const ACT_MS = 5000;
const RELEASE_MS = 500;
const DATA_CACHE = "spkrt-data-v1";
const OLD_SHELL_CACHE = "spkrt-shell-v14";
const SHELL_PREFIX = "spkrt-shell-";
const GITHUB_API = "https://api.github.com/";
// D-084 / D-029 opsi A: batas izin ERR_ABORTED ikon manifest (dan galat console-nya) per run.
const MAX_ICON_ABORTS = 3;
const ICON_CONSOLE_PREFIX = "Error while trying to use the following icon from the Manifest: ";

const REQUIRED_LOCAL_ASSETS = [
  "index.html",
  "manifest.json",
  "rules/blok-iv1.json",
  "assets/icons/camera.png",
  "assets/icons/search.png",
  "assets/icons/mic.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/favicon.ico",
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
  let probeActive = false;
  const ignored = { aborted: 0, offline: 0, probe: 0, releaseConsole: 0, releaseHttp: 0 };
  const releaseState = { status: 404, tag: null, calls: 0 };

  await context.route(`${GITHUB_API}**`, (route) => {
    releaseState.calls++;
    const headers = { "access-control-allow-origin": "*" };
    if (releaseState.status === 200) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers,
        body: JSON.stringify({ tag_name: releaseState.tag }),
      });
    }
    return route.fulfill({
      status: releaseState.status,
      contentType: "application/json",
      headers,
      body: JSON.stringify({ message: "Not Found" }),
    });
  });

  const unexpected = [];
  const manifestIconUrls = new Set(
    ["icon-192.png", "icon-512.png", "icon-maskable-512.png"].map((file) => `${baseUrl}/assets/icons/${file}`),
  );
  const iconAborts = [];
  const iconConsoleErrors = [];
  const inflightRequests = new Set();
  const dbUrl = `${baseUrl}${DB_PATH}`;
  const hierarchyUrl = `${baseUrl}${HIERARCHY_PATH}`;
  const probeUrl = `${baseUrl}${PROBE_PATH}`;
  const isRootFavicon = (value) => {
    try {
      return new URL(value).pathname === "/favicon.ico";
    } catch {
      return false;
    }
  };

  page.on("request", (r) => {
    inflightRequests.add(r);
  });
  // context, bukan page: permintaan milik service worker (precache) ikut tertangkap.
  context.on("request", (r) => {
    if (new URL(r.url()).hostname === "cdn.jsdelivr.net") unexpected.push(`jsdelivr: ${r.url()}`);
  });
  page.on("requestfinished", (r) => {
    inflightRequests.delete(r);
  });
  page.on("requestfailed", (r) => {
    inflightRequests.delete(r);
    const err = r.failure()?.errorText ?? "";
    if (err === "net::ERR_ABORTED" && r.url() === dbUrl) ignored.aborted++;
    else if (offline && err === "net::ERR_INTERNET_DISCONNECTED" && r.url() === hierarchyUrl) ignored.offline++;
    else if (probeActive && r.url() === probeUrl) ignored.probe++;
    else if (err === "net::ERR_ABORTED" && manifestIconUrls.has(r.url())) iconAborts.push(r.url());
    else unexpected.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location()?.url ?? "";
    if (isRootFavicon(url)) return;
    if (url.startsWith(GITHUB_API) && releaseState.status === 404 && /404/.test(msg.text())) {
      ignored.releaseConsole++;
      return;
    }
    if (offline && url === hierarchyUrl && /Failed to load resource.*ERR_INTERNET_DISCONNECTED/.test(msg.text())) {
      ignored.offline++;
      return;
    }
    if (probeActive && (url === probeUrl || /ERR_FAILED|ERR_INTERNET_DISCONNECTED/i.test(msg.text()))) {
      ignored.probe++;
      return;
    }
    if (msg.text().startsWith(ICON_CONSOLE_PREFIX)) {
      // Dinilai di G1: hanya sah bila URL yang sama memang tercatat ERR_ABORTED.
      const iconUrl = msg.text().slice(ICON_CONSOLE_PREFIX.length).split(" ")[0];
      if (manifestIconUrls.has(iconUrl)) {
        iconConsoleErrors.push({ url: iconUrl, text: msg.text() });
        return;
      }
    }
    unexpected.push(`console.error: ${msg.text()} ${url}`);
  });
  page.on("pageerror", (e) => unexpected.push(`pageerror: ${e.message}`));
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (isRootFavicon(res.url())) return;
    if (res.url().startsWith(GITHUB_API) && res.status() === 404 && releaseState.status === 404) {
      ignored.releaseHttp++;
      return;
    }
    unexpected.push(`http: ${res.status()} ${res.url()}`);
  });

  // --- Unduhan ikon manifest (D-029 opsi B: tunggu reda; sisa pembatalan ditangani opsi A di atas). ---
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
  const settleIcons = async (quietMs = 1500, maxMs = 10000) => {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (pendingIcons.size === 0 && Date.now() - Math.max(start, lastIconActivity) >= quietMs) return;
      await page.waitForTimeout(100);
    }
  };

  async function waitForSearchSettled() {
    await page.waitForFunction(
      () =>
        Boolean(window.__search?.dbClient?.isReady()) &&
        !document.querySelector('[data-role="sync-banner"]'),
      null,
      { timeout },
    );
    const deadline = Date.now() + timeout;
    let quietRounds = 0;
    while (Date.now() < deadline) {
      const state = await page.evaluate(() => ({
        ready: Boolean(window.__search?.dbClient?.isReady()),
        banner: Boolean(document.querySelector('[data-role="sync-banner"]')),
      }));
      if (state.ready && !state.banner && inflightRequests.size === 0) {
        quietRounds += 1;
        if (quietRounds >= 3) return;
      } else {
        quietRounds = 0;
      }
      await page.waitForTimeout(50);
    }
  }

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
  const openDrawer = async () => {
    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).waitFor({ state: "visible", timeout: ACT_MS });
  };
  const closeDrawer = async () => {
    await page.keyboard.press("Escape");
    await page.locator(role("nav-cari")).waitFor({ state: "hidden", timeout: ACT_MS });
  };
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

  try {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });

  // ---------- Fase A: online, tanpa ?sw=1 ----------
  await page.goto(`${baseUrl}/index.html`, { waitUntil: "load", timeout }).catch(() => {});

  await check("A1", "judul dan tema default dark (mengikuti media dark), toggle ke light bertahan sesudah reload, toggle kembali ke dark", async () => {
    const snap = () =>
      page.evaluate(() => ({
        title: document.title,
        dark: document.documentElement.classList.contains("dark"),
        scheme: getComputedStyle(document.documentElement).colorScheme,
        stored: localStorage.getItem("spkrt-theme"),
      }));
    const initial = await snap();
    const heading = await text("app-title");
    await page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    await page.waitForFunction(() => !document.documentElement.classList.contains("dark"), null, { timeout: ACT_MS });
    const afterFirstClick = await snap();
    await waitForSearchSettled();
    await settleIcons();
    await page.reload({ waitUntil: "load", timeout }).catch(() => {});
    await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
    const afterReload = await snap();
    await page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    await page.waitForFunction(() => document.documentElement.classList.contains("dark"), null, { timeout: ACT_MS });
    const afterSecondClick = await snap();
    const ok =
      initial.title === "SPKRT Toolkit" &&
      heading === "SPKRT Toolkit" &&
      initial.dark === true &&
      initial.scheme.includes("dark") &&
      afterFirstClick.dark === false &&
      afterFirstClick.scheme.includes("light") &&
      afterFirstClick.stored === "light" &&
      afterReload.dark === false &&
      afterReload.scheme.includes("light") &&
      afterSecondClick.dark === true &&
      afterSecondClick.scheme.includes("dark") &&
      afterSecondClick.stored === "dark";
    return [
      ok,
      JSON.stringify({ initial, afterFirstClick, afterReload, afterSecondClick, heading }),
    ];
  });

  await check("A2", "header >= 44 px, drawer brand + menu tanpa radius + collapse Lembar Bantu, panel cari aktif, footer SPKRT Toolkit", async () => {
    const headerBoxes = {};
    for (const value of ["menu-button", "update-button", "theme-toggle"]) {
      const box = await page.locator(role(value)).boundingBox();
      headerBoxes[value] = { w: box?.width ?? 0, h: box?.height ?? 0 };
    }
    const headerOk = Object.values(headerBoxes).every((b) => Math.round(b.w) >= 44 && Math.round(b.h) >= 44);
    const drawerClosedInitially = !(await page.locator(role("nav-cari")).isVisible());
    const panelCari = await page.locator(role("panel-cari")).isVisible();
    const panelLk = await page.locator(role("panel-lk")).isVisible();
    const panelS = await page.locator(role("panel-s")).isVisible();

    await openDrawer();
    const navCariActive = await page.locator(role("nav-cari")).evaluate(
      (el) => el.getAttribute("aria-current") === "page",
    );
    const navLkInactive = await page.locator(role("nav-lk")).evaluate(
      (el) => el.getAttribute("aria-current") === null,
    );
    const navSInactive = await page.locator(role("nav-s")).evaluate(
      (el) => el.getAttribute("aria-current") === null,
    );
    const footerText = await text("app-version");
    const menuHeights = {};
    for (const value of ["nav-cari", "nav-lembar", "nav-lk", "nav-s"]) {
      menuHeights[value] = (await page.locator(role(value)).boundingBox())?.height ?? 0;
    }
    const drawerStructure = await page.evaluate(() => {
      const brand = document.querySelector('[data-role="drawer-brand"]');
      const brandImg = brand?.querySelector("img");
      const menu = document.querySelector('nav[aria-label="Menu utama"]');
      const navCari = document.querySelector('[data-role="nav-cari"]');
      const lembar = document.querySelector('[data-role="nav-lembar"]');
      const navLk = document.querySelector('[data-role="nav-lk"]');
      const navS = document.querySelector('[data-role="nav-s"]');
      const details = lembar?.parentElement;
      const brandStyle = brand ? getComputedStyle(brand) : null;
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
        navCariRadius: navCari ? getComputedStyle(navCari).borderRadius : null,
        lembarRadius: lembar ? getComputedStyle(lembar).borderRadius : null,
        navLkRadius: navLk ? getComputedStyle(navLk).borderRadius : null,
        navSRadius: navS ? getComputedStyle(navS).borderRadius : null,
        lembarTag: lembar?.tagName ?? null,
        detailsTag: details?.tagName ?? null,
        detailsOpen: details?.open ?? false,
        lembarHasSvg: Boolean(lembar?.querySelector("svg")),
        subButtonCount: details?.querySelectorAll(":scope > div button").length ?? 0,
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
      const panelCariEl = document.querySelector('[data-role="panel-cari"]');
      return {
        detailsClosed: lembar?.parentElement?.open === false,
        lkHidden: lk?.checkVisibility?.() === false,
        sHidden: s?.checkVisibility?.() === false,
        drawerOpen: document.querySelector('[data-role="nav-cari"]')?.checkVisibility?.() === true,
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
      return {
        detailsOpen: lembar?.parentElement?.open === true,
        lkVisible: lk?.checkVisibility?.() === true,
        sVisible: s?.checkVisibility?.() === true,
        drawerOpen: document.querySelector('[data-role="nav-cari"]')?.checkVisibility?.() === true,
      };
    });
    await closeDrawer();
    const closedAfterEsc = !(await page.locator(role("nav-cari")).isVisible());
    const structureOk =
      drawerStructure.brandText === "SPKRT Toolkit" &&
      drawerStructure.brandImgComplete &&
      drawerStructure.brandImgWidth === 192 &&
      drawerStructure.brandImgSize === 32 &&
      drawerStructure.brandDivider &&
      drawerStructure.brandAboveMenu &&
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
        drawerClosedInitially &&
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
      `header=${JSON.stringify(headerBoxes)} menuH=${JSON.stringify(menuHeights)} structure=${JSON.stringify(drawerStructure)} collapse=${JSON.stringify(afterCollapse)} expand=${JSON.stringify(afterExpand)} drawer=${drawerClosedInitially}/${closedAfterEsc}`,
    ];
  });

  await check("menuTengah", "teks item menu drawer rata tengah vertikal (selisih pusat <= 1 px, tinggi >= 44 px)", async () => {
    await openDrawer();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-role="nav-lk"]')?.checkVisibility?.() === true &&
        document.querySelector('[data-role="nav-s"]')?.checkVisibility?.() === true,
      null,
      { timeout: ACT_MS },
    );
    const measured = await page.evaluate(() => {
      const out = {};
      for (const [key, hook] of [
        ["cari", "nav-cari"],
        ["lembar", "nav-lembar"],
        ["lk", "nav-lk"],
        ["s", "nav-s"],
      ]) {
        const item = document.querySelector(`[data-role="${hook}"]`);
        const label = item?.querySelector("span");
        if (!item || !label) {
          out[key] = null;
          continue;
        }
        const itemRect = item.getBoundingClientRect();
        const labelRect = label.getBoundingClientRect();
        out[key] = {
          gap: Math.abs(itemRect.top + itemRect.height / 2 - (labelRect.top + labelRect.height / 2)),
          height: itemRect.height,
        };
      }
      return out;
    });
    await closeDrawer();
    const closed = !(await page.locator(role("nav-cari")).isVisible());
    const entries = Object.entries(measured);
    const centered = entries.every(([, m]) => m !== null && m.gap <= 1);
    const tallEnough = entries.every(([, m]) => m !== null && Math.round(m.height) >= 44);
    const detail = entries
      .map(([key, m]) => `${key}=${m === null ? "tidak ada" : `${m.gap.toFixed(2)}px (tinggi ${m.height.toFixed(1)})`}`)
      .join(" ");
    return [centered && tallEnough && closed, `selisih pusat: ${detail} drawerTertutup=${closed}`];
  });

  await check("A3", "12 hierarchy-row dan cari beras menemukan hasil", async () => {
    await waitRows("hierarchy-row", 12, timeout);
    const rows = await count("hierarchy-row");
    const found = await searchBeras();
    return [rows === 12 && found >= 1, `rows=${rows} komoditas=${found}`];
  });

  await check("A4", "drawer beralih panel tanpa membongkar state dan Escape menutup drawer", async () => {
    const before = await count("komoditas-row");
    await openDrawer();
    await page.locator(role("nav-lk")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).waitFor({ state: "hidden", timeout: ACT_MS });
    const drawerClosedLk = !(await page.locator(role("nav-cari")).isVisible());
    const lkVisible = await page.locator(role("panel-lk")).isVisible();
    const lkText = await text("panel-lk");
    const cariHidden = !(await page.locator(role("panel-cari")).isVisible());
    const cariAttached = (await count("panel-cari")) === 1;

    await openDrawer();
    const navLkActive = await page.locator(role("nav-lk")).evaluate(
      (el) => el.getAttribute("aria-current") === "page",
    );
    await page.locator(role("nav-s")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).waitFor({ state: "hidden", timeout: ACT_MS });
    const sVisible = await page.locator(role("panel-s")).isVisible();
    const sText = await text("panel-s");

    await openDrawer();
    const opened = await page.locator(role("nav-cari")).isVisible();
    await closeDrawer();
    const closedEsc = !(await page.locator(role("nav-cari")).isVisible());
    const sStillVisible = await page.locator(role("panel-s")).isVisible();

    await openDrawer();
    await page.locator(role("nav-cari")).click({ timeout: ACT_MS });
    await page.locator(role("nav-cari")).waitFor({ state: "hidden", timeout: ACT_MS });
    const drawerClosedCari = !(await page.locator(role("nav-cari")).isVisible());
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
        sText.includes("Dokumen S") &&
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
    const hrefs = await page.evaluate(() => ({
      icon: document.querySelector('link[rel="icon"]')?.href ?? null,
      apple: document.querySelector('link[rel="apple-touch-icon"]')?.href ?? null,
    }));
    const sizeOf = async (url) => {
      if (!url) return { ok: false, bytes: 0 };
      const res = await page.request.get(url);
      return { ok: res.ok(), bytes: (await res.body()).byteLength };
    };
    const r = { ...hrefs, iconFetch: await sizeOf(hrefs.icon), appleFetch: await sizeOf(hrefs.apple) };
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

  // ---------- Versi dan update aplikasi (T-029, D-045): api.github.com ditiru lewat context.route ----------
  const versionUi = () =>
    page.evaluate(() => ({
      labelHidden: document.querySelector('[data-role="update-label"]')?.hidden === true,
      buttonHidden: document.querySelector('[data-role="app-update-button"]')?.hidden === true,
      labelText: document.querySelector('[data-role="update-label"]')?.textContent?.trim() ?? null,
      version: document.querySelector('[data-role="app-version"]')?.textContent?.trim() ?? null,
      installed: localStorage.getItem("spkrt-app-version"),
    }));
  const reloadClean = async () => {
    await waitForSearchSettled();
    await settleIcons();
    await page.reload({ waitUntil: "load", timeout }).catch(() => {});
    await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
  };
  const measureContrast = () =>
    page.evaluate(() => {
      const ctx = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
      const rgb = (css) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2]];
      };
      const lum = ([r, g, b]) => {
        const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (a, b) => {
        const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (hi + 0.05) / (lo + 0.05);
      };
      const label = document.querySelector('[data-role="update-label"]');
      const button = document.querySelector('[data-role="app-update-button"]');
      const sheet = document.querySelector('[data-slot="sheet-content"]');
      const labelStyle = getComputedStyle(label);
      const buttonStyle = getComputedStyle(button);
      return {
        label: ratio(rgb(labelStyle.color), rgb(getComputedStyle(sheet).backgroundColor)),
        button: ratio(rgb(buttonStyle.color), rgb(buttonStyle.backgroundColor)),
      };
    });

  await check("A9", "repo tanpa release (404): label, tombol, dan nomor versi tersembunyi; 404 teramati tanpa galat lain", async () => {
    await openDrawer();
    const ui = await versionUi();
    await closeDrawer();
    return [
      releaseState.calls >= 1 &&
        ignored.releaseHttp >= 1 &&
        ui.labelHidden &&
        ui.buttonHidden &&
        ui.version === "SPKRT Toolkit" &&
        ui.installed === null,
      `calls=${releaseState.calls} http404=${ignored.releaseHttp} console404=${ignored.releaseConsole} ui=${JSON.stringify(ui)}`,
    ];
  });

  await check("A10", "release v1: cek pertama menyimpan v1 sebagai terpasang, label dan tombol tetap tersembunyi", async () => {
    releaseState.status = 200;
    releaseState.tag = "v1";
    await page.evaluate(() => {
      localStorage.removeItem("spkrt-release-check");
      localStorage.removeItem("spkrt-app-version");
    });
    await reloadClean();
    await openDrawer();
    await waitText("app-version", "SPKRT Toolkit v1", timeout);
    const ui = await versionUi();
    await closeDrawer();
    return [ui.labelHidden && ui.buttonHidden && ui.installed === "v1", JSON.stringify(ui)];
  });

  await check("A11", "release v2: label 'Versi v2 tersedia' dan tombol 'Update aplikasi' muncul (44 px, kontras >= 4,5:1 di terang & gelap)", async () => {
    releaseState.tag = "v2";
    const callsBefore = releaseState.calls;
    await page.evaluate(() => {
      localStorage.setItem("spkrt-release-check", JSON.stringify({ tag: "v1", at: 0 }));
      window.dispatchEvent(new Event("online"));
    });
    await openDrawer();
    await page.locator(role("app-update-button")).waitFor({ state: "visible", timeout });
    const ui = await versionUi();
    const buttonInfo = await page.locator(role("app-update-button")).evaluate((el) => ({
      text: el.textContent.trim(),
      hasSvg: Boolean(el.querySelector("svg")),
      height: el.getBoundingClientRect().height,
    }));
    const originallyDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    const ratios = {};
    for (const dark of [false, true]) {
      await page.evaluate(async (value) => {
        document.documentElement.classList.toggle("dark", value);
        const raf = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
        await raf();
        await raf();
        for (let i = 0; i < 6; i++) {
          const active = document.getAnimations({ subtree: true }).filter((a) => a.playState === "running");
          if (active.length === 0) break;
          await Promise.allSettled(active.map((a) => a.finished));
          await raf();
        }
      }, dark);
      ratios[dark ? "dark" : "light"] = await measureContrast();
    }
    await page.evaluate((value) => {
      document.documentElement.classList.toggle("dark", value);
    }, originallyDark);
    await closeDrawer();
    const contrastOk = Object.values(ratios).every((r) => r.label >= 4.5 && r.button >= 4.5);
    return [
      releaseState.calls === callsBefore + 1 &&
        ui.labelText === "Versi v2 tersedia" &&
        ui.version === "SPKRT Toolkit v1" &&
        buttonInfo.text === "Update aplikasi" &&
        buttonInfo.hasSvg &&
        Math.round(buttonInfo.height) >= 44 &&
        contrastOk,
      `ui=${JSON.stringify(ui)} button=${JSON.stringify(buttonInfo)} kontras=${JSON.stringify(ratios)} fetch=${releaseState.calls - callsBefore}`,
    ];
  });

  await check("A12", "tombol update: memuat ulang, versi v2 tersimpan, label dan tombol hilang", async () => {
    await waitForSearchSettled();
    await settleIcons();
    await openDrawer();
    await page.locator(role("app-update-button")).waitFor({ state: "visible", timeout: ACT_MS });
    const loaded = page.waitForEvent("load", { timeout });
    await page.locator(role("app-update-button")).click({ timeout: ACT_MS });
    await loaded;
    await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
    await openDrawer();
    await waitText("app-version", "SPKRT Toolkit v2", timeout);
    const ui = await versionUi();
    await closeDrawer();
    return [ui.labelHidden && ui.buttonHidden && ui.installed === "v2", JSON.stringify(ui)];
  });

  // ---------- Fase B: ?sw=1 ----------
  await waitForSearchSettled();
  await settleIcons();
  // Tanam cache spkrt-shell-v14 sebelum SW baru aktif untuk menguji pembersihan cache lama (Task 8).
  await page.evaluate(async (oldName) => {
    const cache = await caches.open(oldName);
    await cache.put("./index.html", new Response("old"));
  }, OLD_SHELL_CACHE);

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
      [SHELL_PREFIX, REQUIRED_LOCAL_ASSETS.map((p) => `${baseUrl}/${p}`)],
    );

  await check("B2", "satu cache shell berisi aset build, rules, ikon, dan wasm sqlite, tanpa jsdelivr", async () => {
    const r = await inspectShell();
    const hasAppJs = r.paths.some((p) => /^\/assets\/index-[^/]+\.js$/.test(p));
    const hasAppCss = r.paths.some((p) => /^\/assets\/index-[^/]+\.css$/.test(p));
    const hasWorkerJs = r.paths.some((p) => /^\/assets\/db-worker-[^/]+\.js$/.test(p));
    const hasWasm = r.paths.some((p) => /^\/assets\/sqlite3-[^/]+\.wasm$/.test(p));
    const hasCdn = r.paths.some((p) => p.includes("/npm/@sqlite.org/"));
    const hasOpfsProxy = r.paths.some((p) => /^\/assets\/sqlite3-opfs-async-proxy-[^/]+\.js$/.test(p));
    const hasWorker1 = r.paths.some((p) => p.includes("sqlite3-worker1"));
    return [
      r.shells.length === 1 &&
        r.shells[0] !== OLD_SHELL_CACHE &&
        r.missing.length === 0 &&
        hasAppJs &&
        hasAppCss &&
        hasWorkerJs &&
        hasWasm &&
        hasOpfsProxy &&
        !hasWorker1 &&
        !hasCdn,
      `shells=${r.shells} missing=${r.missing} js=${hasAppJs} css=${hasAppCss} worker=${hasWorkerJs} wasm=${hasWasm} opfsProxy=${hasOpfsProxy} worker1=${hasWorker1} cdn=${hasCdn} entri=${r.paths.length}`,
    ];
  });

  await check("B3", "cache spkrt-shell-v14 terhapus saat aktivasi, spkrt-data-v1 selamat, dan cache shell tanpa /data/", async () => {
    const r = await inspectShell();
    const data = r.paths.filter((p) => p.startsWith("/data/"));
    return [
      r.shells.length === 1 &&
        !r.keys.includes(OLD_SHELL_CACHE) &&
        r.keys.includes(DATA_CACHE) &&
        data.length === 0,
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
  let swBlocked = 0;
  const blockServiceWorkerNetwork = (route) => {
    if (route.request().serviceWorker()) {
      swBlocked++;
      return route.abort("internetdisconnected");
    }
    return route.fallback();
  };
  await waitForSearchSettled();
  await settleIcons();
  await page.reload({ waitUntil: "load", timeout }).catch(() => {});
  await waitRows("hierarchy-row", 12, timeout).catch(() => {});
  await waitForSearchSettled();
  await settleIcons();
  await context.route("**/*", blockServiceWorkerNetwork);
  offline = true;
  await context.setOffline(true);
  await page.reload({ waitUntil: "load", timeout }).catch(() => {});

  await check("C1", "reload offline dilayani service worker (halaman termuat dari cache tanpa jaringan)", async () => {
    const controlled = await page.evaluate(() => navigator.serviceWorker.controller !== null);
    const online = await page.evaluate(() => navigator.onLine);
    const titleVisible = await page.locator(role("app-title")).isVisible();
    return [
      controlled && !online && titleVisible,
      `controlled=${controlled} onLine=${online} judul=${titleVisible} request SW yang digagalkan=${swBlocked}`,
    ];
  });

  await check("C2", "gaya Tailwind, Theme Sky, dan Montserrat lokal tersaji dari cache", async () => {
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
    const r = await page.evaluate(() => {
      const titleEl = document.querySelector('[data-role="app-title"]');
      return {
        dark: document.documentElement.classList.contains("dark"),
        bodyBg: getComputedStyle(document.body).backgroundColor,
        titleFont: titleEl ? getComputedStyle(titleEl).fontFamily : "",
        montserratLoaded: document.fonts.check('700 18px "Montserrat"') || document.fonts.check("700 18px Montserrat"),
      };
    });
    return [r.dark && /Montserrat/i.test(r.titleFont) && r.montserratLoaded, JSON.stringify(r)];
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
    await page.mouse.move(1, 400);
    await waitText("app-toast", "Offline: tidak bisa memeriksa pembaruan.", timeout);
    const toastMeta = await page.locator(role("app-toast")).evaluate((el) => {
      const item = el.closest("[data-sonner-toast]");
      return {
        type: item?.getAttribute("data-type") ?? null,
        visible: item !== null,
      };
    });
    const enabled = await page.locator(role("update-button")).isEnabled();
    return [
      enabled && toastMeta.visible && toastMeta.type === "warning",
      `enabled=${enabled} toast=${JSON.stringify(toastMeta)}`,
    ];
  });

  // C7 harus berada sebelum context.unroute: request SW ke jaringan masih digagalkan, jadi fetch berikut
  // hanya lulus bila SW melayani keempat ikon dan rules/blok-iv1.json dari cache (D-028, Task 8).
  await check("C7", "ikon aplikasi dan rules/blok-iv1.json tersaji offline dari cache service worker", async () => {
    const urls = [
      "./assets/icons/icon-192.png",
      "./assets/icons/icon-maskable-512.png",
      "./assets/icons/apple-touch-icon.png",
      "./assets/icons/favicon.ico",
      "./rules/blok-iv1.json",
    ];
    const r = await page.evaluate(async (list) => {
      const out = [];
      for (const url of list) {
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          let validJson = true;
          if (url.endsWith(".json")) {
            const parsed = JSON.parse(new TextDecoder().decode(buf));
            validJson = Boolean(parsed && typeof parsed === "object");
          }
          out.push({ url, ok: res.ok && validJson, bytes: buf.byteLength });
        } catch (error) {
          out.push({ url, ok: false, bytes: 0, error: String(error) });
        }
      }
      return out;
    }, urls);
    return [r.length === 5 && r.every((x) => x.ok && x.bytes > 0), JSON.stringify(r)];
  });

  // C8: refresh-shell membalas { ok: false } dan probe cache-miss membuktikan pemblokiran jaringan SW aktif (swBlocked > before).
  await check("C8", "refresh-shell membalas ok false, shell lama utuh, dan probe cache-miss membuktikan pemblokiran SW aktif", async () => {
    const before = swBlocked;
    probeActive = true;
    const probeFailed = await page.evaluate(async (path) => {
      try {
        await fetch(path);
        return false;
      } catch {
        return true;
      }
    }, `.${PROBE_PATH}`);
    probeActive = false;

    const reply = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return await new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => resolve({ timeout: true }), 8000);
        channel.port1.onmessage = (event) => {
          clearTimeout(timer);
          resolve(event.data);
        };
        registration.active.postMessage({ type: "refresh-shell" }, [channel.port2]);
      });
    });
    const r = await inspectShell();
    return [
      probeFailed && swBlocked > before && reply?.ok === false && r.shells.length === 1 && r.missing.length === 0,
      `probeFailed=${probeFailed} balasan=${JSON.stringify(reply)} request SW yang digagalkan=${swBlocked - before} shells=${r.shells} missing=${r.missing}`,
    ];
  });

  // ---------- Fase D: online lagi ----------
  await context.unroute("**/*", blockServiceWorkerNetwork).catch(() => {});
  await context.setOffline(false);
  offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));

  await check("D1", "database sudah terbaru memunculkan toast sukses dan halaman cari tidak dipasang ulang", async () => {
    await page.locator(role("net-badge")).waitFor({ state: "hidden", timeout: ACT_MS });
    await page.locator(role("app-toast")).waitFor({ state: "hidden", timeout: ACT_MS });
    await setMarker();
    await page.locator(role("update-button")).click({ timeout: ACT_MS });
    await page.mouse.move(1, 400);
    await waitText("app-toast", "Database sudah terbaru.", timeout);
    const toastType = await page.locator(role("app-toast")).evaluate((el) =>
      el.closest("[data-sonner-toast]")?.getAttribute("data-type") ?? null,
    );
    const marker = await readMarker();
    return [toastType === "success" && marker === "lama", `toastType=${toastType} marker=${marker}`];
  });

  await check("D2", "database diperbarui: spinner saat cek, toast peringatan, halaman cari dipasang ulang", async () => {
    await page.locator(role("app-toast")).waitFor({ state: "hidden", timeout: ACT_MS });
    await page.route("**/data/hierarchy.json", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      await new Promise((r) => setTimeout(r, 150));
      await route.fulfill({ response, json: { ...json, excel_sha256: "0".repeat(64) } });
    });
    await setMarker();
    await page.locator(role("update-button")).click({ timeout: ACT_MS });
    await page.mouse.move(1, 400);
    const duringCheck = await page.evaluate(() => {
      const btn = document.querySelector('[data-role="update-button"]');
      return {
        disabled: btn?.disabled === true,
        ariaBusy: btn?.getAttribute("aria-busy") === "true",
        spinner: Boolean(btn?.querySelector("svg.animate-spin")),
      };
    });
    await waitText("app-toast", "Versi database belum cocok; muat ulang nanti.", timeout);
    const toastType = await page.locator(role("app-toast")).evaluate((el) =>
      el.closest("[data-sonner-toast]")?.getAttribute("data-type") ?? null,
    );
    const marker = await readMarker();
    await waitRows("hierarchy-row", 12, timeout);
    const rows = await count("hierarchy-row");
    const found = await searchBeras();
    return [
      duringCheck.disabled &&
        duringCheck.ariaBusy &&
        duringCheck.spinner &&
        toastType === "warning" &&
        marker === null &&
        rows === 12 &&
        found >= 1,
      `during=${JSON.stringify(duringCheck)} toastType=${toastType} marker=${marker} rows=${rows} komoditas=${found}`,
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
  const iconDecodes = await page
    .evaluate(async (urls) => {
      const out = [];
      for (const url of urls) {
        try {
          const res = await fetch(url);
          const bitmap = await createImageBitmap(await res.blob());
          out.push({ file: url.split("/").pop(), ok: res.ok && bitmap.width > 0, width: bitmap.width });
          bitmap.close();
        } catch (error) {
          out.push({ file: url.split("/").pop(), ok: false, error: String(error) });
        }
      }
      return out;
    }, [...manifestIconUrls])
    .catch((error) => [{ ok: false, error: String(error) }]);
  await settleIcons();
  await page.goto("about:blank").catch(() => {});
  await page.waitForTimeout(RELEASE_MS);

  log.push(`info unduhan ikon manifest teramati=${iconRequests} belum selesai=${pendingIcons.size}`);
  log.push(
    `sinyal diizinkan: ERR_ABORTED .sqlite=${ignored.aborted} offline hierarchy=${ignored.offline} probe=${ignored.probe}`,
  );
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
    shellSeen && iconsDecoded && unexpected.length === 0,
    unexpected.length ? `${unexpected.join(" ; ")} | ${iconDetail}` : `shellSeen=${shellSeen} ${iconDetail}`,
  );
  } catch (error) {
    record("FATAL", "skenario berhenti sebelum selesai", false, String(error?.stack ?? error));
  }
  log.push(`RESULT pwa_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
