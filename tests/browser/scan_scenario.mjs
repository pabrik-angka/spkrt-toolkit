// T-018 + T-055: layar Scan Dokumen. WEBCHECK_ROOT=dist node tools/webcheck.mjs run tests/browser/scan_scenario.mjs
export const name = "scan_scenario";

const ACT = 5000;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const ROWS = [["BERAS", "LAHAP"], ["ALPUKAT", "MENTEGA"], ["TEH", "SARIWURNI"], ["ES DEGAN", "SEGAR"]]
  .map(([jenis, kualitas], i) => ({ no: String(i + 1), jenis, kualitas, jumlah: "1", nilai: "1000", cara: "1", pasar: "1" }));
const OK = JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows: ROWS }) }] } }] });
const role = (value) => `[data-role="${value}"]`;

export async function run({ page, context, baseUrl }) {
  const log = [];
  let pass = 0;
  let fail = 0;
  const errors = [];
  const requests = [];
  let mode = "ok";
  let release = null;
  page.on("pageerror", (e) => errors.push(e.message));

  const gemini = async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    requests.push({ url: request.url(), headers: request.headers(), body: request.postData() });
    if (mode === "abort") return route.abort();
    if (mode === "hold") await new Promise((resolve) => (release = resolve));
    if (mode === "badkey") return route.fulfill({ status: 400, headers: CORS, body: "API key not valid" });
    return route.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: OK });
  };
  await context.route("https://generativelanguage.googleapis.com/**", gemini);

  const at = (value) => page.locator(role(value));
  const see = (value) => at(value).first().waitFor({ state: "visible", timeout: ACT });
  const tap = (value) => at(value).click({ timeout: ACT });
  const idle = async (count) => {
    const end = Date.now() + ACT;
    while (requests.length < count && Date.now() < end) await page.waitForTimeout(50);
    if (requests.length < count) throw new Error(`permintaan ke-${count} tidak terkirim`);
    await page.waitForFunction(
      () => {
        const status = document.querySelector('[data-role="scan-status"]');
        const skeleton = document.querySelector('[data-role="scan-skeleton"]');
        return status?.textContent === "" && (!skeleton || skeleton.hidden === true);
      },
      null,
      { timeout: ACT },
    );
  };
  const check = async (id, fn) => {
    try {
      const [ok, detail] = await fn();
      ok ? pass++ : fail++;
      log.push(`${ok ? "PASS" : "FAIL"} ${id} | ${detail}`);
    } catch (error) {
      fail++;
      log.push(`FAIL ${id} | ${String(error.message).split("\n")[0]}`);
    }
  };

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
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
      instances,
      emitResult(index, transcript, isFinal) {
        const rec = instances[index];
        const item = [{ transcript }];
        item.isFinal = isFinal;
        rec?.onresult?.({ results: [item] });
      },
    };
  });
  await page.goto(`${baseUrl}/index.html`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
  const photo = Buffer.from(
    await page.evaluate(() => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 3000, height: 4000 });
      canvas.getContext("2d").fillRect(100, 100, 500, 500);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }),
    "base64",
  );
  const pick = async (buffer = photo) => {
    await at("scan-file").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer }, { timeout: ACT });
  };
  const sentSize = () =>
    page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
      return [bitmap.width, bitmap.height];
    }, JSON.parse(requests.at(-1).body).contents[0].parts[0].inline_data.data);

  await check("S1", async () => {
    await tap("scan-button");
    await see("scan-dialog");
    await pick();
    await see("crop-send");
    const privacy = at("scan-privacy");
    const note = (await privacy.count()) === 1 &&
      (await privacy.evaluate((el) => {
        return el.getAttribute("role") === "alert" &&
          el.getAttribute("data-slot") === "alert" &&
          el.getAttribute("data-variant") === "warning" &&
          Boolean(el.querySelector("svg")) &&
          el.textContent.trim() === "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu." &&
          el.previousElementSibling.contains(document.querySelector('[data-role="scan-file"]'));
      }));
    await at("crop-send").evaluate((b) => (b.click(), b.click()));
    await see("scan-key-input");
    const before = requests.length;
    await at("scan-key-input").fill("k-uji");
    await tap("scan-key-save");
    await see("scan-row");
    const saved = await page.evaluate(() => localStorage.getItem("spkrt-gemini-key"));
    const sent = requests[0];
    return [
      note && before === 0 && requests.length === 1 && saved === "k-uji" && sent.headers["x-goog-api-key"] === "k-uji" && !sent.url.includes("key="),
      `catatan=${note} permintaan=${requests.length} baris=${await at("scan-row").count()}`,
    ];
  });

  await check("S2", async () => {
    const data = JSON.parse(requests[0].body).contents[0].parts[0].inline_data.data;
    const size = await sentSize();
    return [data.startsWith("/9j/") && Math.max(...size) <= 2000, `ukuran=${size}`];
  });

  await check("S13", async () => {
    await pick();
    await tap("crop-rotate");
    const next = requests.length + 1;
    await tap("crop-send");
    await idle(next);
    const [w, h] = await sentSize();
    return [w > h, `ukuran=${w}x${h}`];
  });

  await check("S7", async () => {
    mode = "abort";
    await pick();
    await tap("crop-send");
    await see("scan-retry");
    const message = await at("scan-error").textContent();
    mode = "ok";
    const again = requests.length + 1;
    await tap("scan-retry");
    await idle(again);
    mode = "hold";
    await pick();
    await tap("crop-send");
    await page.waitForFunction(
      () => {
        const skeleton = document.querySelector('[data-role="scan-skeleton"]');
        return Boolean(skeleton) &&
          skeleton.hidden === false &&
          Boolean(skeleton.querySelector('[data-slot="skeleton"]')) &&
          skeleton.textContent.includes("Membaca tabel");
      },
      null,
      { timeout: ACT },
    );
    await tap("scan-close");
    await at("scan-dialog").waitFor({ state: "detached", timeout: ACT });
    mode = "ok";
    release();
    await tap("scan-button");
    await see("scan-dialog");
    await idle(again + 1);
    await see("scan-row");
    return [message.includes("Periksa internet"), `galat="${message}" baris=${await at("scan-row").count()}`];
  });

  await check("S8", async () => {
    mode = "badkey";
    await pick();
    await tap("crop-send");
    await see("scan-key-input");
    mode = "ok";
    return [(await at("scan-row").count()) === 4, "input key tampil, baris lama utuh"];
  });

  await check("S15", async () => {
    await pick(Buffer.from("bukan gambar"));
    await see("scan-error");
    const message = await at("scan-error").textContent();
    return [message === "Foto tidak bisa dibuka." && (await at("scan-file").isEnabled()), `galat="${message}"`];
  });

  const code = (i) => at("row-kode").nth(i).textContent({ timeout: ACT });
  const matched = (target = page) =>
    target.waitForFunction(
      () => /^\d{10}$/.test(document.querySelectorAll('[data-role="row-kode"]')[1]?.textContent) &&
        document.querySelectorAll('[data-role="row-kode"]')[2]?.textContent === "Pilih kode",
      null,
      { timeout: 30000 },
    );
  const reopen = async (waitRow = true) => {
    await page.reload();
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
    await tap("scan-button");
    await see("scan-dialog");
    if (waitRow) await see("scan-row");
  };

  await check("S3", async () => {
    await matched();
    const warn = await at("scan-row").nth(2).locator(role("row-warn")).textContent();
    return [warn.includes("Perlu dicek"), `alpukat=${await code(1)} teh=${await code(2)}`];
  });

  const variantOf = (i) => at("row-kode").nth(i).getAttribute("data-variant");
  const drainAnimations = async (target) => {
    await target.evaluate(async (node) => {
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      for (let pass = 0; pass < 4; pass++) {
        await raf();
        await raf();
        const anims = node
          .getAnimations({ subtree: true })
          .filter((a) => a.playState !== "finished" && a.playState !== "idle");
        if (!anims.length) break;
        await Promise.all(anims.map((a) => a.finished.catch(() => {})));
      }
    });
  };
  // Kontras WCAG warna teks `text` terhadap latar `surface`; kanvas menerjemahkan oklab/oklch ke sRGB.
  const contrast = async (text, surface = text) => {
    await page.mouse.move(0, 0);
    await drainAnimations(surface);
    await drainAnimations(text);
    const colors = [
      await text.evaluate((n) => getComputedStyle(n).color),
      await surface.evaluate((n) => getComputedStyle(n).backgroundColor),
    ];
    return page.evaluate((values) => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const [a, b] = values.map((value) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, bl, alpha] = ctx.getImageData(0, 0, 1, 1).data;
        if (alpha !== 255) throw new Error(`warna tidak opak: ${value}`);
        const lin = [r, g, bl].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      });
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }, colors);
  };

  await check("warna", async () => {
    const [hijau, biru] = [await variantOf(1), await variantOf(2)];
    const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    const hasilTema = {};
    try {
      for (const modeName of ["light", "dark"]) {
        await page.evaluate((dark) => {
          document.documentElement.classList.toggle("dark", dark);
        }, modeName === "dark");
        const tombol = [];
        for (const i of [1, 2]) {
          const button = at("row-kode").nth(i);
          const color = await button.evaluate((n) => getComputedStyle(n).color);
          tombol.push({ color, rasio: await contrast(button) });
        }
        hasilTema[modeName] = tombol;
      }
    } finally {
      await page.evaluate((dark) => {
        document.documentElement.classList.toggle("dark", dark);
      }, wasDark);
    }
    const semuaLolos = Object.values(hasilTema).every((arr) => arr.every((p) => p.rasio >= 4.5));
    return [
      hijau === "success" &&
        biru === "default" &&
        semuaLolos,
      `kode=${hijau} kosong=${biru} kontras=${JSON.stringify(hasilTema)}`,
    ];
  });

  await check("S10", async () => {
    const fits = await at("scan-dialog").evaluate((n) => n.scrollWidth <= n.clientWidth);
    const heights = [];
    for (const value of ["row-toggle", "row-kode"]) heights.push(Math.round((await at(value).first().boundingBox()).height));
    const text = await at("scan-row").nth(1).innerText();
    return [fits && heights.every((h) => h >= 44) && /\bLK\b/.test(text) && /\bS\b/.test(text), `muat=${fits} tinggi=${heights}`];
  });

  await check("S6", async () => {
    await at("row-toggle").nth(1).click({ timeout: ACT });
    await at("detail-jenis").nth(1).fill("XYZ", { timeout: ACT });
    const text = await code(1);
    return [text === "Pilih kode" && (await at("scan-row").nth(1).locator(role("row-warn")).isVisible()), `kode=${text}`];
  });

  await check("S9", async () => {
    await reopen();
    const count = await at("scan-row").count();
    return [count === 4 && (await at("detail-jenis").nth(1).inputValue()) === "XYZ", `baris=${count}`];
  });

  await check("S14", async () => {
    await pick();
    await see("crop-send");
    const warned = await page.getByText("Baris lama akan diganti").isVisible();
    await tap("crop-retry");
    await tap("scan-clear");
    const armed = await at("scan-clear").textContent();
    await page.waitForTimeout(3200);
    await tap("scan-clear");
    const kept = await at("scan-row").count();
    await tap("scan-clear");
    const left = await at("scan-row").count();
    return [warned && armed === "Yakin hapus?" && kept === 4 && left === 0, `teks=${armed} sesudah=${kept}/${left}`];
  });

  await check("S12", async () => {
    await page.evaluate(() => localStorage.setItem("spkrt-scan-draft", "[{}]"));
    await reopen();
    return [(await at("scan-row").count()) === 1 && (await at("row-warn").isVisible()), "draf [{}]"];
  });

  await check("S12b", async () => {
    await page.evaluate(() => localStorage.setItem("spkrt-scan-draft", "{}"));
    await reopen(false);
    const rowCount = await at("scan-row").count();
    const errCount = await at("scan-error").count();
    return [rowCount === 0 && errCount === 0, `draf {} baris=${rowCount} galat=${errCount}`];
  });

  await check("S12c", async () => {
    await page.evaluate(() => {
      localStorage.setItem(
        "spkrt-scan-draft",
        JSON.stringify([
          {
            no: "1",
            jenis: "BERAS",
            kualitas: "LAHAP",
            jumlah: "2 KG",
            nilai: "25000",
            cara: "1",
            pasar: "1",
            kode: "0111001236",
            lk: { badge: "exact", label: "Hal. 1" },
            s: { badge: "exact", label: "Hal. 2" },
          },
        ]),
      );
    });
    await reopen();
    const rowCount = await at("scan-row").count();
    const kodeText = await code(0);
    const lkText = await at("scan-row").nth(0).locator(role("row-lk")).textContent();
    const sText = await at("scan-row").nth(0).locator(role("row-s")).textContent();
    const jenisVal = await at("detail-jenis").nth(0).inputValue();
    return [
      rowCount === 1 &&
        kodeText === "0111001236" &&
        lkText.includes("Hal. 1") &&
        sText.includes("Hal. 2") &&
        jenisVal === "BERAS",
      `baris=${rowCount} kode=${kodeText} lk=${lkText} s=${sText} jenis=${jenisVal}`,
    ];
  });

  await check("S16", async () => {
    // Kosongkan OPFS, cache, dan localStorage agar database harus diunduh ulang.
    await page.goto("about:blank");
    const session = await context.newCDPSession(page);
    await session.send("Storage.clearDataForOrigin", { origin: baseUrl, storageTypes: "all" });
    await session.detach();
    let open;
    const gate = new Promise((resolve) => (open = resolve));
    const hold = async (route) => (await gate, route.continue());
    await context.route("**/master-komoditas.sqlite", hold);
    try {
      await page.goto(`${baseUrl}/index.html`);
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
      await tap("scan-button");
      await see("scan-dialog");
      await pick();
      await tap("crop-send");
      await at("scan-key-input").fill("k-uji", { timeout: ACT });
      await tap("scan-key-save");
      await at("scan-row").nth(3).waitFor({ timeout: ACT });
      const before = await code(1);
      const variantBefore = await variantOf(1);
      const netral = variantBefore !== "success" && variantBefore !== "default";
      open();
      await matched();
      return [before === "Mencocokkan…" && netral, `sebelum=${before} variant=${variantBefore} netral=${netral}`];
    } finally {
      open();
      await context.unroute("**/master-komoditas.sqlite", hold);
    }
  });

  const consoleErrors = [];
  const onConsole = (m) => m.type() === "error" && consoleErrors.push(m.text());
  page.on("console", onConsole);
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("spkrt-scan-draft")));
  const openSheet = async (i) => {
    await at("row-kode").nth(i).click({ timeout: ACT });
    await see("cand-sheet");
  };

  await check("S4", async () => {
    await openSheet(2);
    await see("cand-option");
    const options = await at("cand-option").count();
    const height = Math.round((await at("cand-option").first().boundingBox()).height);
    const option = at("cand-option").first();
    const kode = option.locator(role("cand-kode"));
    const candKode = await kode.textContent({ timeout: ACT });
    const spans = await option.locator(":scope > span").allTextContents();
    const candNama = spans[1]?.trim() ?? "";
    const candNamaKual = spans[2]?.trim() ?? "";
    const kodeClass = await kode.getAttribute("class");
    const wasDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
    let kodeKontrasLight = 0;
    let kodeKontrasDark = 0;
    try {
      await page.evaluate(() => {
        document.documentElement.classList.remove("dark");
      });
      kodeKontrasLight = await contrast(kode, option);
      await page.evaluate(() => {
        document.documentElement.classList.add("dark");
      });
      kodeKontrasDark = await contrast(kode, option);
    } finally {
      await page.evaluate((dark) => {
        document.documentElement.classList.toggle("dark", dark);
      }, wasDark);
    }
    const bagus = kodeKontrasLight >= 4.5 && kodeKontrasDark >= 4.5;
    const text = await option.innerText();
    const badges = await option.locator('[data-slot="badge"]').count();
    const view = /^\d{10}$/.test(candKode) && candNama.length > 0 && candNamaKual.length > 0 && /\bfont-mono\b/.test(kodeClass) && bagus &&
      text.includes(candNama) && text.includes(candNamaKual) && /\bLK\b/.test(text) && /\bS\b/.test(text) && badges === 2;
    await option.click({ timeout: ACT });
    await at("cand-sheet").waitFor({ state: "detached", timeout: ACT });
    const row = (await draft())[2];
    const pages = [];
    for (const side of ["lk", "s"]) pages.push(await at("scan-row").nth(2).locator(role(`row-${side}`)).textContent());
    const full = ["lk", "s"].every((side, n) => row[side].badge === "none" || pages[n].includes(row[side].label));
    return [
      options > 5 && height >= 44 && view && (await code(2)) === candKode && row.kode === candKode && full,
      `calon=${options} tinggi=${height} butir2=${view} kontrasLight=${kodeKontrasLight.toFixed(2)} kontrasDark=${kodeKontrasDark.toFixed(2)} badge=${badges} kode=${await code(2)} hal=${pages.join(" | ")}`,
    ];
  });

  await check("butir8", async () => {
    await openSheet(3);
    const meta = await at("cand-sheet").evaluate((n) => {
      const handleEl = n.querySelector(':scope > [aria-hidden="true"]');
      return {
        side: n.getAttribute("data-side"),
        slot: n.getAttribute("data-slot"),
        handleCount: n.querySelectorAll(':scope > [aria-hidden="true"]').length,
        handleSmHidden: Boolean(handleEl?.className.split(/\s+/).includes("sm:hidden")),
      };
    });
    const manualVariant = await at("cand-manual").getAttribute("data-variant");
    await page.keyboard.press("Escape");
    await at("cand-sheet").waitFor({ state: "detached", timeout: ACT });
    return [
      meta.slot === "sheet-content" && meta.side === "bottom" && meta.handleCount === 1 && meta.handleSmHidden && manualVariant === "default",
      `meta=${JSON.stringify(meta)} manual=${manualVariant}`,
    ];
  });

  await check("S5", async () => {
    const openManual = async () => {
      await openSheet(3);
      await tap("cand-manual");
      await see("picker-dialog");
    };
    const gone = () => at("picker-dialog").waitFor({ state: "detached", timeout: ACT });
    const inPicker = (value) => at("picker-dialog").locator(role(value));
    await openManual();
    await inPicker("search-input").waitFor({ state: "visible", timeout: ACT });
    const pickerScanCount = await inPicker("scan-button").count();
    const pickerMicCount = await inPicker("mic-button").count();
    const pickerHintCount = await inPicker("scan-hint").count();
    const pickerInputPr = await inPicker("search-input").evaluate((n) => parseFloat(getComputedStyle(n).paddingRight) || 0);
    await inPicker("search-input").fill("kelapa muda", { timeout: ACT });
    await inPicker("komoditas-row").first().click({ timeout: 15000 });
    const row = at("kualitas-modal").locator(role("kualitas-row")).first();
    await row.waitFor({ timeout: ACT });
    const kom = await at("kualitas-modal").locator(role("komoditas-code")).textContent();
    const kual = await row.locator(role("kualitas-kode")).textContent();
    await row.locator(role("pick-kualitas")).click({ timeout: ACT });
    await gone();
    const picked = await code(3);
    await openManual();
    await tap("picker-close");
    await gone();
    const closed = await code(3);
    await openManual();
    await page.keyboard.press("Escape");
    await gone();
    const escaped = await code(3);
    const scanOpen = await at("scan-dialog").evaluate((d) => d.hasAttribute("data-open"));
    return [
      pickerScanCount === 0 &&
        pickerMicCount === 1 &&
        pickerHintCount === 0 &&
        pickerInputPr >= 44 &&
        pickerInputPr < 88 &&
        picked === kom + kual &&
        closed === picked &&
        escaped === picked &&
        scanOpen,
      `pickerScan=${pickerScanCount} pickerMic=${pickerMicCount} pickerHint=${pickerHintCount} pickerInputPr=${pickerInputPr} pilih=${picked} harapan=${kom + kual} close=${closed} esc=${escaped} scan=${scanOpen}`,
    ];
  });

  await check("S5b", async () => {
    const openManual = async () => {
      await openSheet(3);
      await tap("cand-manual");
      await see("picker-dialog");
    };
    const gone = () => at("picker-dialog").waitFor({ state: "detached", timeout: ACT });
    const inPicker = (value) => at("picker-dialog").locator(role(value));
    await openManual();
    await inPicker("search-input").waitFor({ state: "visible", timeout: ACT });
    const pickerScanCount = await inPicker("scan-button").count();
    await inPicker("search-input").fill("tempe murni", { timeout: ACT });
    const qualBtn = at("picker-dialog").locator('[data-role="hasil-kualitas"][data-kode="0117171028"]');
    await qualBtn.waitFor({ state: "visible", timeout: 15000 });
    const pickBtn = qualBtn.locator("..").locator(role("pick-hasil"));
    await pickBtn.waitFor({ state: "visible", timeout: ACT });
    const pickMeta = await pickBtn.evaluate((el) => ({
      text: el.textContent?.trim() ?? "",
      height: el.getBoundingClientRect().height,
      insideMainBtn: Boolean(el.closest('[data-role="hasil-kualitas"]')),
      noHScroll: document.documentElement.scrollWidth <= window.innerWidth,
    }));
    await pickBtn.click({ timeout: ACT });
    await gone();
    const picked = await code(3);
    const scanOpen = await at("scan-dialog").evaluate((d) => d.hasAttribute("data-open"));
    return [
      pickerScanCount === 0 &&
        pickMeta.text === "Pilih" &&
        Math.round(pickMeta.height) >= 44 &&
        !pickMeta.insideMainBtn &&
        pickMeta.noHScroll &&
        picked === "0117171028" &&
        scanOpen,
      `pickerScan=${pickerScanCount} teks=${JSON.stringify(pickMeta.text)} tinggi=${pickMeta.height.toFixed(1)}px diDalamUtama=${pickMeta.insideMainBtn} noHScroll=${pickMeta.noHScroll} kode=${picked} scan=${scanOpen}`,
    ];
  });

  await check("S5c", async () => {
    const openManual = async () => {
      await openSheet(3);
      await tap("cand-manual");
      await see("picker-dialog");
    };
    const gone = () => at("picker-dialog").waitFor({ state: "detached", timeout: ACT });
    const inPicker = (value) => at("picker-dialog").locator(role(value));
    await openManual();
    await page.evaluate(() => localStorage.setItem("spkrt-voice-info", "1"));
    const baseIdx = await page.evaluate(() => window.__voiceMock.instances.length);
    await inPicker("mic-button").click({ timeout: ACT });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT },
    );
    // Sheet bawah masih naik saat `data-open` baru dipasang: ukur sesudah animasinya selesai.
    await page.waitForFunction(
      () => {
        const dlg = document.querySelector('[data-role="voice-dialog"]');
        return Boolean(dlg) && dlg.getAnimations().length === 0 && dlg.getBoundingClientRect().bottom <= window.innerHeight + 0.5;
      },
      null,
      { timeout: ACT },
    );
    const dialogMeta = await page.evaluate(() => {
      const dlg = document.querySelector('[data-role="voice-dialog"]');
      const rect = dlg?.getBoundingClientRect();
      const midX = rect ? rect.left + rect.width / 2 : -1;
      const midY = rect ? rect.top + rect.height / 2 : -1;
      const hit = rect && rect.height > 0 ? document.elementFromPoint(midX, midY) : null;
      return {
        open: Boolean(dlg?.hasAttribute("data-open")),
        height: rect?.height ?? 0,
        hitInside: Boolean(dlg && hit && dlg.contains(hit)),
        auraCount: dlg?.querySelectorAll('[data-role="voice-aura"]').length ?? 0,
      };
    });
    await page.evaluate((idx) => window.__voiceMock.emitResult(idx, "tempe murni", true), baseIdx);
    const qualBtn = at("picker-dialog").locator('[data-role="hasil-kualitas"][data-kode="0117171028"]');
    await qualBtn.waitFor({ state: "visible", timeout: 15000 });
    const afterFinal = await page.evaluate(() => ({
      voiceOpen: Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      pickerOpen: Boolean(document.querySelector('[data-role="picker-dialog"]')?.hasAttribute("data-open")),
      inputVal: document.querySelector('[data-role="picker-dialog"] [data-role="search-input"]')?.value ?? null,
    }));
    const pickBtn = qualBtn.locator("..").locator(role("pick-hasil"));
    await pickBtn.click({ timeout: ACT });
    await gone();
    const picked = await code(3);
    const scanOpen = await at("scan-dialog").evaluate((d) => d.hasAttribute("data-open"));
    return [
      dialogMeta.open &&
        dialogMeta.height > 0 &&
        dialogMeta.hitInside &&
        dialogMeta.auraCount === 1 &&
        !afterFinal.voiceOpen &&
        afterFinal.pickerOpen &&
        afterFinal.inputVal === "tempe murni" &&
        picked === "0117171028" &&
        scanOpen,
      `${JSON.stringify({ dialogMeta, afterFinal, picked, scanOpen })}`,
    ];
  });

  await check("S5d", async () => {
    const openManual = async () => {
      await openSheet(3);
      await tap("cand-manual");
      await see("picker-dialog");
    };
    const gone = () => at("picker-dialog").waitFor({ state: "detached", timeout: ACT });
    const inPicker = (value) => at("picker-dialog").locator(role(value));
    await openManual();
    await page.evaluate(() => localStorage.setItem("spkrt-voice-info", "1"));
    const idx1 = await page.evaluate(() => window.__voiceMock.instances.length);
    await inPicker("mic-button").click({ timeout: ACT });
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      null,
      { timeout: ACT },
    );
    await page.keyboard.press("Escape");
    await page
      .waitForFunction(
        () => !document.querySelector('[data-role="voice-dialog"]'),
        null,
        { timeout: ACT },
      )
      .catch(() => {});
    await page
      .waitForFunction(
        (i) => window.__voiceMock.instances[i]?.aborted === true,
        idx1,
        { timeout: ACT },
      )
      .catch(() => {});
    const afterEsc = await page.evaluate((i) => ({
      voiceOpen: Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
      pickerOpen: Boolean(document.querySelector('[data-role="picker-dialog"]')?.hasAttribute("data-open")),
      aborted: window.__voiceMock.instances[i]?.aborted ?? false,
    }), idx1);

    let afterClose = { pickerExists: true, aborted: false };
    if (afterEsc.pickerOpen) {
      const idx2 = await page.evaluate(() => window.__voiceMock.instances.length);
      await inPicker("mic-button").click({ timeout: ACT });
      await page.waitForFunction(
        () => Boolean(document.querySelector('[data-role="voice-dialog"]')?.hasAttribute("data-open")),
        null,
        { timeout: ACT },
      );
      await page.evaluate(() => document.querySelector('[data-role="picker-close"]').click());
      await gone();
      afterClose = await page.evaluate((i) => ({
        pickerExists: Boolean(document.querySelector('[data-role="picker-dialog"]')),
        aborted: window.__voiceMock.instances[i]?.aborted ?? false,
      }), idx2);
    }
    return [
      !afterEsc.voiceOpen &&
        afterEsc.pickerOpen &&
        afterEsc.aborted &&
        !afterClose.pickerExists &&
        afterClose.aborted,
      `${JSON.stringify({ afterEsc, afterClose })}`,
    ];
  });

  await check("S6b", async () => {
    await at("row-toggle").nth(1).click({ timeout: ACT });
    await at("detail-jenis").nth(1).fill("XYZ", { timeout: ACT });
    await at("detail-jenis").nth(1).fill("ALPUKAT", { timeout: ACT });
    const raw = (await draft())[1];
    const stored = raw.candidates?.length ?? 0;
    await openSheet(1);
    await see("cand-option");
    const options = await at("cand-option").count();
    const text = await code(1);
    await page.keyboard.press("Escape");
    await at("cand-sheet").waitFor({ state: "detached", timeout: ACT });
    return [!("candidates" in raw) && stored === 0 && options >= 1 && text === "Pilih kode", `tersimpan=${stored} calon=${options} kode=${text}`];
  });

  await check("cand-filter", async () => {
    await at("detail-jenis").nth(1).fill("WAFER", { timeout: ACT });
    await at("detail-kualitas").nth(1).fill("", { timeout: ACT });
    await openSheet(1);
    await see("cand-option");
    const fewCount = await at("cand-option").count();
    const fewFilter = await at("cand-filter").count();
    await page.keyboard.press("Escape");
    await at("cand-sheet").waitFor({ state: "detached", timeout: ACT });

    await at("detail-jenis").nth(1).fill("TEH", { timeout: ACT });
    await reopen();
    await openSheet(1);
    await see("cand-option");
    await see("cand-filter");
    await drainAnimations(at("cand-sheet"));
    const initialCount = await at("cand-option").count();
    const filter = at("cand-filter");
    const filterMeta = await filter.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return {
        type: el.type,
        label: el.getAttribute("aria-label"),
        height: Math.round(box.height),
        mono: el.className.split(/\s+/).includes("font-mono") && /mono/i.test(getComputedStyle(el).fontFamily),
        y: box.y,
      };
    });
    const listY = await at("cand-option").first().evaluate((el) => el.getBoundingClientRect().y);
    const scrollCheck = await at("cand-sheet").evaluate((modalBox) => {
      const list = modalBox.querySelector(".overflow-y-auto");
      const heading = modalBox.querySelector('[data-slot="sheet-title"], h2, h3');
      const filterEl = modalBox.querySelector('[data-role="cand-filter"]');
      const manual = modalBox.querySelector('[data-role="cand-manual"]');
      if (!list) return { hasList: false };
      list.scrollTop = 200;
      const inView = (node) => {
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
      };
      return {
        hasList: true,
        listScrolled: list.scrollTop > 0,
        boxScrolled: modalBox.scrollTop === 0,
        fits: modalBox.scrollWidth <= modalBox.clientWidth,
        headingVisible: inView(heading),
        filterVisible: inView(filterEl),
        manualVisible: inView(manual),
      };
    });
    await filter.fill("zzzxxx999", { timeout: ACT });
    const emptyCount = await at("cand-option").count();
    const emptyNote = await at("cand-sheet").getByText("Tidak ada calon yang cocok.").isVisible();
    const manualOnEmpty = await at("cand-manual").isVisible();
    await filter.fill("sari murni", { timeout: ACT });
    const filteredCount = await at("cand-option").count();
    const firstMatch = at("cand-option").first();
    const pickedKode = await firstMatch.locator(role("cand-kode")).textContent({ timeout: ACT });
    await firstMatch.click({ timeout: ACT });
    await at("cand-sheet").waitFor({ state: "detached", timeout: ACT });
    const appliedKode = await code(1);
    return [
      fewCount >= 1 &&
        fewCount <= 5 &&
        fewFilter === 0 &&
        initialCount > 5 &&
        filterMeta.type === "search" &&
        filterMeta.label === "Cari di daftar calon" &&
        filterMeta.height >= 44 &&
        filterMeta.mono &&
        filterMeta.y < listY &&
        scrollCheck.hasList &&
        scrollCheck.listScrolled &&
        scrollCheck.boxScrolled &&
        scrollCheck.fits &&
        scrollCheck.headingVisible &&
        scrollCheck.filterVisible &&
        scrollCheck.manualVisible &&
        emptyCount === 0 &&
        emptyNote &&
        manualOnEmpty &&
        filteredCount >= 1 &&
        filteredCount < initialCount &&
        appliedKode === pickedKode,
      `few=${fewCount}/${fewFilter} awal=${initialCount} saring=${filteredCount} kosong=${emptyCount}/${emptyNote}/${manualOnEmpty} gulir=${JSON.stringify(scrollCheck)} kode=${appliedKode}`,
    ];
  });

  await check("S11", async () => [!errors.length && !consoleErrors.length, [...errors, ...consoleErrors].join(" ; ") || "bersih"]);
  page.off("console", onConsole);

  await check("butir3-galat", async () => {
    await page.goto("about:blank");
    const session = await context.newCDPSession(page);
    await session.send("Storage.clearDataForOrigin", { origin: baseUrl, storageTypes: "all" });
    await session.detach();
    const block = (route) => route.abort();
    await context.route("**/master-komoditas.sqlite", block);
    try {
      await page.goto(`${baseUrl}/index.html`);
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 15000 });
      await tap("scan-button");
      await see("scan-dialog");
      await pick();
      await tap("crop-send");
      await at("scan-key-input").fill("k-uji", { timeout: ACT });
      await tap("scan-key-save");
      await page.getByText("Gagal mencocokkan kode:").waitFor({ timeout: 40000 });
      const codes = await at("row-kode").allTextContents();
      const stored = (await draft()).map((row) => row.kode);
      return [codes.length === 4 && codes.every((t) => t === "Pilih kode") && stored.every((k) => k === null), `kode=${codes} draf=${stored}`];
    } finally {
      await context.unroute("**/master-komoditas.sqlite", block);
    }
  });

  await check("R1 foto lama tidak terkirim saat crop baru terbuka", async () => {
    await page.evaluate(() => localStorage.removeItem("spkrt-gemini-key"));
    await reopen();
    await pick();
    await tap("crop-send");
    await see("scan-key-input");
    await pick();
    await see("crop-send");
    const before = requests.length;
    await at("scan-key-input").fill("k-uji", { timeout: ACT });
    await tap("scan-key-save");
    await page.waitForTimeout(1500);
    return [requests.length === before, `permintaan=${requests.length - before}`];
  });

  await check("R2 yang terkirim sama dengan kotak crop", async () => {
    await page.evaluate(() => localStorage.setItem("spkrt-gemini-key", "k-uji"));
    await reopen();
    await pick();
    await see("crop-send");
    // Kotak digeser tanpa pointerup, seperti pointercancel atau ketukan Kirim dengan jari kedua.
    await at("crop-br").evaluate((handle) => {
      const area = handle.parentElement.querySelector("canvas").getBoundingClientRect();
      handle.hasPointerCapture = () => true;
      handle.dispatchEvent(new PointerEvent("pointermove", { clientX: area.left + area.width / 4, clientY: area.top + area.height / 4 }));
    });
    const next = requests.length + 1;
    await tap("crop-send");
    await idle(next);
    const size = await sentSize();
    return [Math.max(...size) <= 1100, `ukuran=${size}`];
  });

  await check("R3 key baru menang atas key lama bila setItem gagal", async () => {
    await page.evaluate(() => {
      localStorage.setItem("spkrt-gemini-key", "k-lama");
      Storage.prototype.setItem = () => {
        throw new Error("penuh");
      };
    });
    mode = "badkey";
    await pick();
    await tap("crop-send");
    await see("scan-key-input");
    mode = "ok";
    const before = requests.length;
    await at("scan-key-input").fill("k-baru", { timeout: ACT });
    await tap("scan-key-save");
    const end = Date.now() + ACT;
    while (requests.length === before && Date.now() < end) await page.waitForTimeout(50);
    const sent = requests.at(-1).headers["x-goog-api-key"];
    return [requests.length > before && sent === "k-baru", `header=${sent}`];
  });

  await check("S17", async () => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new Error("penuh");
      };
    });
    await reopen();
    await pick();
    await tap("crop-send");
    await page.getByText("Draf tidak tersimpan di perangkat.").waitFor({ timeout: ACT });
    return [(await at("scan-row").count()) === 4, "baris tampil, pemberitahuan ada"];
  });

  log.push(`${errors.length ? "FAIL" : "PASS"} G1 tanpa pageerror | ${errors.join(" ; ")}`);
  errors.length ? fail++ : pass++;
  log.push(`RESULT scan_scenario checks=${pass + fail} pass=${pass} fail=${fail}`);
  return { pass, fail, logText: log.join("\n") + "\n", allowBrowserErrors: true };
}
