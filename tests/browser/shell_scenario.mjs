// Skenario browser T-053 (mode `webcheck run` terhadap dist/ lewat WEBCHECK_ROOT=dist):
// memverifikasi Theme Sky (.dark / :root), simpanan lama sunset/corporate, fallback prefers-color-scheme,
// heading Montserrat lokal (tanpa CDN), target sentuh >= 44 px, jarak kontrol header >= 8 px,
// badge Offline, toast Sonner 2000 ms, drawer Sheet & navigasi panel tanpa scroll horizontal di 390 px.
export const name = "shell_scenario";

const GITHUB_API = "https://api.github.com/";
const ACT_MS = 5000;
const role = (value) => `[data-role="${value}"]`;

function installBrowserUtils() {
  const ctx = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const toLinear = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const toRgb = (cssColor) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = cssColor;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return [r, g, b];
  };
  const luminance = ([r, g, b]) => 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  const contrastRatio = (fgCss, bgCss) => {
    const l1 = luminance(toRgb(fgCss));
    const l2 = luminance(toRgb(bgCss));
    const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
    return (hi + 0.05) / (lo + 0.05);
  };
  window.__shellU = { toRgb, luminance, contrastRatio };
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

  async function check(id, label, fn) {
    try {
      const [ok, detail] = await fn();
      record(id, label, ok, detail);
    } catch (error) {
      record(id, label, false, `aksi gagal: ${String(error?.message ?? error).split("\n")[0]}`);
    }
  }

  const releaseState = { tag: "v1", calls: 0 };
  const externalFontRequests = [];
  const unexpectedRequests = [];
  const unexpectedSignals = [];
  const inflightRequests = new Set();
  const dbUrl = `${baseUrl}/data/master-komoditas.sqlite`;
  let ignoredSqliteAborted = 0;

  await context.route(`${GITHUB_API}**`, (route) => {
    releaseState.calls++;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ tag_name: releaseState.tag }),
    });
  });

  page.on("request", (req) => {
    inflightRequests.add(req);
    const url = req.url();
    if (/fonts\.(googleapis|gstatic)\.com/i.test(url)) externalFontRequests.push(url);
    else if (
      !url.startsWith(baseUrl) &&
      !url.startsWith(GITHUB_API) &&
      !url.startsWith("data:") &&
      !url.startsWith("blob:")
    ) {
      unexpectedRequests.push(url);
    }
  });
  page.on("requestfinished", (req) => {
    inflightRequests.delete(req);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (/favicon\.ico/.test(msg.location()?.url ?? "")) return;
    unexpectedSignals.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (e) => unexpectedSignals.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => {
    inflightRequests.delete(r);
    const err = r.failure()?.errorText ?? "";
    // Artefak pelaporan Chromium pada unduhan bertahap res.body.getReader() (lihat sync_scenario.mjs & search_scenario.mjs);
    // net::ERR_INTERNET_DISCONNECTED dan URL lain tetap gagal.
    if (err === "net::ERR_ABORTED" && r.url() === dbUrl) {
      ignoredSqliteAborted++;
      return;
    }
    unexpectedSignals.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
  page.on("response", (res) => {
    if (res.status() < 400) return;
    if (new URL(res.url()).pathname === "/favicon.ico") return;
    unexpectedSignals.push(`http: ${res.status()} ${res.url()}`);
  });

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
    throw new Error(`waitForSearchSettled timeout (inflight=${inflightRequests.size})`);
  }

  await page.setViewportSize({ width: 390, height: 844 });

  // S1: simpanan lama spkrt-theme="sunset" -> html.dark sejak muat pertama, walau colorScheme light
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("__seededThemeOnce")) {
      sessionStorage.setItem("__seededThemeOnce", "1");
      localStorage.setItem("spkrt-theme", "sunset");
    }
  });
  await page.goto(`${baseUrl}/index.html`, { waitUntil: "load", timeout });
  await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
  await page.evaluate(installBrowserUtils);

  await check("S1", 'spkrt-theme="sunset" lama memasang .dark sebelum React dan meta dark', async () => {
    const r = await page.evaluate(() => ({
      hasDark: document.documentElement.classList.contains("dark"),
      schemeMeta: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content"),
      computedScheme: getComputedStyle(document.documentElement).colorScheme,
      lum: window.__shellU.luminance(window.__shellU.toRgb(getComputedStyle(document.body).backgroundColor)),
    }));
    return [
      r.hasDark && r.schemeMeta === "dark" && r.computedScheme === "dark" && r.lum < 0.2,
      JSON.stringify(r),
    ];
  });
  await waitForSearchSettled();

  // S2: spkrt-theme="corporate" lama -> mode terang (:root) walau colorScheme dark
  await page.emulateMedia({ colorScheme: "dark" });
  await page.evaluate(() => localStorage.setItem("spkrt-theme", "corporate"));
  await page.reload({ waitUntil: "load", timeout });
  await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
  await page.evaluate(installBrowserUtils);

  await check("S2", 'spkrt-theme="corporate" lama memasang mode terang walau media dark', async () => {
    const r = await page.evaluate(() => ({
      hasDark: document.documentElement.classList.contains("dark"),
      schemeMeta: document.querySelector('meta[name="color-scheme"]')?.getAttribute("content"),
      computedScheme: getComputedStyle(document.documentElement).colorScheme,
      lum: window.__shellU.luminance(window.__shellU.toRgb(getComputedStyle(document.body).backgroundColor)),
    }));
    return [
      !r.hasDark && r.schemeMeta === "light" && r.computedScheme === "light" && r.lum >= 0.8,
      JSON.stringify(r),
    ];
  });
  await waitForSearchSettled();

  // S3: tanpa simpanan -> ikut prefers-color-scheme (dark lalu light)
  await page.evaluate(() => localStorage.removeItem("spkrt-theme"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload({ waitUntil: "load", timeout });
  await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
  const fallbackDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await waitForSearchSettled();
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload({ waitUntil: "load", timeout });
  await page.locator(role("app-title")).waitFor({ state: "visible", timeout: ACT_MS });
  await page.evaluate(installBrowserUtils);
  const fallbackLight = await page.evaluate(() => !document.documentElement.classList.contains("dark"));
  await waitForSearchSettled();

  await check("S3", "tanpa simpanan mengikuti prefers-color-scheme dark dan light", async () => [
    fallbackDark && fallbackLight,
    `dark=${fallbackDark} light=${fallbackLight}`,
  ]);

  // S4: header controls >= 44 px, jarak >= 8 px, tanpa scroll horizontal 390 px, Montserrat heading lokal, kontras >= 4,5:1 (terang & gelap)
  async function measureViewportAndContrast(modeLabel) {
    return page.evaluate((mode) => {
      const root = document.documentElement;
      const roles = ["menu-button", "update-button", "theme-toggle"];
      const boxes = roles.map((r) => {
        const el = document.querySelector(`[data-role="${r}"]`);
        const rect = el?.getBoundingClientRect();
        return { role: r, w: rect?.width ?? 0, h: rect?.height ?? 0, left: rect?.left ?? 0, right: rect?.right ?? 0 };
      });
      const gapUpdateToToggle = boxes[2].left - boxes[1].right;
      const titleEl = document.querySelector('[data-role="app-title"]');
      const titleFont = titleEl ? getComputedStyle(titleEl).fontFamily : "";
      const titleBg = getComputedStyle(document.body).backgroundColor;
      const titleColor = titleEl ? getComputedStyle(titleEl).color : titleBg;
      const primaryColor = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim();
      const mutedEl = document.querySelector('#app-search [data-role="page-line"], #app-search p, #app-dokumen-s p');
      const mutedColor = mutedEl ? getComputedStyle(mutedEl).color : titleBg;
      return {
        mode,
        scrollW: root.scrollWidth,
        clientW: root.clientWidth,
        boxes,
        gapUpdateToToggle,
        titleFont,
        montserratLoaded: document.fonts.check('700 18px "Montserrat"') || document.fonts.check('700 18px Montserrat'),
        titleContrast: window.__shellU.contrastRatio(titleColor, titleBg),
        mutedContrast: window.__shellU.contrastRatio(mutedColor, titleBg),
        primaryContrast: primaryColor ? window.__shellU.contrastRatio(primaryColor, titleBg) : 0,
      };
    }, modeLabel);
  }

  await check("S4", "terang & gelap: tombol header >= 44 px, gap >= 8 px, tanpa overflow 390 px, Montserrat & kontras >= 4,5:1", async () => {
    const light = await measureViewportAndContrast("light");
    await page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    await page.waitForFunction(() => document.documentElement.classList.contains("dark"), null, { timeout: ACT_MS });
    const dark = await measureViewportAndContrast("dark");
    const checkMode = (m) =>
      m.scrollW <= m.clientW &&
      m.boxes.every((b) => Math.round(b.w) >= 44 && Math.round(b.h) >= 44) &&
      m.gapUpdateToToggle >= 7.5 &&
      /Montserrat/i.test(m.titleFont) &&
      m.montserratLoaded &&
      m.titleContrast >= 4.5 &&
      m.mutedContrast >= 4.5 &&
      m.primaryContrast >= 4.5;
    return [checkMode(light) && checkMode(dark), JSON.stringify({ light, dark })];
  });

  // S5: Badge Offline saat offline (role="status", aria-atomic="true", whitespace-nowrap)
  await check("S5", "badge Offline tampil saat offline dengan role=status, aria-atomic=true, dan satu baris", async () => {
    await waitForSearchSettled();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.locator(role("net-badge")).waitFor({ state: "visible", timeout: ACT_MS });
    const r = await page.evaluate(() => {
      const badge = document.querySelector('[data-role="net-badge"]');
      const cs = badge ? getComputedStyle(badge) : null;
      const rect = badge?.getBoundingClientRect();
      return {
        text: badge?.textContent?.trim() ?? "",
        role: badge?.getAttribute("role") ?? null,
        ariaAtomic: badge?.getAttribute("aria-atomic") ?? null,
        whiteSpace: cs?.whiteSpace ?? null,
        width: rect?.width ?? 0,
        height: rect?.height ?? 0,
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      };
    });
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.locator(role("net-badge")).waitFor({ state: "hidden", timeout: ACT_MS });
    return [
      r.text === "Offline" &&
        r.role === "status" &&
        r.ariaAtomic === "true" &&
        r.whiteSpace === "nowrap" &&
        r.height > 0 &&
        r.height < 40 &&
        r.scrollW <= r.clientW,
      JSON.stringify(r),
    ];
  });

  // S6: Drawer buka, tombol tutup sheet >= 44 px, SheetTitle Montserrat, Lembar Bantu tidak menutup drawer, pilih Dokumen S menampilkan panel-s
  await check("S6", "drawer Sheet membuka, tombol tutup >= 44 px, pilih Dokumen S menampilkan panel-s dan menyembunyikan panel-cari", async () => {
    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("nav-s")).waitFor({ state: "visible", timeout: ACT_MS });

    const beforeClick = await page.evaluate(() => {
      const closeBtn = document.querySelector('[data-slot="sheet-close"]');
      const closeRect = closeBtn?.getBoundingClientRect();
      const titleEl = document.querySelector('[data-slot="sheet-title"]');
      const titleFont = titleEl ? getComputedStyle(titleEl).fontFamily : "";
      const menuHeights = ["nav-cari", "nav-lembar", "nav-lk", "nav-s"].map((r) => {
        const el = document.querySelector(`[data-role="${r}"]`);
        return { role: r, h: el?.getBoundingClientRect().height ?? 0 };
      });
      return {
        closeW: closeRect?.width ?? 0,
        closeH: closeRect?.height ?? 0,
        titleFont,
        menuHeights,
        quote: document.querySelector('[data-role="drawer-quote"]')?.textContent?.trim() ?? "",
        version: document.querySelector('[data-role="app-version"]')?.textContent?.trim() ?? "",
      };
    });

    // Klik ringkasan Lembar Bantu dua kali: drawer tetap terbuka
    await page.locator(role("nav-lembar")).click({ timeout: ACT_MS });
    await page.locator(role("nav-lembar")).click({ timeout: ACT_MS });
    const stillOpen = await page.locator(role("nav-s")).isVisible();

    await page.locator(role("nav-s")).click({ timeout: ACT_MS });
    await page.locator(role("panel-s")).waitFor({ state: "visible", timeout: ACT_MS });
    const afterSwitch = await page.evaluate(() => ({
      sHidden: document.querySelector('[data-role="panel-s"]')?.hidden === true,
      cariHidden: document.querySelector('[data-role="panel-cari"]')?.hidden === true,
      cariAttached: Boolean(document.querySelector('[data-role="panel-cari"]')),
    }));

    return [
      Math.round(beforeClick.closeW) >= 44 &&
        Math.round(beforeClick.closeH) >= 44 &&
        /Montserrat/i.test(beforeClick.titleFont) &&
        beforeClick.menuHeights.every((m) => Math.round(m.h) >= 44) &&
        beforeClick.quote.length > 0 &&
        beforeClick.version.startsWith("SPKRT Toolkit") &&
        stillOpen &&
        !afterSwitch.sHidden &&
        afterSwitch.cariHidden &&
        afterSwitch.cariAttached,
      JSON.stringify({ beforeClick, stillOpen, afterSwitch }),
    ];
  });

  // S7: Footer update drawer (v1 -> v2) & toast Sonner 2000 ms dengan data-role="app-toast"
  await check("S7", "label/tombol update muncul saat v2 tersedia dan toast Sonner 2000 ms tampil lalu hilang", async () => {
    releaseState.tag = "v2";
    await page.evaluate(() => {
      localStorage.setItem("spkrt-release-check", JSON.stringify({ tag: "v1", at: 0 }));
      window.dispatchEvent(new Event("online"));
    });
    await page.locator(role("menu-button")).click({ timeout: ACT_MS });
    await page.locator(role("app-update-button")).waitFor({ state: "visible", timeout: ACT_MS });
    const updateLabelText = (await page.locator(role("update-label")).textContent())?.trim() ?? "";
    const updateBtnBox = await page.locator(role("app-update-button")).boundingBox();

    await waitForSearchSettled();
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.locator(role("app-update-button")).click({ timeout: ACT_MS });
    await page.locator(role("app-toast")).waitFor({ state: "visible", timeout: ACT_MS });
    const toastText = (await page.locator(role("app-toast")).textContent())?.trim() ?? "";
    const started = Date.now();
    await page.locator(role("app-toast")).waitFor({ state: "hidden", timeout: 4000 });
    const elapsed = Date.now() - started;

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.keyboard.press("Escape");
    return [
      updateLabelText === "Versi v2 tersedia" &&
        Math.round(updateBtnBox?.height ?? 0) >= 44 &&
        toastText === "Butuh internet untuk update aplikasi." &&
        elapsed >= 1200 &&
        elapsed <= 3500,
      `label="${updateLabelText}" btnH=${updateBtnBox?.height ?? 0} toast="${toastText}" hilang~${elapsed}ms`,
    ];
  });

  // S9: tombol tema lingkaran 44x44 seragam dengan update-button (D-085)
  await check("S9", "theme-toggle dan update-button lingkaran 44x44 px", async () => {
    await page.locator('[data-slot="sheet-close"]').waitFor({ state: "hidden", timeout: ACT_MS });
    const s = await page.evaluate(() =>
      ["update-button", "theme-toggle"].map((r) => {
        const el = document.querySelector(`[data-role="${r}"]`);
        const b = el.getBoundingClientRect();
        return {
          w: Math.round(b.width),
          h: Math.round(b.height),
          radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
        };
      }),
    );
    return [s.every((x) => x.w === 44 && x.h === 44 && x.radius >= 22), JSON.stringify(s)];
  });

  // S10: View Transition, guard klik ganda, reduced-motion, dan fallback tanpa startViewTransition
  await check("S10", "transisi tema: 1 klik, klik ganda diabaikan, reduced-motion dan fallback tetap berganti", async () => {
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
    const vtCount = () => page.evaluate(() => window.__vt);
    const clickToggle = () => page.locator(role("theme-toggle")).click({ timeout: ACT_MS });
    const waitDark = (value) =>
      page.waitForFunction((v) => document.documentElement.classList.contains("dark") === v, value, {
        timeout: ACT_MS,
      });
    const waitIdle = () =>
      page.waitForFunction(() => !document.documentElement.dataset.magicuiThemeVt, null, { timeout: ACT_MS });
    const r = {};

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => {
      window.__vt = 0;
      const original = document.startViewTransition.bind(document);
      document.startViewTransition = (...args) => {
        window.__vt += 1;
        return original(...args);
      };
    });

    try {
      let before = await isDark();
      await clickToggle();
      await waitDark(!before);
      r.single = (await vtCount()) === 1;
      await waitIdle();

      before = await isDark();
      await page.evaluate(() => {
        const el = document.querySelector('[data-role="theme-toggle"]');
        el.click();
        el.click();
      });
      await waitDark(!before);
      await waitIdle();
      r.double = (await vtCount()) === 2 && (await isDark()) === !before;

      before = await isDark();
      await clickToggle();
      await waitDark(!before);
      await waitIdle();
      r.again = (await vtCount()) === 3;

      await page.emulateMedia({ reducedMotion: "reduce" });
      before = await isDark();
      await clickToggle();
      await waitDark(!before);
      r.reduced = (await vtCount()) === 3;

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => {
        document.startViewTransition = undefined;
      });
      before = await isDark();
      await clickToggle();
      await waitDark(!before);
      r.fallback = true;
    } finally {
      await page.evaluate(() => {
        delete document.startViewTransition;
      });
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }

    return [Object.values(r).every(Boolean) && Object.keys(r).length === 5, JSON.stringify(r)];
  });

  // S8: Tidak ada request Google Fonts CDN dan tidak ada registrasi SW atau error console/HTTP
  await check("S8", "tanpa request Google Fonts CDN, tanpa SW, dan tanpa error console/HTTP", async () => {
    const swRegs = await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0);
    const dbReady = await page.evaluate(() => Boolean(window.__search?.dbClient?.isReady()));
    return [
      externalFontRequests.length === 0 &&
        unexpectedRequests.length === 0 &&
        unexpectedSignals.length === 0 &&
        dbReady &&
        swRegs === 0,
      `fonts=${externalFontRequests.length} ext=${unexpectedRequests.length} signals=${JSON.stringify(unexpectedSignals)} dbReady=${dbReady} sqliteAborted=${ignoredSqliteAborted} sw=${swRegs}`,
    ];
  });

  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
