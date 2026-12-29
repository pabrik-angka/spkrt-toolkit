// Skenario browser T-009 + T-012 + T-013 + T-014 (mode `webcheck run`): verifikasi layar Cari Kode (47 cek).
// Menjalankan: node tools/webcheck.mjs run tests/browser/search_scenario.mjs
// Cek A1-A9, B1-B3, C1-C8, D1-D8, F1-F4, G1 mengikuti Step 15 pada
// docs/superpowers/plans/2026-12-09-search-ui.md (33 cek, T-009).
// T-012 (D-022, docs/superpowers/plans/2026-12-11-scan-kamera-ikon.md): A7 diperbarui
// (ikon kamera, aria-disabled, tanpa teks terlihat) dan grup H1-H8 ditambah (keterangan
// "Scan Kamera segera hadir") sehingga total 41 cek.
// T-013 (D-023, docs/superpowers/plans/2026-12-13-filter-kualitas-ikon.md): grup I1-I4
// (ikon lup pada kotak filter variasi kualitas) sesudah D1-D2 sehingga total 45 cek.
// T-014 (D-024, docs/superpowers/plans/2026-12-13-kode-kualitas-tiga-digit.md): grup J1-J2
// (kode kualitas tampil 3 digit di modal dan filter variasi mencocokkan kode terformat)
// sesudah D6-D8 sehingga total 47 cek.
// T-017 (D-033 butir 3f, docs/superpowers/plans/2026-12-15-scan-dokumen.md Task 2): grup K1-K4
// (pengait opsional onScan dan onPick pada mountSearchPage) sesudah J1-J2 sehingga total 51 cek.
// T-033 (D-051, docs/superpowers/plans/2026-12-18-hasil-cari-kualitas-komoditas.md Task 1): grup L1-L8
// (dbClient.searchCandidates pada DB nyata, tanpa UI; L8 mengukur median waktu) sebelum F1-F4.
// T-034 (D-051 Task 2): grup M1-M10 (kandidat kualitas & komoditas di UI, label tipe, kontras, mode jelajah).
// T-030 (D-046, D-052): grup V1-V7 (kotak cari utama), V8-V9 (mode onPick), V10 (dialog rekam beraura di kedua mode), dan K3 cek mic-button aktif di onPick.
export const name = "search_scenario";

const HARNESS = "index.html";
const GITHUB_API = "https://api.github.com/";
const DB_PATH = "/data/master-komoditas.sqlite";
const CACHE = "spkrt-data-v1";
const RELEASE_MS = 500;

function installBrowserUtils() {
  const ctx = new OffscreenCanvas(1, 1).getContext("2d");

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

  const luminance = ([r, g, b]) =>
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  const contrastRatio = (fgCss, bgCss) => {
    const l1 = luminance(toRgb(fgCss));
    const l2 = luminance(toRgb(bgCss));
    const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
    return (hi + 0.05) / (lo + 0.05);
  };

  // Warna opaque bila hasil gambar di atas hitam dan di atas putih identik (T-012, H2).
  const isOpaque = (css) => {
    const px = (base) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data].join(",");
    };
    return px("#000000") === px("#ffffff");
  };

  const resetStorage = async (cacheNames) => {
    const root = await navigator.storage.getDirectory();
    try {
      await root.removeEntry("spkrt-sahpool", { recursive: true });
    } catch (error) {
      if (error?.name !== "NotFoundError") throw error;
    }
    for (const n of cacheNames) await caches.delete(n);
  };

  window.__u = {
    toRgb,
    luminance,
    contrastRatio,
    isOpaque,
    resetStorage,
    failDb: false,
    fetchImpl: (url, init) => {
      if (window.__u.failDb && String(url).includes("/data/master-komoditas.sqlite")) {
        return Promise.reject(new TypeError("Simulasi unduhan DB gagal"));
      }
      return fetch(url, init);
    },
  };
}

// Ukuran jejak kategori (T-074): dipakai BT1 dan BT2.
async function measureTrail() {
  // Tunggu dua frame agar layout dan callback ResizeObserver selesai.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const nav = document.querySelector('[data-role="breadcrumbs"]');
  const ol = nav?.querySelector("ol");
  const o = ol?.getBoundingClientRect();
  const mids = [...(ol?.querySelectorAll(":scope > li") ?? [])].map((li) => {
    const r = li.getBoundingClientRect();
    return r.top + r.height / 2;
  });
  const sizes = [...(nav?.querySelectorAll("button") ?? [])].flatMap((b) => {
    const r = b.getBoundingClientRect();
    return [r.width, r.height];
  });
  const root = nav?.querySelector('[data-role="crumb-root"]');
  const cur = nav?.querySelector('[data-role="crumb-current"]');
  const span = cur?.querySelector("span");
  const c = cur?.getBoundingClientRect();
  const doc = document.documentElement;
  return {
    olHeight: o?.height ?? -1,
    scrollLeft: ol ? Math.round(ol.scrollLeft) : -1,
    scrollMax: ol ? ol.scrollWidth - ol.clientWidth : -1,
    oneRow:
      mids.length > 0 &&
      o.height <= 48 &&
      Math.max(...mids) - Math.min(...mids) <= 2 &&
      doc.scrollWidth <= doc.clientWidth,
    minButton: Math.round(Math.min(...sizes)),
    rootSvg: Boolean(root?.querySelector("svg")),
    rootLabel: root?.getAttribute("aria-label") ?? null,
    crumbs: [...(nav?.querySelectorAll('[data-role="crumb"]') ?? [])].map((el) => el.textContent.trim()),
    currentText: cur?.textContent?.trim() ?? "",
    ariaCurrent: cur?.getAttribute("aria-current") ?? null,
    expanded: cur?.getAttribute("aria-expanded") ?? null,
    currentVisible: Boolean(o && c) && c.left >= o.left - 1 && c.right <= o.right + 1,
    whiteSpace: span ? getComputedStyle(span).whiteSpace : null,
    truncated: span ? span.scrollWidth > span.clientWidth + 1 : null,
  };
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

  const allowedAborted = new Set([`${baseUrl}${DB_PATH}`]);
  const ignored = { aborted: 0 };
  const unexpected = [];

  page.on("requestfailed", (r) => {
    const err = r.failure()?.errorText ?? "";
    if (err === "net::ERR_ABORTED" && allowedAborted.has(r.url())) ignored.aborted++;
    else unexpected.push(`requestfailed: ${r.url()} ${err}`.trim());
  });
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

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "dark" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
  await context.route(`${GITHUB_API}**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ tag_name: "v1" }),
    }),
  );

  await page.addInitScript(() => {
    if (!sessionStorage.getItem("__seededSearchTheme")) {
      sessionStorage.setItem("__seededSearchTheme", "1");
      localStorage.setItem("spkrt-theme", "light");
    }
    const instances = [];
    class FakeSpeechRecognition {
      constructor() {
        this.lang = "";
        this.interimResults = false;
        this.continuous = true;
        this.started = false;
        this.stopped = false;
        this.aborted = false;
        this.onresult = null;
        this.onerror = null;
        this.onend = null;
        instances.push(this);
      }
      start() {
        this.started = true;
      }
      stop() {
        this.stopped = true;
      }
      abort() {
        this.aborted = true;
      }
    }
    window.SpeechRecognition = FakeSpeechRecognition;
    window.__voiceMock = {
      FakeSpeechRecognition,
      instances,
      emitResult(index, transcript, isFinal) {
        const rec = instances[index];
        const item = [{ transcript }];
        item.isFinal = isFinal;
        rec?.onresult?.({ results: [item] });
      },
      emitError(index, code) {
        instances[index]?.onerror?.({ error: code });
      },
      emitEnd(index) {
        instances[index]?.onend?.();
      },
    };
  });

  await page.goto(`${baseUrl}/${HARNESS}`, { waitUntil: "load", timeout });
  await page.waitForFunction(() => window.__ready === true, null, { timeout });
  await page.evaluate(installBrowserUtils);

  // ---------- P1: muat awal ----------
  log.push("--- sesi P1 ---");
  await page.evaluate(() => window.__search?.stop?.());
  await page.waitForTimeout(RELEASE_MS);
  await page.evaluate(async (cacheName) => {
    await window.__u.resetStorage([cacheName]);
    window.__search.start();
  }, CACHE);
  await page.waitForFunction(
    () => document.querySelectorAll('[data-role="hierarchy-row"]').length === 12,
    null,
    { timeout },
  );

  await group("A", [
    "A1 html mode terang tanpa class .dark",
    'A2 meta[name="color-scheme"] = light',
    "A3 color-scheme terhitung = light saat media dark",
    "A4 latar body luminans >= 0,8",
    "A5 tepat 12 hierarchy-row",
    "A6 0 elemen .card di #panel-cari",
    "A7 scan-button: ikon kamera termuat, aria-disabled, tanpa teks terlihat, >= 44 px, keterangan tersembunyi",
    "A8 tinggi tiap hierarchy-row >= 44 px",
    "A9 kontras row-code pertama >= 4,5",
    "A10 mode gelap (.dark): luminans body < 0,2 dan kontras row-code pertama >= 4,5",
  ], async () => {
    // Beri waktu gambar ikon kamera termuat (race pada A7); bila elemen tak ada atau tak
    // kunjung selesai, lanjut agar cek tetap tercatat (pola yang sama dengan I2).
    await page
      .waitForFunction(
        () => {
          const img = document.querySelector('[data-role="scan-button"] img');
          return !img || img.complete;
        },
        null,
        { timeout: 5000 }, // sama dengan ACT_MS; ACT_MS baru dideklarasikan setelah grup A
      )
      .catch(() => {});
    const r = await page.evaluate(() => {
      const html = document.documentElement;
      const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute("content");
      const computedScheme = getComputedStyle(html).colorScheme;
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const bodyLum = window.__u.luminance(window.__u.toRgb(bodyBg));
      const rows = [...document.querySelectorAll('[data-role="hierarchy-row"]')];
      const cards = document.querySelectorAll('#panel-cari .card, #panel-cari [data-slot="card"]').length;
      const scan = document.querySelector('[data-role="scan-button"]');
      const scanImg = scan?.querySelector("img") ?? null;
      const scanRect = scan?.getBoundingClientRect();
      const scanHint = document.querySelector('[data-role="scan-hint"]');
      const scanHintHidden =
        !scanHint ||
        scanHint.textContent.trim() === "" ||
        scanHint.getBoundingClientRect().height === 0;
      const minHeight = rows.reduce((m, el) => Math.min(m, el.getBoundingClientRect().height), Infinity);
      const firstCode = document.querySelector('[data-role="row-code"]');
      const codeColor = firstCode ? getComputedStyle(firstCode).color : "";
      const codeContrast = firstCode ? window.__u.contrastRatio(codeColor, bodyBg) : 0;
      const wasDark = html.classList.contains("dark");
      html.classList.add("dark");
      const darkBg = getComputedStyle(document.body).backgroundColor;
      const darkLum = window.__u.luminance(window.__u.toRgb(darkBg));
      const darkCodeColor = firstCode ? getComputedStyle(firstCode).color : "";
      const darkContrast = firstCode ? window.__u.contrastRatio(darkCodeColor, darkBg) : 0;
      html.classList.toggle("dark", wasDark);
      return {
        hasDark: wasDark,
        meta,
        computedScheme,
        bodyLum,
        rowCount: rows.length,
        cards,
        scanExists: Boolean(scan),
        scanAriaDisabled: scan?.getAttribute("aria-disabled") ?? null,
        scanDisabled: Boolean(scan?.disabled),
        scanText: scan?.textContent?.trim() ?? "",
        scanW: scanRect?.width ?? 0,
        scanH: scanRect?.height ?? 0,
        imgExists: Boolean(scanImg),
        imgAlt: scanImg?.getAttribute("alt") ?? null,
        imgWidthAttr: scanImg?.getAttribute("width") ?? null,
        imgHeightAttr: scanImg?.getAttribute("height") ?? null,
        imgLoaded: Boolean(scanImg?.complete) && (scanImg?.naturalWidth ?? 0) > 0,
        scanHintHidden,
        minHeight,
        codeContrast,
        codeColor,
        darkLum,
        darkContrast,
        darkCodeColor,
      };
    });
    return [
      [!r.hasDark, `hasDark=${r.hasDark}`],
      [r.meta === "light", String(r.meta)],
      [r.computedScheme === "light", r.computedScheme],
      [r.bodyLum >= 0.8, `lum=${r.bodyLum.toFixed(3)}`],
      [r.rowCount === 12, `count=${r.rowCount}`],
      [r.cards === 0, `cards=${r.cards}`],
      [
        r.scanExists &&
          r.scanAriaDisabled === "true" &&
          r.scanDisabled === false &&
          r.scanText === "" &&
          r.scanW >= 44 &&
          r.scanH >= 44 &&
          r.imgExists &&
          r.imgAlt === "" &&
          r.imgWidthAttr === "24" &&
          r.imgHeightAttr === "24" &&
          r.imgLoaded &&
          r.scanHintHidden,
        `ada=${r.scanExists} aria-disabled=${r.scanAriaDisabled} disabled=${r.scanDisabled} teks="${r.scanText}" ukuran=${r.scanW.toFixed(1)}x${r.scanH.toFixed(1)}px img=${r.imgExists} alt=${JSON.stringify(r.imgAlt)} w=${r.imgWidthAttr} h=${r.imgHeightAttr} termuat=${r.imgLoaded} keteranganTersembunyi=${r.scanHintHidden}`,
      ],
      [r.minHeight >= 44, `minHeight=${r.minHeight.toFixed(1)}px`],
      [r.codeContrast >= 4.5, `ratio=${r.codeContrast.toFixed(2)} color=${r.codeColor}`],
      [r.darkLum < 0.2 && r.darkContrast >= 4.5, `lum=${r.darkLum.toFixed(3)} ratio=${r.darkContrast.toFixed(2)} color=${r.darkCodeColor}`],
    ];
  });

  // ---------- H1-H8: ikon Scan Kamera & keterangan "segera hadir" (T-012, D-022) ----------
  // Semua aksi locator dan tunggu di grup ini memakai timeout pendek (5000 ms), bukan timeout runner,
  // agar fase merah tidak menggantung. Klik locator memakai force: Playwright memperlakukan
  // aria-disabled="true" sebagai tidak aktif dan menunggu tanpa batas; tombol memang sengaja
  // aria-disabled (bukan disabled) agar tetap bisa difokus dan disentuh.
  const ACT_MS = 5000;
  const HINT_GONE_MS = 4000;
  const hintIsHidden = () => {
    const h = document.querySelector('[data-role="scan-hint"]');
    return !h || h.textContent.trim() === "" || h.getBoundingClientRect().height === 0;
  };
  const hintIsVisible = () => {
    const h = document.querySelector('[data-role="scan-hint"]');
    return Boolean(h) && h.textContent.trim() !== "" && h.getBoundingClientRect().height > 0;
  };
  const browseRestored = () =>
    document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
    document.querySelectorAll('[data-role="komoditas-row"]').length === 0;
  const scanBtn = page.locator('[data-role="scan-button"]');
  const scanInput = page.locator('[data-role="search-input"]');

  await group("H1-H5", [
    "H1 klik scan-button (sinkron): scan-hint terlihat & berteks segera hadir",
    "H2 kontras teks scan-hint terhadap latarnya >= 4,5 & latar opaque",
    "H3 kueri tetap kosong, 12 hierarchy-row, baris pertama tidak bergeser (<= 0,5 px)",
    "H4 390 px: tanpa scroll horizontal, padding kanan input >= 44, tombol di dalam input, keterangan di dalam viewport",
    "H5 klik kedua langsung: tepat 1 elemen scan-hint",
  ], async () => {
    const r = await page.evaluate(() => {
      const firstRow = document.querySelector('[data-role="hierarchy-row"]');
      const topBefore = firstRow.getBoundingClientRect().top;
      const btn = document.querySelector('[data-role="scan-button"]');
      btn.click();
      const hint = document.querySelector('[data-role="scan-hint"]');
      const hintRect = hint?.getBoundingClientRect();
      const hintText = hint?.textContent?.trim() ?? "";
      const hintVisible = Boolean(hint) && hintText !== "" && Boolean(hintRect) && hintRect.height > 0;
      const style = hint ? getComputedStyle(hint) : null;
      const ratio = style ? window.__u.contrastRatio(style.color, style.backgroundColor) : 0;
      const opaque = style ? window.__u.isOpaque(style.backgroundColor) : false;
      const input = document.querySelector('[data-role="search-input"]');
      const inputRect = input.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const rowsAfter = document.querySelectorAll('[data-role="hierarchy-row"]');
      const topAfter = rowsAfter[0]?.getBoundingClientRect().top ?? NaN;
      const root = document.documentElement;
      const padRight = parseFloat(getComputedStyle(input).paddingRight);
      const inside =
        btnRect.left >= inputRect.left - 0.5 &&
        btnRect.right <= inputRect.right + 0.5 &&
        btnRect.top >= inputRect.top - 0.5 &&
        btnRect.bottom <= inputRect.bottom + 0.5;
      const hintInViewport = Boolean(hintRect) && hintRect.left >= 0 && hintRect.right <= root.clientWidth;
      const measured = {
        hintVisible,
        hintText,
        ratio,
        opaque,
        queryValue: input.value,
        rowCount: rowsAfter.length,
        topDelta: Math.abs(topAfter - topBefore),
        scrollWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        padRight,
        inside,
        hintInViewport,
      };
      btn.click();
      measured.hintCountAfterSecond = document.querySelectorAll('[data-role="scan-hint"]').length;
      return measured;
    });
    return [
      [r.hintVisible && r.hintText.includes("segera hadir"), `visible=${r.hintVisible} teks="${r.hintText}"`],
      [r.hintVisible && r.opaque && r.ratio >= 4.5, `ratio=${r.ratio.toFixed(2)} opaque=${r.opaque}`],
      [
        r.hintVisible && r.queryValue === "" && r.rowCount === 12 && r.topDelta <= 0.5,
        `keteranganTerlihat=${r.hintVisible} query="${r.queryValue}" rows=${r.rowCount} geserTop=${Number.isNaN(r.topDelta) ? "NaN" : r.topDelta.toFixed(2)}px`,
      ],
      [
        r.scrollWidth <= r.clientWidth && r.padRight >= 44 && r.inside && r.hintInViewport,
        `scrollW=${r.scrollWidth} clientW=${r.clientWidth} padKanan=${r.padRight}px tombolDiDalam=${r.inside} keteranganDiViewport=${r.hintInViewport}`,
      ],
      [r.hintCountAfterSecond === 1, `jumlah scan-hint=${r.hintCountAfterSecond}`],
    ];
  });

  await group("H6", ["H6 mengetik menyembunyikan keterangan seketika; kosongkan kembali ke mode jelajah"], async () => {
    await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS });
    await scanBtn.click({ force: true, timeout: ACT_MS });
    await page.waitForFunction(hintIsVisible, null, { timeout: ACT_MS });
    await scanInput.fill("b", { timeout: ACT_MS });
    const hiddenNow = await page.evaluate(hintIsHidden);
    await scanInput.fill("", { timeout: ACT_MS });
    await page.waitForFunction(browseRestored, null, { timeout });
    return [[hiddenNow, `tersembunyiSeketikaSaatMengetik=${hiddenNow}`]];
  });

  await group("H7", ["H7 keterangan terlihat sesudah klik lalu hilang sendiri dalam <= 4000 ms"], async () => {
    await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS });
    await scanBtn.click({ force: true, timeout: ACT_MS });
    await page.waitForFunction(hintIsVisible, null, { timeout: ACT_MS });
    const startedAt = Date.now();
    await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS });
    const elapsed = Date.now() - startedAt;
    return [[true, `hilangSetelah~${elapsed}ms`]];
  });

  await group("H8", ["H8 fokus keyboard + Enter pada scan-button memunculkan keterangan, lalu hilang"], async () => {
    await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS });
    await scanBtn.focus({ timeout: ACT_MS });
    await page.keyboard.press("Enter");
    await page.waitForFunction(hintIsVisible, null, { timeout: ACT_MS });
    await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS });
    return [[true, "Enter memunculkan keterangan lalu hilang"]];
  });

  // Pastikan mode jelajah utuh dan keterangan hilang sebelum grup B (B1 mengklik baris pertama).
  await scanInput.fill("", { timeout: ACT_MS }).catch(() => {});
  await page.waitForFunction(browseRestored, null, { timeout });
  await page.waitForFunction(hintIsHidden, null, { timeout: HINT_GONE_MS }).catch(() => {});

  // Pastikan DB terbuka sebelum jelajah ke KELAS dan pencarian.
  await page.waitForFunction(() => window.__search.dbClient?.isReady() === true, null, { timeout });

  // ---------- B1-B3: drill-down hierarki ----------
  await group("B1", ["breadcrumbs ada & jumlah anak cocok hierarchy.json"], async () => {
    const expectedChildren = await page.evaluate(async () => {
      const doc = await (await fetch("/data/hierarchy.json")).json();
      const first = document.querySelector('[data-role="hierarchy-row"]');
      const kode = first.dataset.kode;
      const node = doc.items.find((n) => n.kode === kode);
      return node?.children?.length ?? -1;
    });
    await page.locator('[data-role="hierarchy-row"]').first().click({ timeout: ACT_MS });
    await page.waitForSelector('[data-role="breadcrumbs"]', { timeout });
    const actualCount = await page.locator('[data-role="hierarchy-row"]').count();
    return [[actualCount === expectedChildren && actualCount > 0, `actual=${actualCount} expected=${expectedChildren}`]];
  });

  await group("B2", ["turun ke SUBKELOMPOK lalu KELAS: jumlah komoditas cocok DB"], async () => {
    await page.locator('[data-role="hierarchy-row"]').first().click();
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="hierarchy-row"]').length > 0,
      null,
      { timeout },
    );
    const kodeKelas = await page.locator('[data-role="hierarchy-row"]').first().getAttribute("data-kode");
    await page.locator('[data-role="hierarchy-row"]').first().click();
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="komoditas-row"]').length > 0,
      null,
      { timeout },
    );
    const { uiCount, dbCount } = await page.evaluate(async (kl) => {
      const uiCount = document.querySelectorAll('[data-role="komoditas-row"]').length;
      const dbCount = (await window.__search.dbClient.listByKelas(kl)).length;
      return { uiCount, dbCount };
    }, kodeKelas);
    return [[uiCount === dbCount && uiCount >= 1, `kode=${kodeKelas} ui=${uiCount} db=${dbCount}`]];
  });

  // ---------- BT1: breadcrumb satu baris di 390 px & 320 px (T-074, D-085) ----------
  await group("BT1", [
    "BT1 390 & 320 px: satu baris, tombol >= 44 px, akar ikon, leluhur kode saja, nama utuh tetap satu baris, klik leluhur mereset bentang",
  ], async () => {
    const current = page.locator('[data-role="crumb-current"]');
    const states = [];
    let ok = true;
    try {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await page.evaluate(measureTrail);
        const collapsed =
          m.oneRow &&
          m.minButton >= 44 &&
          m.rootSvg &&
          m.rootLabel === "Semua kelompok" &&
          JSON.stringify(m.crumbs) === JSON.stringify(["01", "011"]) &&
          m.currentText.includes("0111") &&
          m.ariaCurrent === "page" &&
          m.expanded === "false" &&
          m.currentVisible;
        await current.click({ timeout: ACT_MS });
        const x = await page.evaluate(measureTrail);
        const expanded =
          x.expanded === "true" &&
          x.currentText.includes("SEREAL DAN PRODUK SEREAL") &&
          x.whiteSpace === "nowrap" &&
          !x.truncated &&
          x.oneRow;
        await page.locator('[data-role="crumb"]').nth(1).click({ timeout: ACT_MS });
        await page.waitForFunction(
          () => document.querySelector('[data-role="crumb-current"]')?.textContent?.startsWith("011 "),
          null,
          { timeout: ACT_MS },
        );
        const up = await page.evaluate(measureTrail);
        const reset = up.expanded === "false" && up.oneRow;
        await page.locator('[data-role="hierarchy-row"]').first().click({ timeout: ACT_MS });
        await page.waitForFunction(
          () => document.querySelectorAll('[data-role="komoditas-row"]').length > 0,
          null,
          { timeout },
        );
        ok = ok && collapsed && expanded && reset;
        states.push({ width, collapsed, expanded, reset, m, x });
      }
    } finally {
      await page.setViewportSize({ width: 390, height: 844 });
    }
    return [[ok, JSON.stringify(states)]];
  });

  await group("B3", ["klik crumb-root: 12 hierarchy-row, 0 komoditas-row"], async () => {
    await page.locator('[data-role="crumb-root"]').click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
        document.querySelectorAll('[data-role="komoditas-row"]').length === 0,
      null,
      { timeout },
    );
    const h = await page.locator('[data-role="hierarchy-row"]').count();
    const k = await page.locator('[data-role="komoditas-row"]').count();
    return [[h === 12 && k === 0, `hierarchy=${h} komoditas=${k}`]];
  });

  // ---------- C1-C8: pencarian, sorotan, penggabungan kualitas ----------
  const searchInput = page.locator('[data-role="search-input"]');
  await searchInput.fill("beras");
  await page.waitForFunction(
    () => document.querySelectorAll('[data-role="komoditas-row"]').length >= 1,
    null,
    { timeout },
  );

  await group("C1-C4", [
    'C1 ketik "beras": >= 1 komoditas-row, 0 hierarchy-row',
    'C2 >= 1 match & semua berteks "beras"',
    "C3 tiap komoditas-row punya 2 page-line & teks badge sah",
    "C4 kontras komoditas-code pertama >= 4,5",
  ], async () => {
    const r = await page.evaluate(() => {
      const allowedBadges = new Set(["Pasti", "Rentang Kelas", "Rentang Kategori", "Tidak tercetak"]);
      const komRows = [...document.querySelectorAll('[data-role="komoditas-row"]')];
      const hierCount = document.querySelectorAll('[data-role="hierarchy-row"]').length;
      const matches = [...document.querySelectorAll('[data-role="match"]')].map((m) =>
        m.textContent.toLowerCase(),
      );
      const validLines = komRows.every((row) => {
        const lines = [...row.querySelectorAll('[data-role="page-line"]')];
        const badges = [...row.querySelectorAll('[data-role="badge"]')];
        return (
          lines.length === 2 &&
          badges.length === 2 &&
          badges.every((b) => allowedBadges.has(b.textContent.trim()))
        );
      });
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const firstCode = document.querySelector('[data-role="komoditas-code"]');
      const codeContrast = firstCode
        ? window.__u.contrastRatio(getComputedStyle(firstCode).color, bodyBg)
        : 0;
      return {
        komCount: komRows.length,
        hierCount,
        matches,
        validLines,
        codeContrast,
      };
    });
    return [
      [r.komCount >= 1 && r.hierCount === 0, `kom=${r.komCount} hier=${r.hierCount}`],
      [r.matches.length >= 1 && r.matches.every((m) => m === "beras"), `matches=${r.matches.length}`],
      [r.validLines, `rows=${r.komCount}`],
      [r.codeContrast >= 4.5, `ratio=${r.codeContrast.toFixed(2)}`],
    ];
  });

  // Pilih kueri kualitas secara dinamis dari DB nyata (T-034: dari hasil searchCandidates("beras")).
  const kualTarget = await page.evaluate(async () => {
    const found = await window.__search.dbClient.searchCandidates("beras");
    const kualIds = new Set(found.kualitas.map((q) => q.komoditas_id));
    const target = found.komoditas.find((k) => kualIds.has(k.id));
    return target ? { query: "beras", kodeKom: target.kode_kom } : null;
  });

  if (!kualTarget) throw new Error("Tidak menemukan komoditas uji kualitas dari search('beras')");
  log.push(`  dinamis C5: query="${kualTarget.query}" kode_kom=${kualTarget.kodeKom}`);

  await searchInput.fill(kualTarget.query);
  await page.waitForFunction(
    (kode) =>
      Boolean(document.querySelector(`[data-role="komoditas-row"][data-kode-kom="${kode}"] [data-role="kualitas-note"]`)),
    kualTarget.kodeKom,
    { timeout },
  );

  await group("C5-C6", [
    'C5 baris komoditas induk memuat kualitas-note berawalan "Cocok di kualitas:"',
    "C6 kontras kualitas-note >= 4,5",
  ], async () => {
    const r = await page.evaluate((kode) => {
      const note = document.querySelector(
        `[data-role="komoditas-row"][data-kode-kom="${kode}"] [data-role="kualitas-note"]`,
      );
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const ratio = note ? window.__u.contrastRatio(getComputedStyle(note).color, bodyBg) : 0;
      return { text: note?.textContent ?? "", ratio };
    }, kualTarget.kodeKom);
    return [
      [r.text.startsWith("Cocok di kualitas:"), r.text],
      [r.ratio >= 4.5, `ratio=${r.ratio.toFixed(2)}`],
    ];
  });

  await group("C7", ['ketik "zzzqqq": empty memuat "Tidak ada hasil" & 0 komoditas-row'], async () => {
    await searchInput.fill("zzzqqq");
    await page.waitForSelector('[data-role="empty"]', { timeout });
    const text = await page.locator('[data-role="empty"]').textContent();
    const count = await page.locator('[data-role="komoditas-row"]').count();
    return [[Boolean(text?.includes("Tidak ada hasil")) && count === 0, `${text} count=${count}`]];
  });

  await group("C8", ["kosongkan kotak cari: 12 hierarchy-row kembali & 0 komoditas-row"], async () => {
    await searchInput.fill("");
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
        document.querySelectorAll('[data-role="komoditas-row"]').length === 0,
      null,
      { timeout },
    );
    const h = await page.locator('[data-role="hierarchy-row"]').count();
    const k = await page.locator('[data-role="komoditas-row"]').count();
    return [[h === 12 && k === 0, `hierarchy=${h} komoditas=${k}`]];
  });

  // ---------- D1-D8: modal variasi kualitas, salin, toast, tutup ----------
  await searchInput.fill(kualTarget.query);
  const targetRow = page.locator(`[data-role="komoditas-row"][data-kode-kom="${kualTarget.kodeKom}"]`);
  await targetRow.waitFor({ state: "visible", timeout });
  await targetRow.click();
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('[data-role="kualitas-modal"]')?.hasAttribute("data-open")) &&
      document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]').length > 0,
    null,
    { timeout },
  );

  await group("D1-D2", [
    "D1 kualitas-modal terbuka (Sheet data-open)",
    "D2 kualitas-modal berupa Sheet bawah (data-side=bottom)",
  ], async () => {
    const r = await page.evaluate(() => {
      const dlg = document.querySelector('[data-role="kualitas-modal"]');
      return {
        open: Boolean(dlg?.hasAttribute("data-open") && !dlg?.hasAttribute("data-closed")),
        hasBottom: dlg?.getAttribute("data-side") === "bottom",
      };
    });
    return [
      [r.open, String(r.open)],
      [r.hasBottom, String(r.hasBottom)],
    ];
  });

  // ---------- I1-I4: ikon lup pada kotak filter variasi (T-013, D-023) ----------
  await group("I1-I4", [
    "I1 kualitas-filter terlihat & tinggi >= 44 px",
    "I2 ikon lup termuat, di dalam kotak filter, dan terlukis di atas input (fokus & tidak fokus)",
    "I3 sentuh ikon memfokuskan kotak filter; ikon tidak fokusabel",
    "I4 padding kiri >= 44, ikon di dalam input, tanpa scroll horizontal, placeholder & aria-label tetap",
  ], async () => {
    // Beri waktu gambar ikon termuat; bila elemen tak ada, langsung lanjut agar tiap cek tercatat.
    await page.waitForFunction(
      () => {
        const img = document.querySelector('[data-role="kualitas-filter-icon"] img');
        return !img || img.complete;
      },
      null,
      { timeout: ACT_MS },
    );
    // Sheet bawah masih meluncur naik sesaat sesudah dibuka; ukur setelah diam, kalau
    // tidak pusat ikon bisa berada di luar viewport (elementFromPoint = null).
    await page.waitForFunction(
      () => {
        const box = document.querySelector('[data-role="kualitas-modal"]');
        return Boolean(box) && box.getAnimations().length === 0 && box.getBoundingClientRect().bottom <= window.innerHeight + 0.5;
      },
      null,
      { timeout: ACT_MS },
    );
    const r = await page.evaluate(() => {
      const input = document.querySelector('[data-role="kualitas-filter"]');
      const icon = document.querySelector('[data-role="kualitas-filter-icon"]');
      const img = icon?.querySelector("img") ?? null;
      const box = document.querySelector('[data-role="kualitas-modal"]');
      const inputRect = input?.getBoundingClientRect();
      const iconRect = icon?.getBoundingClientRect();
      const cx = iconRect ? iconRect.left + iconRect.width / 2 : null;
      const cy = iconRect ? iconRect.top + iconRect.height / 2 : null;
      // Bukti ikon TERLUKIS di atas input (bukan sekadar termuat): pembungkus ikon memakai
      // pointer-events-none, jadi elementFromPoint biasa selalu mengembalikan input. Buka sementara
      // pointer-events agar hit-test mengikuti urutan lukis, lalu kembalikan nilai inline semula.
      const closeBtn = document.querySelector('[data-role="close-modal"]');
      const iconOnTop = () => {
        if (!icon || cx === null) return false;
        const prev = icon.style.pointerEvents;
        icon.style.pointerEvents = "auto";
        const hit = document.elementFromPoint(cx, cy);
        icon.style.pointerEvents = prev;
        return hit !== null && icon.contains(hit);
      };
      closeBtn?.focus();
      const paintUnfocused = iconOnTop();
      input?.focus();
      const paintFocused = iconOnTop();
      // showModal() sudah memfokuskan kotak filter; pindahkan fokus agar klik I3 tidak lulus hampa.
      closeBtn?.focus();
      return {
        paintUnfocused,
        paintFocused,
        width: inputRect?.width ?? 0,
        height: inputRect?.height ?? 0,
        imgExists: Boolean(img),
        imgAlt: img?.getAttribute("alt") ?? null,
        imgWidthAttr: img?.getAttribute("width") ?? null,
        imgHeightAttr: img?.getAttribute("height") ?? null,
        imgLoaded: Boolean(img?.complete) && (img?.naturalWidth ?? 0) > 0,
        cx,
        cy,
        hitRole: cx === null ? null : (document.elementFromPoint(cx, cy)?.dataset.role ?? null),
        hitTag:
          cx === null
            ? null
            : `${document.elementFromPoint(cx, cy)?.tagName}.${document.elementFromPoint(cx, cy)?.className}`,
        viewportH: window.innerHeight,
        focusedBefore: document.activeElement?.dataset.role ?? null,
        iconFocusable:
          !icon || icon.hasAttribute("tabindex") || Boolean(icon.querySelector("button, a, [tabindex]")),
        padLeft: input ? parseFloat(getComputedStyle(input).paddingLeft) : 0,
        iconInside:
          Boolean(iconRect && inputRect) &&
          iconRect.left >= inputRect.left - 0.5 &&
          iconRect.right <= inputRect.right + 0.5 &&
          iconRect.top >= inputRect.top - 0.5 &&
          iconRect.bottom <= inputRect.bottom + 0.5,
        scrollWidth: box?.scrollWidth ?? 0,
        clientWidth: box?.clientWidth ?? 0,
        placeholder: input?.getAttribute("placeholder") ?? null,
        ariaLabel: input?.getAttribute("aria-label") ?? null,
      };
    });
    let focusedAfter = null;
    if (r.cx !== null) {
      await page.mouse.click(r.cx, r.cy);
      focusedAfter = await page.evaluate(() => document.activeElement?.dataset.role ?? null);
    }
    log.push(`  ukuran filter: tinggi=${r.height.toFixed(1)}px padKiri=${r.padLeft}px`);
    return [
      [r.height >= 44 && r.width > 0, `tinggi=${r.height.toFixed(1)}px lebar=${r.width.toFixed(1)}px`],
      [
        r.imgExists &&
          r.imgAlt === "" &&
          r.imgWidthAttr === "24" &&
          r.imgHeightAttr === "24" &&
          r.imgLoaded &&
          r.iconInside &&
          r.paintUnfocused &&
          r.paintFocused,
        `img=${r.imgExists} alt=${JSON.stringify(r.imgAlt)} w=${r.imgWidthAttr} h=${r.imgHeightAttr} termuat=${r.imgLoaded} diDalam=${r.iconInside} diAtasInput(takFokus)=${r.paintUnfocused} diAtasInput(fokus)=${r.paintFocused}`,
      ],
      [
        r.hitRole === "kualitas-filter" &&
          r.focusedBefore !== "kualitas-filter" &&
          focusedAfter === "kualitas-filter" &&
          !r.iconFocusable,
        `hit=${r.hitRole} elemen=${r.hitTag} titik=${r.cx},${r.cy} viewportH=${r.viewportH} fokusSebelum=${r.focusedBefore} fokusSesudah=${focusedAfter} fokusabel=${r.iconFocusable}`,
      ],
      [
        r.padLeft >= 44 &&
          r.iconInside &&
          r.scrollWidth <= r.clientWidth &&
          r.placeholder === "Filter variasi kualitas…" &&
          r.ariaLabel === "Filter variasi kualitas",
        `padKiri=${r.padLeft}px diDalam=${r.iconInside} scrollW=${r.scrollWidth} clientW=${r.clientWidth} placeholder="${r.placeholder}" aria="${r.ariaLabel}"`,
      ],
    ];
  });

  await group("D3-D4", [
    "D3 klik copy-code: app-toast (showAppToast) terlihat di atas sheet & memuat kode_kom",
    "D4 navigator.clipboard.readText() = kode_kom",
  ], async () => {
    await page.locator('[data-role="copy-code"]').click();
    await page.waitForFunction(() => {
      const toast = document.querySelector('[data-role="app-toast"]');
      const rect = toast?.getBoundingClientRect();
      return Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0);
    }, null, { timeout });
    const r = await page.evaluate(async () => {
      const toast = document.querySelector('[data-role="app-toast"]');
      const toaster = toast?.closest("[data-sonner-toaster]");
      const sheet = document.querySelector('[data-role="kualitas-modal"]');
      const rect = toast?.getBoundingClientRect();
      const clip = await navigator.clipboard.readText();
      const toasterZ = toaster ? Number(getComputedStyle(toaster).zIndex) || 0 : 0;
      const sheetZ = sheet ? Number(getComputedStyle(sheet).zIndex) || 0 : 0;
      const inViewport = Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight);
      return {
        visible: inViewport && toasterZ > sheetZ,
        inViewport,
        toasterZ,
        sheetZ,
        toastText: toast?.textContent ?? "",
        clip,
      };
    });
    return [
      [r.visible && r.toastText.includes(kualTarget.kodeKom), `${r.toastText} (inViewport=${r.inViewport} z=${r.toasterZ}>${r.sheetZ})`],
      [r.clip === kualTarget.kodeKom, r.clip],
    ];
  });

  await group("D5", ['writeText ditolak: toast memuat "Gagal menyalin"'], async () => {
    await page.evaluate(() => {
      const rejector = () => Promise.reject(new Error("clipboard ditolak"));
      try {
        Object.defineProperty(navigator.clipboard, "writeText", { value: rejector, configurable: true });
      } catch {
        Object.defineProperty(navigator, "clipboard", {
          value: { writeText: rejector },
          configurable: true,
        });
      }
    });
    await page.locator('[data-role="copy-code"]').click();
    await page.waitForFunction(
      () => document.querySelector('[data-role="app-toast"]')?.textContent?.includes("Gagal menyalin"),
      null,
      { timeout },
    );
    const toastText = await page.locator('[data-role="app-toast"]').textContent();
    return [[Boolean(toastText?.includes("Gagal menyalin")), toastText]];
  });

  await group("D6-D8", [
    'D6 filter "zzzqqq": kualitas-empty memuat "Tidak ada variasi yang cocok"',
    "D7 klik close-modal: sheet tertutup",
    "D8 klik backdrop (5,5): sheet tertutup",
  ], async () => {
    await page.locator('[data-role="kualitas-filter"]').fill("zzzqqq");
    await page.waitForSelector('[data-role="kualitas-empty"]', { timeout });
    const emptyText = await page.locator('[data-role="kualitas-empty"]').textContent();

    await page.locator('[data-role="close-modal"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-role="kualitas-modal"]'),
      null,
      { timeout },
    );
    const openAfterClose = await page.evaluate(() => Boolean(document.querySelector('[data-role="kualitas-modal"]')));

    await targetRow.click();
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="kualitas-modal"]')?.hasAttribute("data-open")),
      null,
      { timeout },
    );
    await page.mouse.click(5, 5);
    await page.waitForFunction(
      () => !document.querySelector('[data-role="kualitas-modal"]'),
      null,
      { timeout },
    );
    const openAfterBackdrop = await page.evaluate(() => Boolean(document.querySelector('[data-role="kualitas-modal"]')));

    return [
      [Boolean(emptyText?.includes("Tidak ada variasi yang cocok")), emptyText],
      [openAfterClose === false, `open=${openAfterClose}`],
      [openAfterBackdrop === false, `open=${openAfterBackdrop}`],
    ];
  });

  // ---------- J1-J2: kode kualitas 3 digit di modal & filter variasi (T-014, D-024) ----------
  // Data nyata: komoditas 0511003 (VITAMIN) memuat kualitas "5 CDR" dan "14 HEMAVITON" di DB.
  const readKualitasRows = () =>
    [...document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]')].map((li) => ({
      code: li.querySelector('[data-role="kualitas-kode"]')?.textContent?.trim() ?? "",
      name: li.children[1]?.textContent?.trim() ?? "",
    }));
  const vitaminRow = page.locator('[data-role="komoditas-row"][data-kode-kom="0511003"]');
  await searchInput.fill("0511003");
  await vitaminRow.waitFor({ state: "visible", timeout });
  await vitaminRow.click();
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('[data-role="kualitas-modal"]')?.hasAttribute("data-open")) &&
      document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]').length > 0,
    null,
    { timeout },
  );

  await group("J1-J2", [
    "J1 modal 0511003: semua kode kualitas 3 digit; 005 CDR dan 014 HEMAVITON ada",
    'J2 filter "005" menemukan CDR (bukan HEMAVITON); filter "14" menemukan HEMAVITON',
  ], async () => {
    const all = await page.evaluate(readKualitasRows);
    const allThree = all.length > 0 && all.every((k) => /^\d{3}$/.test(k.code));
    const hasCdr = all.some((k) => k.code === "005" && k.name === "CDR");
    const hasHema = all.some((k) => k.code === "014" && k.name === "HEMAVITON");
    log.push(`  J1 kode pertama: ${all.slice(0, 6).map((k) => `${k.code} ${k.name}`).join(" | ")} (total ${all.length})`);

    const filterBox = page.locator('[data-role="kualitas-filter"]');
    const afterFilter = async (text) => {
      await filterBox.fill(text, { timeout: ACT_MS });
      await page.waitForFunction(
        () =>
          document.querySelector('[data-role="kualitas-modal"] [data-role="kualitas-row"]') !== null ||
          document.querySelector('[data-role="kualitas-modal"] [data-role="kualitas-empty"]') !== null,
        null,
        { timeout: ACT_MS },
      );
      return page.evaluate(readKualitasRows);
    };
    const f005 = await afterFilter("005");
    const f14 = await afterFilter("14");

    return [
      [
        allThree && hasCdr && hasHema,
        `semua3digit=${allThree} 005CDR=${hasCdr} 014HEMAVITON=${hasHema} total=${all.length}`,
      ],
      [
        f005.some((k) => k.code === "005" && k.name === "CDR") &&
          !f005.some((k) => k.code === "014") &&
          f14.some((k) => k.code === "014" && k.name === "HEMAVITON"),
        `filter005=[${f005.map((k) => `${k.code} ${k.name}`).join(" | ")}] filter14AdaHEMAVITON=${f14.some((k) => k.code === "014" && k.name === "HEMAVITON")}`,
      ],
    ];
  });

  // ---------- K1: tanpa pengait, perilaku lama (T-017, D-033 butir 3f) ----------
  // Modal 0511003 masih terbuka dengan baris variasi, jadi tidak adanya pick-kualitas bermakna.
  await group("K1", [
    "K1 tanpa onScan/onPick: tidak ada pick-kualitas, Salin kode terlihat, scan-button tetap aria-disabled",
  ], async () => {
    const r = await page.evaluate(() => {
      const copy = document.querySelector('[data-role="copy-code"]');
      const scan = document.querySelector('[data-role="scan-button"]');
      return {
        rows: document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]').length,
        picks: document.querySelectorAll('[data-role="pick-kualitas"]').length,
        copyVisible: Boolean(copy) && copy.getBoundingClientRect().height > 0,
        scanAria: scan?.getAttribute("aria-disabled") ?? null,
        scanLabel: scan?.getAttribute("aria-label") ?? null,
      };
    });
    return [
      [
        r.rows > 0 &&
          r.picks === 0 &&
          r.copyVisible &&
          r.scanAria === "true" &&
          r.scanLabel === "Scan Kamera (segera hadir)",
        `barisVariasi=${r.rows} pick=${r.picks} salinKodeTerlihat=${r.copyVisible} aria-disabled=${r.scanAria} label=${JSON.stringify(r.scanLabel)}`,
      ],
    ];
  });
  await page.locator('[data-role="kualitas-filter"]').fill("", { timeout: ACT_MS }).catch(() => {});
  await page.locator('[data-role="close-modal"]').click({ timeout: ACT_MS }).catch(() => {});
  await page
    .waitForFunction(() => !document.querySelector('[data-role="kualitas-modal"]'), null, {
      timeout: ACT_MS,
    })
    .catch(() => {});

  // ---------- M1-M10: hasil cari kandidat kualitas & komoditas (T-034, D-051) ----------
  await group("M1", [
    "M1 tempe murni: baris pertama hasil-kualitas 0117171028, label Kualitas varian success, nama TEMPE | TEMPE MURNI, 2 page-line",
  ], async () => {
    await searchInput.fill("tempe murni", { timeout: ACT_MS });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="hasil-kualitas"]').length >= 1,
      null,
      { timeout },
    );
    const r = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]')];
      const first = rows[0];
      const label = first?.querySelector('[data-role="tipe-label"]');
      const code = first?.querySelector('[data-role="hasil-kode"]');
      const name = first?.querySelector("span.text-sm");
      const lines = [...(first?.querySelectorAll('[data-role="page-line"]') ?? [])];
      return {
        isKualitas: first?.dataset.role === "hasil-kualitas",
        dataKode: first?.dataset.kode ?? null,
        codeText: code?.textContent?.trim() ?? null,
        labelText: label?.textContent?.trim() ?? null,
        hasSuccess: label?.dataset.variant === "success",
        nameText: name?.textContent?.trim() ?? null,
        lineCount: lines.length,
      };
    });
    return [
      [
        r.isKualitas &&
          r.dataKode === "0117171028" &&
          r.codeText === "0117171028" &&
          r.labelText === "Kualitas" &&
          r.hasSuccess &&
          r.nameText === "TEMPE | TEMPE MURNI" &&
          r.lineCount === 2,
        JSON.stringify(r),
      ],
    ];
  });

  await group("M2-M3", [
    "M2 tempe: semua hasil-kualitas sebelum komoditas-row, komoditas 0117171 berlabel Komoditas varian warning & (+N lainnya) cocok DB",
    "M3 ketukan hasil-kualitas membuka modal komoditas induk 0117171",
  ], async () => {
    await searchInput.fill("tempe", { timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-role="hasil-kualitas"]').length >= 1 &&
        document.querySelector('[data-role="komoditas-row"][data-kode-kom="0117171"]') !== null,
      null,
      { timeout },
    );
    const m2 = await page.evaluate(async () => {
      const found = await window.__search.dbClient.searchCandidates("tempe");
      const nExpected = found.kualitas.filter((q) => q.kode_kom === "0117171").length - 1;
      const allRows = [...document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]')];
      let seenKom = false;
      let orderOk = allRows.length > 0;
      let kualCount = 0;
      let komCount = 0;
      for (const el of allRows) {
        if (el.dataset.role === "hasil-kualitas") {
          kualCount++;
          if (seenKom) orderOk = false;
        } else {
          komCount++;
          seenKom = true;
        }
      }
      const tempeKom = document.querySelector('[data-role="komoditas-row"][data-kode-kom="0117171"]');
      const label = tempeKom?.querySelector('[data-role="tipe-label"]');
      const note = tempeKom?.querySelector('[data-role="kualitas-note"]')?.textContent?.trim() ?? "";
      return {
        orderOk,
        kualCount,
        komCount,
        labelText: label?.textContent?.trim() ?? null,
        hasWarning: label?.dataset.variant === "warning",
        note,
        nExpected,
      };
    });
    const m2Ok =
      m2.orderOk &&
      m2.kualCount >= 1 &&
      m2.komCount >= 1 &&
      m2.labelText === "Komoditas" &&
      m2.hasWarning &&
      m2.note.startsWith("Cocok di kualitas:") &&
      (m2.nExpected <= 0 || m2.note.endsWith(`(+${m2.nExpected} lainnya)`));

    await page.locator('[data-role="hasil-kualitas"][data-kode^="0117171"]').first().click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="kualitas-modal"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const modalCode = await page.locator('[data-role="kualitas-modal"] [data-role="komoditas-code"]').textContent();
    await page.locator('[data-role="close-modal"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => !document.querySelector('[data-role="kualitas-modal"]'),
      null,
      { timeout: ACT_MS },
    );
    return [
      [m2Ok, JSON.stringify(m2)],
      [modalCode?.trim() === "0117171", `modalKode=${modalCode?.trim()}`],
    ];
  });

  await group("M4", ["M4 vitamin cdr: tepat 1 hasil-kualitas 0511003005 dan 0 komoditas-row"], async () => {
    await searchInput.fill("vitamin cdr", { timeout: ACT_MS });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="hasil-kualitas"][data-kode="0511003005"]').length === 1,
      null,
      { timeout },
    );
    const kual = await page.locator('[data-role="hasil-kualitas"]').count();
    const kode = await page.locator('[data-role="hasil-kualitas"]').first().getAttribute("data-kode");
    const kom = await page.locator('[data-role="komoditas-row"]').count();
    return [[kual === 1 && kode === "0511003005" && kom === 0, `kual=${kual} kode=${kode} kom=${kom}`]];
  });

  await group("M5-M6", [
    "M5 kontras tipe-label Kualitas dan Komoditas >= 4,5 di mode terang dan gelap",
    "M6 390 px: tanpa scroll horizontal & tinggi tiap baris >= 44 px",
  ], async () => {
    await searchInput.fill("tempe", { timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        document.querySelector('[data-role="hasil-kualitas"] [data-role="tipe-label"]') !== null &&
        document.querySelector('[data-role="komoditas-row"] [data-role="tipe-label"]') !== null,
      null,
      { timeout },
    );
    const r = await page.evaluate(() => {
      const html = document.documentElement;
      const wasDark = html.classList.contains("dark");
      const ratioOf = (el) => {
        const s = getComputedStyle(el);
        return window.__u.contrastRatio(s.color, s.backgroundColor);
      };
      const kualitasLabel = document.querySelector('[data-role="hasil-kualitas"] [data-role="tipe-label"]');
      const komoditasLabel = document.querySelector('[data-role="komoditas-row"] [data-role="tipe-label"]');
      const ratios = {};
      try {
        for (const theme of ["light", "dark"]) {
          html.classList.toggle("dark", theme === "dark");
          ratios[theme] = {
            kualitas: ratioOf(kualitasLabel),
            komoditas: ratioOf(komoditasLabel),
          };
        }
      } finally {
        html.classList.toggle("dark", wasDark);
      }
      const rows = [...document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]')];
      const minHeight = rows.reduce((m, el) => Math.min(m, el.getBoundingClientRect().height), Infinity);
      return {
        ratios,
        noHScroll: document.documentElement.scrollWidth <= window.innerWidth,
        minHeight,
        count: rows.length,
      };
    });
    const contrastOk = Object.values(r.ratios).every((t) => t.kualitas >= 4.5 && t.komoditas >= 4.5);
    return [
      [contrastOk, JSON.stringify(r.ratios)],
      [r.noHScroll && r.count > 0 && Math.round(r.minHeight) >= 44, `noHScroll=${r.noHScroll} minH=${r.minHeight.toFixed(1)}px count=${r.count}`],
    ];
  });

  await group("M7-M10", [
    'M7 "a": baris hasil <= 500 dan truncated-note tampil',
    "M8 mode jelajah KELAS: komoditas-row ada dan tipe-label tidak ada",
    'M9 "0117171": 0 hasil-kualitas dan 1 komoditas-row 0117171',
    'M10 "zzzqqq": empty memuat "Tidak ada hasil"',
  ], async () => {
    await searchInput.fill("a", { timeout: ACT_MS });
    await page.waitForSelector('[data-role="truncated-note"]', { timeout });
    const m7 = await page.evaluate(() => ({
      rows: document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]').length,
      note: document.querySelector('[data-role="truncated-note"]')?.textContent?.trim() ?? "",
    }));

    await searchInput.fill("", { timeout: ACT_MS });
    await page.waitForFunction(browseRestored, null, { timeout });
    await page.locator('[data-role="hierarchy-row"]').first().click({ timeout: ACT_MS });
    await page.waitForSelector('[data-role="breadcrumbs"]', { timeout });
    await page.locator('[data-role="hierarchy-row"]').first().click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="hierarchy-row"]').length > 0,
      null,
      { timeout },
    );
    await page.locator('[data-role="hierarchy-row"]').first().click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="komoditas-row"]').length > 0,
      null,
      { timeout },
    );
    const m8 = await page.evaluate(() => ({
      komCount: document.querySelectorAll('[data-role="komoditas-row"]').length,
      tipeCount: document.querySelectorAll('[data-role="tipe-label"]').length,
    }));
    await page.locator('[data-role="crumb-root"]').click({ timeout: ACT_MS });
    await page.waitForFunction(browseRestored, null, { timeout });

    await searchInput.fill("0117171", { timeout: ACT_MS });
    await page.waitForFunction(
      () => document.querySelector('[data-role="komoditas-row"][data-kode-kom="0117171"]') !== null,
      null,
      { timeout },
    );
    const m9 = await page.evaluate(() => ({
      kualCount: document.querySelectorAll('[data-role="hasil-kualitas"]').length,
      komCount: document.querySelectorAll('[data-role="komoditas-row"]').length,
      kode: document.querySelector('[data-role="komoditas-row"]')?.dataset.kodeKom ?? null,
    }));

    await searchInput.fill("zzzqqq", { timeout: ACT_MS });
    await page.waitForSelector('[data-role="empty"]', { timeout });
    const m10Text = await page.locator('[data-role="empty"]').textContent();
    await searchInput.fill("", { timeout: ACT_MS });
    await page.waitForFunction(browseRestored, null, { timeout });

    return [
      [m7.rows > 0 && m7.rows <= 500 && m7.note.includes("Menampilkan"), `rows=${m7.rows} note="${m7.note}"`],
      [m8.komCount > 0 && m8.tipeCount === 0, `kom=${m8.komCount} tipeLabel=${m8.tipeCount}`],
      [m9.kualCount === 0 && m9.komCount === 1 && m9.kode === "0117171", JSON.stringify(m9)],
      [Boolean(m10Text?.includes("Tidak ada hasil")), m10Text],
    ];
  });

  // ---------- V1-V7: pencarian suara (T-030, D-046) ----------
  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('[data-role="mic-button"] img');
        return !img || img.complete;
      },
      null,
      { timeout: ACT_MS },
    )
    .catch(() => {});

  await group("V1-V2", [
    "V1 mic-button: >= 44 px, ikon 24 px termuat alt='', aria-label, di kiri scan-button, input pe-24 (>= 88 px), tanpa scroll horizontal di 390 px",
    "V2 offline dan tanpa dukungan peramban memunculkan toast sesuai teks dan tidak membuka dialog suara",
  ], async () => {
    const v1 = await page.evaluate(() => {
      const mic = document.querySelector('[data-role="mic-button"]');
      const scan = document.querySelector('[data-role="scan-button"]');
      const input = document.querySelector('[data-role="search-input"]');
      const img = mic?.querySelector("img") ?? null;
      const micRect = mic?.getBoundingClientRect();
      const scanRect = scan?.getBoundingClientRect();
      const inputRect = input?.getBoundingClientRect();
      const root = document.documentElement;
      const inside =
        Boolean(micRect && inputRect) &&
        micRect.left >= inputRect.left - 0.5 &&
        micRect.right <= inputRect.right + 0.5 &&
        micRect.top >= inputRect.top - 0.5 &&
        micRect.bottom <= inputRect.bottom + 0.5;
      const leftOfScan = Boolean(micRect && scanRect) && micRect.right <= scanRect.left + 0.5;
      return {
        exists: Boolean(mic),
        label: mic?.getAttribute("aria-label") ?? null,
        w: micRect?.width ?? 0,
        h: micRect?.height ?? 0,
        imgAlt: img?.getAttribute("alt") ?? null,
        imgW: img?.getAttribute("width") ?? null,
        imgH: img?.getAttribute("height") ?? null,
        imgLoaded: Boolean(img?.complete) && (img?.naturalWidth ?? 0) > 0,
        inputPr: input ? parseFloat(getComputedStyle(input).paddingRight) || 0 : 0,
        inside,
        leftOfScan,
        noHScroll: root.scrollWidth <= root.clientWidth,
      };
    });

    const micBtn = page.locator('[data-role="mic-button"]');
    await page.locator('[data-role="app-toast"]').waitFor({ state: "hidden", timeout: ACT_MS }).catch(() => {});
    await context.setOffline(true);
    await micBtn.click({ timeout: ACT_MS });
    await page.waitForSelector('[data-role="app-toast"]', { timeout: ACT_MS });
    const offlineToast = await page.locator('[data-role="app-toast"]').textContent();
    await context.setOffline(false);

    await page.evaluate(() => {
      window.__savedSpeech = window.SpeechRecognition;
      window.SpeechRecognition = undefined;
      window.webkitSpeechRecognition = undefined;
    });
    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-role="app-toast"]')
          ?.textContent?.includes("Peramban ini tidak mendukung pencarian suara."),
      null,
      { timeout: ACT_MS },
    );
    const unsupportedToast = await page.locator('[data-role="app-toast"]').textContent();
    const afterInvalid = await page.evaluate(() => {
      window.SpeechRecognition = window.__savedSpeech;
      delete window.__savedSpeech;
      return {
        infoOpen: Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
        voiceOpen: Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
        count: window.__voiceMock.instances.length,
      };
    });

    const v1Ok =
      v1.exists &&
      v1.label === "Cari dengan suara" &&
      Math.round(v1.w) >= 44 &&
      Math.round(v1.h) >= 44 &&
      v1.imgAlt === "" &&
      v1.imgW === "24" &&
      v1.imgH === "24" &&
      v1.imgLoaded &&
      v1.inputPr >= 88 &&
      v1.inside &&
      v1.leftOfScan &&
      v1.noHScroll;
    const v2Ok =
      offlineToast?.trim() === "Pencarian suara butuh internet. Gunakan ketik." &&
      unsupportedToast?.trim() === "Peramban ini tidak mendukung pencarian suara." &&
      !afterInvalid.infoOpen &&
      !afterInvalid.voiceOpen &&
      afterInvalid.count === 0;
    return [
      [v1Ok, JSON.stringify(v1)],
      [v2Ok, `offline="${offlineToast?.trim()}" unsupported="${unsupportedToast?.trim()}" invalid=${JSON.stringify(afterInvalid)}`],
    ];
  });

  await group("V3-V4", [
    "V3 dialog info pertama (AlertDialog + Alert) teks persis, kontras >= 4,5 di dua tema, tombol >= 44 px, Batal tidak mengubah kotak atau simpan spkrt-voice-info",
    "V4 Mulai bicara simpan spkrt-voice-info, tampilkan teks sementara, hasil final 'beras.' mengisi 'beras', tutup dialog, dan cari",
  ], async () => {
    await page.evaluate(() => localStorage.removeItem("spkrt-voice-info"));
    const micBtn = page.locator('[data-role="mic-button"]');
    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );

    const v3 = await page.evaluate(async () => {
      const dlg = document.querySelector('[data-role="voice-info"]');
      const alert = dlg?.querySelector('[data-role="voice-info-alert"]');
      const startBtn = dlg?.querySelector('[data-role="voice-info-start"]');
      const cancelBtn = dlg?.querySelector('[data-role="voice-info-cancel"]');
      const html = document.documentElement;
      const wasDark = html.classList.contains("dark");
      const nextFrames = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const drainAnimations = async (targets) => {
        const list = targets.filter(Boolean);
        for (let i = 0; i < 30; i++) {
          await nextFrames();
          const active = list
            .flatMap((el) => el.getAnimations({ subtree: true }))
            .filter((anim) => anim.playState !== "finished" && anim.playState !== "idle");
          if (active.length === 0) {
            await nextFrames();
            const again = list
              .flatMap((el) => el.getAnimations({ subtree: true }))
              .filter((anim) => anim.playState !== "finished" && anim.playState !== "idle");
            if (again.length === 0) return;
            await Promise.all(again.map((anim) => anim.finished.catch(() => {})));
            continue;
          }
          await Promise.all(active.map((anim) => anim.finished.catch(() => {})));
        }
      };
      const ratios = {};
      try {
        for (const theme of ["light", "dark"]) {
          html.classList.toggle("dark", theme === "dark");
          await drainAnimations([dlg, alert, startBtn, cancelBtn]);
          const aStyle = getComputedStyle(alert);
          const sStyle = getComputedStyle(startBtn);
          const cStyle = getComputedStyle(cancelBtn);
          ratios[theme] = {
            alert: window.__u.contrastRatio(aStyle.color, aStyle.backgroundColor),
            start: window.__u.contrastRatio(sStyle.color, sStyle.backgroundColor),
            cancel: window.__u.contrastRatio(cStyle.color, cStyle.backgroundColor),
          };
        }
      } finally {
        html.classList.toggle("dark", wasDark);
      }
      return {
        hasAlert: alert?.dataset.slot === "alert",
        alertText: alert?.textContent?.trim() ?? "",
        startH: startBtn?.getBoundingClientRect().height ?? 0,
        cancelH: cancelBtn?.getBoundingClientRect().height ?? 0,
        ratios,
      };
    });

    await page.locator('[data-role="voice-info-cancel"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => !document.querySelector('[data-role="voice-info"]'),
      null,
      { timeout: ACT_MS },
    );
    const afterCancel = await page.evaluate(() => ({
      stored: localStorage.getItem("spkrt-voice-info"),
      instances: window.__voiceMock.instances.length,
      query: document.querySelector('[data-role="search-input"]')?.value ?? null,
    }));

    const expectedInfoText =
      "Butuh internet dan peramban Chrome, Edge, atau Safari. Izinkan mikrofon saat diminta. Suara dikirim ke layanan pengenal suara peramban; jangan sebut nama atau alamat responden.";
    const v3ContrastOk = Object.values(v3.ratios).every(
      (r) => r.alert >= 4.5 && r.start >= 4.5 && r.cancel >= 4.5,
    );
    const v3Ok =
      v3.hasAlert &&
      v3.alertText === expectedInfoText &&
      Math.round(v3.startH) >= 44 &&
      Math.round(v3.cancelH) >= 44 &&
      v3ContrastOk &&
      afterCancel.stored === null &&
      afterCancel.instances === 0 &&
      afterCancel.query === "";

    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    await page.locator('[data-role="voice-info-start"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-info"]') &&
        Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );

    const recProps = await page.evaluate(() => {
      const rec = window.__voiceMock.instances[0];
      return {
        stored: localStorage.getItem("spkrt-voice-info"),
        title: document.querySelector('[data-role="voice-dialog"] [data-slot="sheet-title"], [data-role="voice-dialog"] h2')?.textContent?.trim() ?? "",
        live: document.querySelector('[data-role="voice-transcript"]')?.getAttribute("aria-live") ?? null,
        lang: rec?.lang,
        interim: rec?.interimResults,
        continuous: rec?.continuous,
        started: rec?.started,
      };
    });

    await page.evaluate(() => window.__voiceMock.emitResult(0, "ber", false));
    const interimSnapshot = await page.evaluate(() => ({
      transcript: document.querySelector('[data-role="voice-transcript"]')?.textContent ?? "",
      inputVal: document.querySelector('[data-role="search-input"]')?.value ?? null,
    }));

    await page.evaluate(() => window.__voiceMock.emitResult(0, "beras.", true));
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-dialog"]') &&
        document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]').length >= 1,
      null,
      { timeout },
    );
    const finalSnapshot = await page.evaluate(() => ({
      inputVal: document.querySelector('[data-role="search-input"]')?.value ?? null,
      rows: document.querySelectorAll('[data-role="hasil-kualitas"], [data-role="komoditas-row"]').length,
    }));

    const v4Ok =
      recProps.stored === "1" &&
      recProps.title === "Mendengarkan…" &&
      recProps.live === "polite" &&
      recProps.lang === "id-ID" &&
      recProps.interim === true &&
      recProps.continuous === false &&
      recProps.started === true &&
      interimSnapshot.transcript === "ber" &&
      interimSnapshot.inputVal === "" &&
      finalSnapshot.inputVal === "beras" &&
      finalSnapshot.rows >= 1;

    return [
      [v3Ok, JSON.stringify({ v3, afterCancel })],
      [v4Ok, JSON.stringify({ recProps, interimSnapshot, finalSnapshot })],
    ];
  });

  await group("V5-V7", [
    "V5 pemakaian kedua langsung ke voice-dialog; tutup sebelum hasil datang memanggil abort dan tidak mengubah kotak cari",
    "V6 galat suara (not-allowed) menutup dialog rekam dan menampilkan toast tanpa mengubah kotak cari",
    "V7 pasang ulang halaman cari membatalkan rekaman lama dan tidak menggandakan rekaman baru",
  ], async () => {
    const micBtn = page.locator('[data-role="mic-button"]');
    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const secondOpen = await page.evaluate(() => ({
      infoOpen: Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      instances: window.__voiceMock.instances.length,
    }));
    await page.evaluate(() => window.__voiceMock.emitResult(1, "kopi", false));
    await page.locator('[data-role="voice-cancel"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => !document.querySelector('[data-role="voice-dialog"]'),
      null,
      { timeout: ACT_MS },
    );
    const afterAbort = await page.evaluate(() => {
      window.__voiceMock.emitResult(1, "tempe.", true);
      return {
        aborted: window.__voiceMock.instances[1]?.aborted ?? false,
        query: document.querySelector('[data-role="search-input"]')?.value ?? null,
      };
    });
    const v5Ok =
      !secondOpen.infoOpen &&
      secondOpen.instances === 2 &&
      afterAbort.aborted &&
      afterAbort.query === "beras";

    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    await page.evaluate(() => window.__voiceMock.emitError(2, "not-allowed"));
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-dialog"]') &&
        document
          .querySelector('[data-role="app-toast"]')
          ?.textContent?.includes("Izin mikrofon ditolak. Aktifkan di setelan peramban."),
      null,
      { timeout: ACT_MS },
    );
    const afterErr = await page.evaluate(() => ({
      toast: document.querySelector('[data-role="app-toast"]')?.textContent?.trim() ?? "",
      query: document.querySelector('[data-role="search-input"]')?.value ?? null,
    }));
    const v6Ok =
      afterErr.toast === "Izin mikrofon ditolak. Aktifkan di setelan peramban." &&
      afterErr.query === "beras";

    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    await page.evaluate(() => {
      window.__search.stop();
      window.__voiceMock.emitResult(3, "gula.", true);
    });
    await page.waitForTimeout(RELEASE_MS);
    await page.evaluate(() => {
      window.__k = { scans: 0, picks: [] };
      window.__search.start({
        onScan: () => {
          window.__k.scans += 1;
        },
      });
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
        window.__search.dbClient?.isReady() === true,
      null,
      { timeout },
    );
    const beforeRemountMic = await page.evaluate(() => window.__voiceMock.instances.length);
    await page.locator('[data-role="mic-button"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const afterRemountMic = await page.evaluate(() => window.__voiceMock.instances.length);
    await page.evaluate((idx) => window.__voiceMock.emitResult(idx, "tempe.", true), afterRemountMic - 1);
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-dialog"]') &&
        document.querySelector('[data-role="search-input"]')?.value === "tempe" &&
        document.querySelectorAll('[data-role="hasil-kualitas"]').length >= 1,
      null,
      { timeout },
    );
    await page.locator('[data-role="scan-button"]').click({ force: true, timeout: ACT_MS });
    const v7 = await page.evaluate(() => ({
      oldAborted: window.__voiceMock.instances[3]?.aborted ?? false,
      added: window.__voiceMock.instances.length - 4,
      scans: window.__k.scans,
      query: document.querySelector('[data-role="search-input"]')?.value ?? null,
    }));
    const v7Ok =
      v7.oldAborted &&
      beforeRemountMic === 4 &&
      afterRemountMic === 5 &&
      v7.added === 1 &&
      v7.scans === 1 &&
      v7.query === "tempe";

    return [
      [v5Ok, JSON.stringify({ secondOpen, afterAbort })],
      [v6Ok, JSON.stringify(afterErr)],
      [v7Ok, JSON.stringify({ beforeRemountMic, afterRemountMic, v7 })],
    ];
  });

  // ---------- K2: hanya onScan (T-017, T-026, D-033 butir 3f, D-042) ----------
  // Sesi baru yang memakai ulang DB di OPFS (tanpa resetStorage). onScan dihitung di window.__k.
  log.push("--- sesi P3 ---");
  await page.evaluate(() => window.__search.stop());
  await page.waitForTimeout(RELEASE_MS);
  await page.evaluate(() => {
    window.__k = { scans: 0, picks: [] };
    window.__search.start({
      onScan: () => {
        window.__k.scans += 1;
      },
    });
  });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
      window.__search.dbClient?.isReady() === true,
    null,
    { timeout },
  );

  await group("K2", [
    "K2 onScan: klik scan-button memanggil onScan 1 kali; tanpa aria-disabled; label Scan Dokumen; scan-hint kosong; paddingRight input >= 44 px",
  ], async () => {
    await scanBtn.click({ force: true, timeout: ACT_MS });
    const r = await page.evaluate(() => {
      const btn = document.querySelector('[data-role="scan-button"]');
      const hint = document.querySelector('[data-role="scan-hint"]');
      const input = document.querySelector('[data-role="search-input"]');
      const rect = btn?.getBoundingClientRect();
      return {
        scans: window.__k.scans,
        aria: btn?.getAttribute("aria-disabled") ?? null,
        label: btn?.getAttribute("aria-label") ?? null,
        hint: hint?.textContent?.trim() ?? "",
        w: rect?.width ?? 0,
        h: rect?.height ?? 0,
        inputPr: parseFloat(getComputedStyle(input).paddingRight) || 0,
      };
    });
    return [
      [
        r.scans === 1 &&
          r.aria === null &&
          r.label === "Scan Dokumen" &&
          r.hint === "" &&
          r.w >= 44 &&
          r.h >= 44 &&
          r.inputPr >= 44,
        `onScan=${r.scans} aria-disabled=${r.aria} label=${JSON.stringify(r.label)} keterangan=${JSON.stringify(r.hint)} ukuran=${r.w.toFixed(1)}x${r.h.toFixed(1)}px inputPr=${r.inputPr}px`,
      ],
    ];
  });

  // Helper uji dialog rekam Sheet bawah 240 px (D-052, D-073): dipakai di V10 ({ onScan }) dan V10_onPick ({ onPick }).
  async function checkVoiceAuraDialog(modeLabel, includeCssProof) {
    await page.evaluate(() => localStorage.setItem("spkrt-voice-info", "1"));
    const beforeCount = await page.evaluate(() => window.__voiceMock.instances.length);
    await page.locator('[data-role="mic-button"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    await page
      .waitForFunction(
        () => {
          const img = document.querySelector('[data-role="voice-dialog"] [data-role="voice-icon"]');
          return !img || img.complete;
        },
        null,
        { timeout: ACT_MS },
      )
      .catch(() => {});

    const beforeInterim = await page.evaluate(async (withProof) => {
      const dlg = document.querySelector('[data-role="voice-dialog"]');
      await Promise.all(
        [dlg]
          .flatMap((el) => el?.getAnimations() ?? [])
          .map((anim) => anim.finished.catch(() => {})),
      );
      const title = dlg?.querySelector('[data-slot="sheet-title"]') ?? dlg?.querySelector("h2");
      const transcript = dlg?.querySelector('[data-role="voice-transcript"]');
      const cancel = dlg?.querySelector('[data-role="voice-cancel"]');
      const auras = [...(dlg?.querySelectorAll('[data-role="voice-aura"]') ?? [])];
      const aura = auras[0] ?? null;
      const pulse = aura?.querySelector('[data-role="voice-pulse"]') ?? null;
      const icons = [...(aura?.querySelectorAll('[data-role="voice-icon"]') ?? [])];
      const icon = icons[0] ?? null;
      const boxRect = dlg?.getBoundingClientRect();
      const titleRect = title?.getBoundingClientRect();
      const cancelRect = cancel?.getBoundingClientRect();
      const auraRect = aura?.getBoundingClientRect();
      const iconRect = icon?.getBoundingClientRect();
      const auraStyle = aura ? getComputedStyle(aura) : null;
      const pulseStyle = pulse ? getComputedStyle(pulse) : null;
      let cssProof = null;
      if (withProof && pulse) {
        cssProof = pulseStyle?.animationName && pulseStyle.animationName !== "none" ? [pulseStyle.animationName] : [];
      }
      const infoHasAura =
        document.querySelectorAll('[data-role="voice-info"] [data-role="voice-aura"]').length > 0;
      return {
        open: Boolean(dlg?.hasAttribute("data-open") && !dlg?.hasAttribute("data-closed")),
        side: dlg?.getAttribute("data-side") ?? null,
        titleText: title?.textContent?.trim() ?? "",
        cancelText: cancel?.textContent?.trim() ?? "",
        auraCount: auras.length,
        hasPulseClass: Boolean(pulse?.className.includes("motion-reduce:")),
        iconCount: icons.length,
        iconTag: icon?.tagName ?? null,
        iconSrc: icon?.getAttribute("src") ?? null,
        iconAlt: icon?.getAttribute("alt") ?? null,
        iconLoaded: Boolean(icon?.complete) && (icon?.naturalWidth ?? 0) > 0 && (icon?.naturalHeight ?? 0) > 0,
        boxRect: boxRect ? { left: boxRect.left, top: boxRect.top, right: boxRect.right, bottom: boxRect.bottom, width: boxRect.width, height: boxRect.height } : null,
        titleRect: titleRect
          ? { left: titleRect.left, top: titleRect.top, bottom: titleRect.bottom, width: titleRect.width }
          : null,
        cancelRect: cancelRect
          ? {
              left: cancelRect.left,
              top: cancelRect.top,
              right: cancelRect.right,
              bottom: cancelRect.bottom,
              width: cancelRect.width,
              height: cancelRect.height,
            }
          : null,
        auraRect: auraRect
          ? { left: auraRect.left, top: auraRect.top, right: auraRect.right, bottom: auraRect.bottom, width: auraRect.width, height: auraRect.height }
          : null,
        iconRect: iconRect
          ? { left: iconRect.left, top: iconRect.top, width: iconRect.width, height: iconRect.height }
          : null,
        borderRadii: auraStyle
          ? [
              auraStyle.borderTopLeftRadius,
              auraStyle.borderTopRightRadius,
              auraStyle.borderBottomLeftRadius,
              auraStyle.borderBottomRightRadius,
            ]
          : [],
        noHScroll: Boolean(dlg) && dlg.scrollWidth <= dlg.clientWidth,
        transcriptLive: transcript?.getAttribute("aria-live") ?? null,
        cssProof,
        infoHasAura,
      };
    }, includeCssProof);

    await page.evaluate((idx) => window.__voiceMock.emitResult(idx, "contoh teks sementara", false), beforeCount);
    const withInterim = await page.evaluate(() => {
      const dlg = document.querySelector('[data-role="voice-dialog"]');
      const title = dlg?.querySelector('[data-slot="sheet-title"]') ?? dlg?.querySelector("h2");
      const transcript = dlg?.querySelector('[data-role="voice-transcript"]');
      const aura = dlg?.querySelector('[data-role="voice-aura"]');
      const tRect = transcript?.getBoundingClientRect();
      const hRect = title?.getBoundingClientRect();
      const aRect = aura?.getBoundingClientRect();
      return {
        text: transcript?.textContent?.trim() ?? "",
        tRect: tRect ? { left: tRect.left, top: tRect.top, bottom: tRect.bottom, height: tRect.height } : null,
        hRect: hRect ? { left: hRect.left, bottom: hRect.bottom } : null,
        aRect: aRect ? { top: aRect.top } : null,
      };
    });

    await page.locator('[data-role="voice-cancel"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => !document.querySelector('[data-role="voice-dialog"]'),
      null,
      { timeout: ACT_MS },
    );

    const b = beforeInterim;
    const isRound =
      Boolean(b.auraRect) &&
      Math.abs(b.auraRect.width - b.auraRect.height) <= 1 &&
      b.auraRect.width > 0 &&
      b.borderRadii.length === 4 &&
      b.borderRadii.every((r) => r === "50%" || parseFloat(r) >= b.auraRect.width / 2 - 0.5);
    const centeredInBox =
      Boolean(b.auraRect && b.boxRect) &&
      Math.abs(b.auraRect.left + b.auraRect.width / 2 - (b.boxRect.left + b.boxRect.width / 2)) <= 2 &&
      Math.abs(b.auraRect.top + b.auraRect.height / 2 - (b.boxRect.top + b.boxRect.height / 2)) <= 2;
    const iconCentered =
      Boolean(b.iconRect && b.auraRect) &&
      Math.abs(b.iconRect.left + b.iconRect.width / 2 - (b.auraRect.left + b.auraRect.width / 2)) <= 2 &&
      Math.abs(b.iconRect.top + b.iconRect.height / 2 - (b.auraRect.top + b.auraRect.height / 2)) <= 2;
    const layoutOk =
      Boolean(b.boxRect && b.titleRect && b.cancelRect) &&
      b.titleRect.left >= b.boxRect.left &&
      b.titleRect.top >= b.boxRect.top &&
      b.cancelRect.right <= b.boxRect.right &&
      b.cancelRect.bottom <= b.boxRect.bottom &&
      b.cancelRect.left >= b.boxRect.left + b.boxRect.width / 2 &&
      Math.round(b.cancelRect.height) >= 44;
    const orderOk =
      Boolean(b.titleRect && b.auraRect && b.cancelRect) &&
      b.titleRect.bottom <= b.auraRect.top + 0.5 &&
      b.auraRect.bottom <= b.cancelRect.top + 0.5;
    const interimOk =
      withInterim.text === "contoh teks sementara" &&
      Boolean(withInterim.tRect && withInterim.hRect && withInterim.aRect) &&
      withInterim.tRect.height > 0 &&
      Math.abs(withInterim.tRect.left - withInterim.hRect.left) <= 1 &&
      withInterim.tRect.top >= withInterim.hRect.bottom - 1 &&
      withInterim.tRect.bottom <= withInterim.aRect.top + 0.5;
    const heightOk = Boolean(b.boxRect) && Math.abs(b.boxRect.height - 240) <= 1;
    const ok =
      b.open &&
      b.side === "bottom" &&
      b.titleText === "Mendengarkan…" &&
      b.cancelText === "Batal" &&
      b.auraCount === 1 &&
      b.hasPulseClass &&
      b.iconCount === 1 &&
      b.iconTag === "IMG" &&
      Boolean(b.iconSrc?.endsWith("assets/icons/mic.png")) &&
      b.iconAlt === "" &&
      b.iconLoaded &&
      isRound &&
      centeredInBox &&
      iconCentered &&
      heightOk &&
      layoutOk &&
      orderOk &&
      interimOk &&
      b.noHScroll &&
      b.transcriptLive === "polite" &&
      (!includeCssProof || (Array.isArray(b.cssProof) && b.cssProof.length > 0)) &&
      !b.infoHasAura;

    return [
      ok,
      `${modeLabel}: ${JSON.stringify({
        auraCount: b.auraCount,
        side: b.side,
        isRound,
        centeredInBox,
        iconCentered,
        boxH: b.boxRect?.height,
        titleRect: b.titleRect,
        cancelRect: b.cancelRect,
        auraRect: b.auraRect,
        interimOk,
        noHScroll: b.noHScroll,
        cssProof: b.cssProof,
        infoHasAura: b.infoHasAura,
      })}`,
    ];
  }

  // Teks sementara panjang (T-030 Putaran 2, F2, D-052): `voice-transcript` harus tetap satu baris (berelipsis)
  // agar tidak menimpa lingkaran indikator yang dipusatkan absolut; hasil final tetap utuh di kotak cari.
  const LONG_INTERIM = "beras kualitas medium ".repeat(5).trim();
  async function checkVoiceLongInterim(modeLabel) {
    await page.evaluate(() => localStorage.setItem("spkrt-voice-info", "1"));
    const rows = [];
    try {
      for (const width of [390, 360]) {
        await page.setViewportSize({ width, height: 844 });
        const idx = await page.evaluate(() => window.__voiceMock.instances.length);
        await page.locator('[data-role="mic-button"]').click({ timeout: ACT_MS });
        await page.waitForFunction(
          () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
          null,
          { timeout: ACT_MS },
        );
        await page.evaluate(([i, text]) => window.__voiceMock.emitResult(i, text, false), [idx, LONG_INTERIM]);
        const m = await page.evaluate(async () => {
          const dlg = document.querySelector('[data-role="voice-dialog"]');
          await Promise.all(
            [dlg].flatMap((el) => el?.getAnimations() ?? []).map((anim) => anim.finished.catch(() => {})),
          );
          const t = dlg?.querySelector('[data-role="voice-transcript"]');
          const aura = dlg?.querySelector('[data-role="voice-aura"]');
          const tr = t?.getBoundingClientRect();
          const ar = aura?.getBoundingClientRect();
          const br = dlg?.getBoundingClientRect();
          return {
            text: t?.textContent ?? "",
            tHeight: tr?.height ?? -1,
            tBottom: tr?.bottom ?? -1,
            auraTop: ar?.top ?? -1,
            boxH: br?.height ?? -1,
            noHScroll: Boolean(dlg) && dlg.scrollWidth <= dlg.clientWidth,
            noVScroll: Boolean(dlg) && dlg.scrollHeight <= dlg.clientHeight + 1,
          };
        });
        await page.locator('[data-role="voice-cancel"]').click({ timeout: ACT_MS });
        await page.waitForFunction(
          () => !document.querySelector('[data-role="voice-dialog"]'),
          null,
          { timeout: ACT_MS },
        );
        rows.push({ width, ...m });
      }
    } finally {
      await page.setViewportSize({ width: 390, height: 844 });
    }
    const ok =
      rows.length === 2 &&
      rows.every(
        (r) =>
          LONG_INTERIM.length >= 90 &&
          r.text === LONG_INTERIM &&
          r.tHeight > 0 &&
          r.tHeight <= 24 &&
          r.tBottom <= r.auraTop + 0.5 &&
          Math.abs(r.boxH - 240) <= 1 &&
          r.noHScroll &&
          r.noVScroll,
      );
    return [ok, `${modeLabel}: len=${LONG_INTERIM.length} ${JSON.stringify(rows)}`];
  }

  await group("V10", [
    "V10 ({ onScan }) dialog rekam beraura DaisyUI bulat di tengah sheet 240 px, judul & Batal tetap posisi baseline, tanpa tumpang tindih atau scroll",
  ], async () => [await checkVoiceAuraDialog("onScan", true)]);

  await group("V11", [
    "V11 ({ onScan }) teks sementara 90+ karakter pada 390 px dan 360 px tetap satu baris (tinggi <= 24 px), tidak menimpa aura, teks DOM utuh, sheet 240 px tanpa overflow",
  ], async () => [await checkVoiceLongInterim("onScan")]);

  // ---------- K3-K4: mode onPick tanpa ikon kamera, dengan mikrofon (T-017, T-026, T-030 Putaran 1, D-042, D-052) ----------
  // Uji sinkron { onScan, onPick } lebih dulu untuk memastikan onPick tetap menghilangkan
  // scan-button dan scan-hint sambil tetap memasang mic-button, lalu sesi P4 { onPick } untuk K3-K4, V8-V9, V10_onPick;
  // satu baris variasi rusak disisipkan lewat pembungkus getKualitas karena data nyata hanya memuat kode angka (D-024).
  log.push("--- sesi P4 ---");
  await page.evaluate(() => window.__search.stop());
  await page.waitForTimeout(RELEASE_MS);
  const bothCounts = await page.evaluate(() => {
    window.__search.start({ onScan: () => {}, onPick: () => {} });
    const counts = {
      scanButtons: document.querySelectorAll('[data-role="scan-button"]').length,
      micButtons: document.querySelectorAll('[data-role="mic-button"]').length,
      scanHints: document.querySelectorAll('[data-role="scan-hint"]').length,
    };
    window.__search.stop();
    return counts;
  });
  await page.waitForTimeout(RELEASE_MS);
  await page.evaluate(() => {
    window.__k = { scans: 0, picks: [] };
    window.__search.start({
      onPick: (choice) => {
        window.__k.picks.push(choice);
      },
    });
  });
  await page.waitForFunction(
    () =>
      document.querySelectorAll('[data-role="hierarchy-row"]').length === 12 &&
      window.__search.dbClient?.isReady() === true,
    null,
    { timeout },
  );

  await scanInput.fill(kualTarget.query, { timeout: ACT_MS });
  const pickRow = page.locator(`[data-role="komoditas-row"][data-kode-kom="${kualTarget.kodeKom}"]`);
  await pickRow.waitFor({ state: "visible", timeout });
  await page.evaluate(() => {
    const db = window.__search.dbClient;
    const original = db.getKualitas.bind(db);
    db.getKualitas = async (id) => [...(await original(id)), { kode_kual: "X1", nama_kual: "BARIS RUSAK" }];
  });
  await pickRow.click({ timeout: ACT_MS });
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('[data-role="kualitas-modal"]')?.hasAttribute("data-open")) &&
      document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]').length > 0,
    null,
    { timeout },
  );

  let pickedFirst = null; // rekaman onPick pertama dari K3, dipakai K4
  await group("K3", [
    "K3 onPick: scan-button dan scan-hint hilang, mic-button = 1 (termasuk saat onScan+onPick), paddingRight input 44..<88 px, tanpa scroll horizontal, Salin kode tidak ada, tiap variasi bukan-rusak punya tombol Pilih >= 44 px (baris rusak tanpa tombol), klik Pilih merekam kode 10 digit = kode komoditas + kode kualitas",
  ], async () => {
    const before = await page.evaluate(() => {
      const copy = document.querySelector('[data-role="copy-code"]');
      const rows = [...document.querySelectorAll('[data-role="kualitas-modal"] [data-role="kualitas-row"]')];
      const picks = [...document.querySelectorAll('[data-role="pick-kualitas"]')];
      const bad = rows.find((li) => li.textContent.includes("BARIS RUSAK"));
      const first = rows[0];
      const input = document.querySelector('[data-role="search-input"]');
      return {
        scanButtons: document.querySelectorAll('[data-role="scan-button"]').length,
        micButtons: document.querySelectorAll('[data-role="mic-button"]').length,
        scanHints: document.querySelectorAll('[data-role="scan-hint"]').length,
        inputPr: parseFloat(getComputedStyle(input).paddingRight) || 0,
        noHScroll: document.documentElement.scrollWidth <= window.innerWidth,
        copyShown: Boolean(copy) && copy.getBoundingClientRect().height > 0,
        rows: rows.length,
        picks: picks.length,
        badRowFound: Boolean(bad),
        badRowHasPick: Boolean(bad?.querySelector('[data-role="pick-kualitas"]')),
        pickTexts: [...new Set(picks.map((b) => b.textContent.trim()))],
        pickMinHeight: picks.reduce((m, b) => Math.min(m, b.getBoundingClientRect().height), Infinity),
        firstRowHasPick: Boolean(first?.querySelector('[data-role="pick-kualitas"]')),
        expectKodeKom: document.querySelector('[data-role="kualitas-modal"] [data-role="komoditas-code"]')?.textContent?.trim() ?? "",
        expectKual: first?.querySelector('[data-role="kualitas-kode"]')?.textContent?.trim() ?? "",
      };
    });
    await page.locator('[data-role="kualitas-modal"] [data-role="pick-kualitas"]').first().click({ timeout: ACT_MS });
    const picked = await page.evaluate(() => window.__k.picks.map((p) => JSON.parse(JSON.stringify(p))));
    const first = picked[0];
    const kodeOk =
      Boolean(first) &&
      /^\d{10}$/.test(first.kode) &&
      first.kode === `${before.expectKodeKom}${before.expectKual}`;
    pickedFirst = first;
    return [
      [
        bothCounts.scanButtons === 0 &&
          bothCounts.micButtons === 1 &&
          bothCounts.scanHints === 0 &&
          before.scanButtons === 0 &&
          before.micButtons === 1 &&
          before.scanHints === 0 &&
          before.inputPr >= 44 &&
          before.inputPr < 88 &&
          before.noHScroll &&
          !before.copyShown &&
          before.rows >= 2 &&
          before.badRowFound &&
          !before.badRowHasPick &&
          before.firstRowHasPick &&
          before.picks === before.rows - 1 &&
          before.pickTexts.length === 1 &&
          before.pickTexts[0] === "Pilih" &&
          // Dibulatkan ke piksel utuh: rect pecahan sub-piksel bisa 43,9995 untuk tombol 44 px.
          Math.round(before.pickMinHeight) >= 44 &&
          picked.length === 1 &&
          kodeOk,
        `bothScan=${bothCounts.scanButtons} bothMic=${bothCounts.micButtons} bothHint=${bothCounts.scanHints} scan=${before.scanButtons} mic=${before.micButtons} hint=${before.scanHints} inputPr=${before.inputPr}px noHScroll=${before.noHScroll} salinKodeTerlihat=${before.copyShown} baris=${before.rows} tombolPilih=${before.picks} barisRusakTanpaTombol=${before.badRowFound && !before.badRowHasPick} teks=${JSON.stringify(before.pickTexts)} tinggiMin=${before.pickMinHeight}px firstRowHasPick=${before.firstRowHasPick} rekaman=${picked.length} kode=${first?.kode} harapan=${before.expectKodeKom}${before.expectKual}`,
      ],
    ];
  });

  await group("K4", [
    "K4 rekaman onPick memuat nama, namaKual, lk dan s dengan label string",
  ], async () => {
    const first = pickedFirst;
    const pageLabel = (p) => typeof p?.label === "string" && p.label.length > 0 && typeof p?.badge === "string";
    const modalName = await page.evaluate(
      () =>
        document
          .querySelector('[data-role="kualitas-modal"] [data-slot="sheet-title"], [data-role="kualitas-modal"] h2')
          ?.textContent?.trim() ?? "",
    );
    return [
      [
        Boolean(first) &&
          pageLabel(first.lk) &&
          pageLabel(first.s) &&
          typeof first.nama === "string" &&
          first.nama === modalName &&
          typeof first.namaKual === "string",
        `lk=${JSON.stringify(first?.lk?.label)} s=${JSON.stringify(first?.s?.label)} nama=${JSON.stringify(first?.nama)} namaKual=${JSON.stringify(first?.namaKual)} judulModal=${JSON.stringify(modalName)}`,
      ],
    ];
  });
  await page.locator('[data-role="close-modal"]').click({ timeout: ACT_MS }).catch(() => {});
  await page
    .waitForFunction(() => !document.querySelector('[data-role="kualitas-modal"]'), null, {
      timeout: ACT_MS,
    })
    .catch(() => {});

  // ---------- V8-V9 & V10_onPick: pencarian suara pada mode onPick (T-030 Putaran 1, D-052) ----------
  await scanInput.fill("", { timeout: ACT_MS });
  await page.waitForFunction(browseRestored, null, { timeout });
  await page
    .waitForFunction(
      () => {
        const img = document.querySelector('[data-role="mic-button"] img');
        return !img || img.complete;
      },
      null,
      { timeout: ACT_MS },
    )
    .catch(() => {});

  await group("V8", [
    "V8 ({ onPick } 390 px): tepat 1 mic-button >= 44 px di end-0, paddingRight >= 44 px, tanpa scroll horizontal, ikon mic.png naturalWidth/Height > 0",
  ], async () => {
    const r = await page.evaluate(() => {
      const mics = [...document.querySelectorAll('[data-role="mic-button"]')];
      const mic = mics[0] ?? null;
      const input = document.querySelector('[data-role="search-input"]');
      const img = mic?.querySelector("img") ?? null;
      const micRect = mic?.getBoundingClientRect();
      const inputRect = input?.getBoundingClientRect();
      const pr = input ? parseFloat(getComputedStyle(input).paddingRight) || 0 : 0;
      const root = document.documentElement;
      return {
        count: mics.length,
        label: mic?.getAttribute("aria-label") ?? null,
        w: micRect?.width ?? 0,
        h: micRect?.height ?? 0,
        rightDiff: micRect && inputRect ? Math.abs(micRect.right - inputRect.right) : Infinity,
        noOverlapText: Boolean(micRect && inputRect) && micRect.left >= inputRect.right - pr - 1,
        inputPr: pr,
        noHScroll: root.scrollWidth <= root.clientWidth,
        src: img?.getAttribute("src") ?? null,
        natW: img?.naturalWidth ?? 0,
        natH: img?.naturalHeight ?? 0,
      };
    });
    const ok =
      r.count === 1 &&
      r.label === "Cari dengan suara" &&
      Math.round(r.w) >= 44 &&
      Math.round(r.h) >= 44 &&
      r.rightDiff <= 1 &&
      r.inputPr >= 44 &&
      r.noOverlapText &&
      r.noHScroll &&
      Boolean(r.src?.endsWith("assets/icons/mic.png")) &&
      r.natW > 0 &&
      r.natH > 0;
    return [[ok, JSON.stringify(r)]];
  });

  await group("V9", [
    "V9 ({ onPick }): info sekali -> Mulai bicara -> interim -> final 'beras.' cari 'beras' -> ketuk kedua langsung rekam & Batal abort -> klik Pilih memanggil onPick 10 digit",
  ], async () => {
    await page.evaluate(() => {
      localStorage.removeItem("spkrt-voice-info");
      window.__k.picks = [];
    });
    const micBtn = page.locator('[data-role="mic-button"]');
    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const step1 = await page.evaluate(() => ({
      infoOpen: Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      voiceOpen: Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
    }));

    const baseIdx = await page.evaluate(() => window.__voiceMock.instances.length);
    await page.locator('[data-role="voice-info-start"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-info"]') &&
        Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const storedAfterStart = await page.evaluate(() => localStorage.getItem("spkrt-voice-info"));

    await page.evaluate((idx) => window.__voiceMock.emitResult(idx, "ber", false), baseIdx);
    const interimText = await page.evaluate(
      () => document.querySelector('[data-role="voice-transcript"]')?.textContent ?? "",
    );

    await page.evaluate((idx) => window.__voiceMock.emitResult(idx, "beras.", true), baseIdx);
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-role="voice-dialog"]') &&
        document.querySelector('[data-role="search-input"]')?.value === "beras" &&
        document.querySelectorAll('[data-role="hasil-kualitas"]').length >= 1,
      null,
      { timeout },
    );

    await micBtn.click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT_MS },
    );
    const secondOpen = await page.evaluate(() => ({
      infoOpen: Boolean(document.querySelector('[data-role="voice-info"]')?.hasAttribute("data-open")),
      voiceOpen: Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
    }));
    await page.locator('[data-role="voice-cancel"]').click({ timeout: ACT_MS });
    await page.waitForFunction(
      () => !document.querySelector('[data-role="voice-dialog"]'),
      null,
      { timeout: ACT_MS },
    );
    const afterCancel = await page.evaluate((idx) => ({
      aborted: window.__voiceMock.instances[idx]?.aborted ?? false,
      query: document.querySelector('[data-role="search-input"]')?.value ?? null,
      pickCount: document.querySelectorAll('[data-role="pick-hasil"]').length,
    }), baseIdx + 1);

    await page.locator('[data-role="pick-hasil"]').first().click({ timeout: ACT_MS });
    const picks = await page.evaluate(() => window.__k.picks.map((p) => JSON.parse(JSON.stringify(p))));
    const ok =
      step1.infoOpen &&
      !step1.voiceOpen &&
      storedAfterStart === "1" &&
      interimText === "ber" &&
      !secondOpen.infoOpen &&
      secondOpen.voiceOpen &&
      afterCancel.aborted &&
      afterCancel.query === "beras" &&
      afterCancel.pickCount >= 1 &&
      picks.length === 1 &&
      /^\d{10}$/.test(picks[0]?.kode ?? "");

    return [[ok, JSON.stringify({ step1, storedAfterStart, interimText, secondOpen, afterCancel, picks })]];
  });

  await group("V10_onPick", [
    "V10_onPick ({ onPick }): dialog rekam beraura bulat di tengah sheet 240 px, judul & Batal tetap posisi baseline, tanpa tumpang tindih atau scroll",
  ], async () => [await checkVoiceAuraDialog("onPick", false)]);

  await group("V11_onPick", [
    "V11_onPick ({ onPick }) teks sementara 90+ karakter pada 390 px dan 360 px tetap satu baris (tinggi <= 24 px), tidak menimpa aura, teks DOM utuh, sheet 240 px tanpa overflow",
  ], async () => [await checkVoiceLongInterim("onPick")]);

  await scanInput.fill("", { timeout: ACT_MS });
  await page.waitForFunction(browseRestored, null, { timeout });

  // ---------- L1-L8: lapisan data kandidat hasil cari, DB nyata tanpa UI (T-033, D-051) ----------
  // Memanggil dbClient.searchCandidates pada DB di OPFS sesi P4. Tampilan belum berubah (T-034).
  log.push("--- grup L: searchCandidates pada DB nyata ---");
  await page.waitForFunction(() => window.__search.dbClient?.isReady() === true, null, { timeout });
  const cand = (term, limit) =>
    page.evaluate(
      ([t, l]) => {
        const db = window.__search.dbClient;
        return l === null ? db.searchCandidates(t) : db.searchCandidates(t, l);
      },
      [term, limit ?? null],
    );
  // Penyimpangan dari makna D-051 butir 3 untuk satu kata kunci: jumlah baris yang melanggar.
  const violations = (term, found) => {
    const tokens = [...new Set(term.toLowerCase().split(/\s+/).filter(Boolean))];
    const badKual = found.kualitas.filter((r) => {
      const kom = String(r.nama ?? "").toLowerCase();
      const kual = String(r.nama_kual ?? "").toLowerCase();
      return !(tokens.every((t) => kom.includes(t) || kual.includes(t)) && tokens.some((t) => kual.includes(t)));
    }).length;
    const badKom = found.komoditas.filter((r) => {
      const hay = `${r.nama ?? ""} ${r.kode_kom ?? ""}`.toLowerCase();
      return !tokens.every((t) => hay.includes(t));
    }).length;
    return { badKual, badKom, kual: found.kualitas.length, kom: found.komoditas.length };
  };

  await group("L1-L7", [
    "L1 tempe murni: komoditas kosong; kualitas tepat 0117171 TEMPE MURNI dan MURNI MALANG",
    "L2 vitamin cdr: tepat satu kualitas 0511003 kode 5 CDR",
    "L3 tempe: komoditas 0117171 ada dan kualitas 0117171 TEMPE MURNI ada",
    "L4 invarian token (tempe, tempe murni, kelapa muda): kualitas = tiap token di nama atau nama_kual dan >= 1 di nama_kual; komoditas = tiap token di nama atau kode",
    "L5 0117171 (kode murni): kualitas kosong, komoditas memuat 0117171",
    "L6 zzzqqq: kualitas dan komoditas kosong",
    "L7 a dengan limit 50: tiap kelompok <= 50 baris",
  ], async () => {
    const l1 = await cand("tempe murni");
    const l2 = await cand("vitamin cdr");
    const l3 = await cand("tempe");
    const l5 = await cand("0117171");
    const l6 = await cand("zzzqqq");
    const l7 = await cand("a", 50);
    const l4 = {};
    for (const term of ["tempe", "tempe murni", "kelapa muda"]) l4[term] = violations(term, await cand(term));

    const l1Names = l1.kualitas.map((r) => r.nama_kual).sort();
    const l2Row = l2.kualitas[0];
    const l4Detail = Object.entries(l4)
      .map(([term, v]) => `${term}: kualitas=${v.kual} salah=${v.badKual}, komoditas=${v.kom} salah=${v.badKom}`)
      .join(" ; ");
    return [
      [
        l1.komoditas.length === 0 &&
          l1.kualitas.length === 2 &&
          l1.kualitas.every((r) => r.kode_kom === "0117171") &&
          JSON.stringify(l1Names) === JSON.stringify(["MURNI MALANG", "TEMPE MURNI"]),
        `komoditas=${l1.komoditas.length} kualitas=${JSON.stringify(l1.kualitas.map((r) => `${r.kode_kom}/${r.kode_kual}/${r.nama_kual}`))}`,
      ],
      [
        l2.kualitas.length === 1 &&
          l2Row?.kode_kom === "0511003" &&
          String(l2Row?.kode_kual) === "5" &&
          l2Row?.nama_kual === "CDR",
        `kualitas=${JSON.stringify(l2.kualitas.map((r) => `${r.kode_kom}/${r.kode_kual}/${r.nama_kual}`))}`,
      ],
      [
        l3.komoditas.some((r) => r.kode_kom === "0117171") &&
          l3.kualitas.some((r) => r.kode_kom === "0117171" && r.nama_kual === "TEMPE MURNI"),
        `komoditas=${l3.komoditas.length} kualitas=${l3.kualitas.length}`,
      ],
      [
        Object.values(l4).every((v) => v.badKual === 0 && v.badKom === 0 && v.kual + v.kom > 0),
        l4Detail,
      ],
      [
        l5.kualitas.length === 0 && l5.komoditas.some((r) => r.kode_kom === "0117171"),
        `kualitas=${l5.kualitas.length} komoditas=${l5.komoditas.length}`,
      ],
      [
        l6.kualitas.length === 0 && l6.komoditas.length === 0,
        `kualitas=${l6.kualitas.length} komoditas=${l6.komoditas.length}`,
      ],
      [
        l7.kualitas.length <= 50 && l7.komoditas.length <= 50 && l7.kualitas.length + l7.komoditas.length > 0,
        `kualitas=${l7.kualitas.length} komoditas=${l7.komoditas.length}`,
      ],
    ];
  });

  await group("L8", ["L8 median 5 panggilan searchCandidates (limit bawaan) <= 300 ms untuk ikan, tempe murni, dan a"], async () => {
    const timing = await page.evaluate(async () => {
      const db = window.__search.dbClient;
      const out = {};
      for (const term of ["ikan", "tempe murni", "a"]) {
        const samples = [];
        let rows = 0;
        for (let i = 0; i < 5; i += 1) {
          const t0 = performance.now();
          const found = await db.searchCandidates(term);
          samples.push(performance.now() - t0);
          rows = found.kualitas.length + found.komoditas.length;
        }
        samples.sort((x, y) => x - y);
        out[term] = { median: samples[2], max: samples[4], rows };
      }
      return out;
    });
    const LIMIT_MS = 300;
    const detail = Object.entries(timing)
      .map(([term, t]) => `${term}: median=${t.median.toFixed(1)}ms maks=${t.max.toFixed(1)}ms baris=${t.rows}`)
      .join(" ; ");
    return [[Object.values(timing).every((t) => t.median <= LIMIT_MS && t.rows > 0), `batas=${LIMIT_MS}ms ${detail}`]];
  });

  // ---------- F1-F4: kegagalan unduhan DB pertama + coba ulang ----------
  log.push("--- sesi P2 ---");
  await page.evaluate(() => window.__search.stop());
  await page.waitForTimeout(RELEASE_MS);
  await page.evaluate(async (cacheName) => {
    await window.__u.resetStorage([cacheName]);
    window.__u.failDb = true;
    window.__search.start({ fetchImpl: window.__u.fetchImpl });
  }, CACHE);

  await page.waitForSelector('[data-role="db-error"]', { timeout });
  await group("F1-F3", [
    "F1 db-error terlihat dengan teks galat",
    "F2 retry-db ada",
    "F3 12 hierarchy-row tetap tampil saat DB galat",
  ], async () => {
    const r = await page.evaluate(() => {
      const err = document.querySelector('[data-role="db-error"]');
      const retry = document.querySelector('[data-role="retry-db"]');
      const rows = document.querySelectorAll('[data-role="hierarchy-row"]').length;
      return {
        errVisible: Boolean(err && err.getBoundingClientRect().height > 0),
        errText: err?.textContent?.trim() ?? "",
        hasRetry: Boolean(retry),
        rows,
      };
    });
    return [
      [r.errVisible && r.errText.length > 0, r.errText],
      [r.hasRetry, String(r.hasRetry)],
      [r.rows === 12, `rows=${r.rows}`],
    ];
  });

  await group("F4", ['retry-db memulihkan DB & cari "beras" >= 1 hasil'], async () => {
    await page.evaluate(() => {
      window.__u.failDb = false;
    });
    await page.locator('[data-role="retry-db"]').click();
    await page.waitForFunction(
      () => !document.querySelector('[data-role="db-error"]') && window.__search.dbClient?.isReady() === true,
      null,
      { timeout },
    );
    await page.locator('[data-role="search-input"]').fill("beras");
    await page.waitForFunction(
      () => document.querySelectorAll('[data-role="komoditas-row"]').length >= 1,
      null,
      { timeout },
    );
    const errGone = (await page.locator('[data-role="db-error"]').count()) === 0;
    const count = await page.locator('[data-role="komoditas-row"]').count();
    return [[errGone && count >= 1, `errGone=${errGone} komoditas=${count}`]];
  });

  // ---------- BT2: trail panjang sampai kode 10 digit pada 320 px (T-074, D-085) ----------
  await group("BT2", [
    "BT2 320 px, trail 2-3-4-7-10 digit: satu baris, leluhur kode saja & >= 44 px, level aktif terlihat sesudah auto-scroll, leluhur bisa diklik",
  ], async () => {
    const codes = ["01", "011", "0111", "0111001", "0111001001"];
    const current = () => page.evaluate(measureTrail);
    try {
      await page.setViewportSize({ width: 320, height: 844 });
      await page.evaluate(() => window.__search.stop());
      await page.waitForTimeout(RELEASE_MS);
      await page.evaluate(
        async ([cacheName, kodes]) => {
          const real = await (await fetch("/data/hierarchy.json")).json();
          let children = [];
          for (let i = kodes.length - 1; i >= 0; i -= 1) {
            children = [
              { kode: kodes[i], level: "UJI", nama: `KATEGORI UJI BERNAMA PANJANG ${kodes[i].length} DIGIT`, children },
            ];
          }
          const body = JSON.stringify({ ...real, items: children });
          await (await caches.open(cacheName)).delete("./data/hierarchy.json");
          window.__search.start({
            fetchImpl: (url, init) =>
              String(url).includes("hierarchy.json") ? Promise.resolve(new Response(body)) : fetch(url, init),
          });
        },
        [CACHE, codes],
      );
      for (const kode of codes) {
        await page.locator(`[data-role="hierarchy-row"][data-kode="${kode}"]`).click({ timeout: ACT_MS });
      }
      await page.waitForFunction(
        () => document.querySelector('[data-role="crumb-current"]')?.textContent?.startsWith("0111001001 "),
        null,
        { timeout: ACT_MS },
      );
      const deep = await current();
      await page.locator('[data-role="crumb"]').nth(2).click({ timeout: ACT_MS });
      await page.waitForFunction(
        () => document.querySelector('[data-role="crumb-current"]')?.textContent?.startsWith("0111 "),
        null,
        { timeout: ACT_MS },
      );
      const up = await current();
      return [
        [
          deep.oneRow &&
            deep.minButton >= 44 &&
            JSON.stringify(deep.crumbs) === JSON.stringify(codes.slice(0, -1)) &&
            deep.currentText.startsWith("0111001001 ") &&
            deep.currentVisible &&
            up.oneRow &&
            JSON.stringify(up.crumbs) === JSON.stringify(codes.slice(0, 2)),
          JSON.stringify({ deep, up }),
        ],
      ];
    } finally {
      // Buang hierarki sintetis dari Cache API agar tidak terbawa ke skenario lain.
      await page.evaluate(async (cacheName) => {
        window.__search.stop();
        await (await caches.open(cacheName)).delete("./data/hierarchy.json");
      }, CACHE);
      await page.setViewportSize({ width: 390, height: 844 });
    }
  });

  await page.evaluate(() => window.__search.stop()).catch(() => {});
  await page.waitForTimeout(RELEASE_MS);

  log.push(`sinyal diizinkan: requestfailed ERR_ABORTED .sqlite=${ignored.aborted}`);
  record(
    "G1",
    "tidak ada sinyal browser tak terduga",
    unexpected.length === 0,
    unexpected.length ? unexpected.join(" ; ") : "bersih",
  );
  log.push(`RESULT search_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
