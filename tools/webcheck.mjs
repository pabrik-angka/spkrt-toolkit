// CLI uji web (webcheck): satu perintah untuk mode `spike` (harness spike_db.html),
// `check` (inspeksi path lokal atau URL http/https), dan `run` (skenario E2E .mjs).
// Kode keluar: 0 lulus, 1 ada yang gagal/error, 2 lingkungan/argumen bermasalah.
//
// Pemakaian:
//   node tools/webcheck.mjs [spike] [skenario,skenario,...]
//   node tools/webcheck.mjs check <path-atau-url> [--click sel] [--fill sel=val] [--wait-for sel] [--wait-text txt] [--reload-offline] [--timeout ms]
//   node tools/webcheck.mjs run <path-skenario.mjs>
// Semua mode menerima `--root <folder>`: folder di dalam repo yang dilayani server, mis. `--root dist`.
//   Prioritas: --root, lalu WEBCHECK_ROOT, lalu akar repo.
// Env: WEBCHECK_PW_DIR (folder Playwright, default <home>/spike-runner),
//      WEBCHECK_TIMEOUT_MS (batas per skenario/check, default 90000).
// Artefak: tmp/webcheck/ (Playwright dimuat dari LUAR repo; Zero Build D-001).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseWebcheckArgs, chooseRoot } from "./webcheck-args.mjs";
import { startStaticServer } from "./webcheck-server.mjs";
import {
  summarizeScenario,
  formatReport,
  exitCodeFor,
  summarizeCheck,
  formatCheckReport,
  exitCodeForCheck,
  isFavicon404,
  shouldIgnoreConsoleError,
  summarizeRunResult,
} from "./webcheck-report.mjs";
import { ensureSpikeData, EnvError } from "./webcheck-data.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACT_REL = "tmp/webcheck";
const HARNESS = "tests/browser/spike_db.html";
const SCENARIO_TIMEOUT_MS = Number(process.env.WEBCHECK_TIMEOUT_MS) || 90000;
const TOTAL_DEADLINE_MS = 330000;
const WATCHDOG_MS = 10000;
const CLOSE_TIMEOUT_MS = 10000;
const PW_DIR_RAW = process.env.WEBCHECK_PW_DIR || path.join(os.homedir(), "spike-runner") + path.sep;

function loadPlaywright(pwDirRaw) {
  const dir = pwDirRaw.replace(/[\\/]*$/, "/");
  try {
    return createRequire(dir)("playwright");
  } catch (error) {
    if (error?.code !== "MODULE_NOT_FOUND") throw error;
    throw new EnvError(
      `Playwright tidak ditemukan di ${pwDirRaw}\n` +
        `  cd ${pwDirRaw}\n` +
        `  npm install playwright@1.52.0\n` +
        `  npx playwright install chromium\n` +
        `  (butuh persetujuan user; jangan dipasang ke P:\\ (EBADF/EPERM))`,
    );
  }
}

// Menunggu promise paling lama `ms`; galat ditelan (dipakai untuk pembersihan).
function settleWithin(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return Promise.race([Promise.resolve(promise).catch(() => {}), timeout]).finally(() => clearTimeout(timer));
}

async function launch(chromium, profile) {
  try {
    return await chromium.launchPersistentContext(profile, { channel: "chromium", headless: true, timeout: 30000 });
  } catch (error) {
    if (/Executable doesn't exist/i.test(String(error?.message))) {
      throw new EnvError(
        "Chromium tidak terpasang untuk Playwright.\n" +
          "  npx playwright install chromium   (jalankan di folder Playwright; butuh persetujuan user)",
      );
    }
    throw error;
  }
}

function browserLabel(userAgent) {
  const m = /Chrome\/([\d.]+)/.exec(userAgent ?? "");
  return m ? `Chromium ${m[1]} headless` : "Chromium (versi tidak diketahui)";
}

function attachSignals(page) {
  const extra = [];
  const failedResponses = [];
  page.on("pageerror", (e) => extra.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (shouldIgnoreConsoleError({ text: m.text(), url: m.location()?.url })) return;
    extra.push(`console.error: ${m.text()}`);
  });
  page.on("requestfailed", (r) => extra.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`.trim()));
  page.on("response", (res) => {
    if (res.status() < 400 || isFavicon404(res.url(), res.status())) return;
    failedResponses.push(`${res.status()} ${res.url()}`);
  });
  return { extra, failedResponses };
}

function writeScenarioArtifacts(artifactDir, result, logText) {
  fs.mkdirSync(artifactDir, { recursive: true });
  const parts = [logText ?? "(log tidak terbaca)"];
  if (result.error) parts.push(`--- error runner ---\n${result.error}`);
  if (result.extra.length) parts.push(`--- sinyal browser ---\n${result.extra.join("\n")}`);
  fs.writeFileSync(path.join(artifactDir, `${result.scenario}.log`), parts.join("\n") + "\n");
}

function slugifyTarget(raw) {
  const clean = raw.replace(/^https?:\/\//i, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `check-${(clean || "page").slice(0, 60).toLowerCase()}`;
}

// Hanya nilai --root yang divalidasi; WEBCHECK_ROOT dan akar repo dipakai seperti sebelumnya.
function resolveServerRoot(flagRoot) {
  const dir = path.resolve(ROOT, chooseRoot(flagRoot, process.env.WEBCHECK_ROOT));
  if (flagRoot == null) return dir;
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new EnvError(`folder --root tidak ditemukan: ${flagRoot}`);
  const rel = path.relative(fs.realpathSync(ROOT), fs.realpathSync(dir));
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new EnvError(`folder --root di luar repo: ${flagRoot}`);
  }
  return dir;
}

async function withCleanup({ needServer, serverRoot }, fn) {
  const artifactDir = path.join(ROOT, ARTIFACT_REL);
  fs.rmSync(artifactDir, { recursive: true, force: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "webcheck-profile-"));
  const server = needServer ? await startStaticServer(serverRoot) : null;
  try {
    return await fn({ artifactDir, profile, server });
  } finally {
    if (server) await settleWithin(server.close(), CLOSE_TIMEOUT_MS);
    try {
      fs.rmSync(profile, { recursive: true, force: true });
    } catch (e) {
      console.error(`PERINGATAN: profil sementara tidak terhapus: ${profile} (${e.message})`);
    }
  }
}

async function runSpikeScenario({ chromium, profile, baseUrl, scenario, timeout, artifactDir }) {
  let context = null;
  let page = null;
  let spike = null;
  let error = null;
  let userAgent = null;
  let extra = [];
  try {
    context = await launch(chromium, profile);
    page = context.pages()[0] ?? (await context.newPage());
    ({ extra } = attachSignals(page));
    userAgent = await page.evaluate(() => navigator.userAgent).catch(() => null);
    await page.goto(`${baseUrl}/${HARNESS}?s=${encodeURIComponent(scenario)}`, { waitUntil: "load", timeout });
    await page.waitForFunction(() => window.__spike, null, { timeout });
    spike = await page.evaluate(() => window.__spike);
  } catch (e) {
    if (e instanceof EnvError) throw e;
    error = String(e?.message ?? e).split("\n")[0];
  }
  try {
    const logText = page ? await page.locator("#log").textContent({ timeout: 2000 }).catch(() => null) : null;
    const result = summarizeScenario({ scenario, logText, spike, extra, error });
    if (!result.ok) {
      writeScenarioArtifacts(artifactDir, result, logText);
      if (page) await page.screenshot({ path: path.join(artifactDir, `${scenario}.png`), fullPage: true, timeout: 10000 }).catch(() => {});
    }
    return { result, userAgent };
  } finally {
    if (context) await settleWithin(context.close(), CLOSE_TIMEOUT_MS);
  }
}

async function executeSpike(scenarios, started, serverRoot) {
  await ensureSpikeData({ root: ROOT });
  const { chromium } = loadPlaywright(PW_DIR_RAW);
  const results = [];
  let browser = "Chromium (belum dijalankan)";
  let baseUrl = "http://127.0.0.1";

  await withCleanup({ needServer: true, serverRoot }, async ({ artifactDir, profile, server }) => {
    baseUrl = server.url;
    for (const scenario of scenarios) {
      const remaining = TOTAL_DEADLINE_MS - (Date.now() - started);
      if (remaining <= 0) {
        results.push(summarizeScenario({ scenario, logText: null, spike: null, extra: [], error: "batas waktu total tercapai" }));
        continue;
      }
      const timeout = Math.min(SCENARIO_TIMEOUT_MS, remaining);
      const { result, userAgent } = await runSpikeScenario({ chromium, profile, baseUrl: server.url, scenario, timeout, artifactDir });
      if (userAgent) browser = browserLabel(userAgent);
      results.push(result);
    }
  });

  console.log(formatReport(results, { baseUrl, browser, artifactDir: ARTIFACT_REL }));
  process.exitCode = exitCodeFor(results);
}

async function runCheckSteps(page, steps, timeout) {
  for (const step of steps) {
    if (step.type === "click") {
      await page.locator(step.selector).first().click({ timeout });
    } else if (step.type === "fill") {
      await page.locator(step.selector).first().fill(step.value, { timeout });
    } else if (step.type === "waitFor") {
      await page.locator(step.selector).first().waitFor({ state: "visible", timeout });
    } else if (step.type === "waitText") {
      await page.waitForFunction((t) => Boolean(document.body?.innerText?.includes(t)), step.text, { timeout });
    }
  }
}

async function executeCheck(parsed, serverRoot) {
  const { chromium } = loadPlaywright(PW_DIR_RAW);
  const timeout = parsed.timeoutMs ?? SCENARIO_TIMEOUT_MS;
  const slug = slugifyTarget(parsed.target);
  const artifactBaseRel = `${ARTIFACT_REL}/${slug}`;

  const { result, browser } = await withCleanup({ needServer: !parsed.isUrl, serverRoot }, async ({ artifactDir, profile, server }) => {
    const url = parsed.isUrl ? parsed.target : `${server.url}/${parsed.target}`;
    let context = null;
    let page = null;
    let status = null;
    let title = "";
    let domText = null;
    let error = null;
    let userAgent = null;
    let signals = { extra: [], failedResponses: [] };

    try {
      context = await launch(chromium, profile);
      page = context.pages()[0] ?? (await context.newPage());
      signals = attachSignals(page);
      userAgent = await page.evaluate(() => navigator.userAgent).catch(() => null);
      const resp = await page.goto(url, { waitUntil: "load", timeout });
      status = resp?.status() ?? null;
      await runCheckSteps(page, parsed.steps, timeout);
      if (parsed.reloadOffline) {
        await page
          .evaluate(() =>
            navigator.serviceWorker
              ?.getRegistration?.()
              .then((reg) => (reg ? Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 3000))]) : null)),
          )
          .catch(() => {});
        await context.setOffline(true);
        const offResp = await page.reload({ waitUntil: "load", timeout });
        status = offResp?.status() ?? status;
      }
    } catch (e) {
      if (e instanceof EnvError) throw e;
      error = String(e?.message ?? e).split("\n")[0];
    }

    try {
      if (page) {
        title = (await settleWithin(page.title().catch(() => ""), 3000)) ?? "";
        domText = (await settleWithin(page.evaluate(() => document.body?.innerText ?? "").catch(() => null), 3000)) ?? null;
      }
      const summary = summarizeCheck({
        target: url,
        status,
        title,
        domText,
        extra: signals.extra,
        failedResponses: signals.failedResponses,
        error,
      });
      fs.mkdirSync(artifactDir, { recursive: true });
      const baseAbs = path.join(artifactDir, slug);
      fs.writeFileSync(`${baseAbs}.dom.txt`, (domText ?? "") + "\n");
      const logParts = [
        `target: ${url}`,
        `status: ${status ?? "-"}`,
        `title: ${title}`,
        error ? `error: ${error}` : null,
        signals.extra.length ? `--- sinyal browser ---\n${signals.extra.join("\n")}` : null,
        signals.failedResponses.length ? `--- http errors ---\n${signals.failedResponses.join("\n")}` : null,
      ].filter(Boolean);
      fs.writeFileSync(`${baseAbs}.log`, logParts.join("\n") + "\n");
      if (page) await page.screenshot({ path: `${baseAbs}.png`, fullPage: true, timeout: 10000 }).catch(() => {});
      return { result: summary, browser: browserLabel(userAgent) };
    } finally {
      if (context) await settleWithin(context.close(), CLOSE_TIMEOUT_MS);
    }
  });

  console.log(formatCheckReport(result, { browser, artifactBase: artifactBaseRel }));
  process.exitCode = exitCodeForCheck(result);
}

async function executeRun(parsed, serverRoot) {
  const absScript = path.resolve(ROOT, parsed.scriptPath);
  if (!fs.existsSync(absScript)) throw new EnvError(`skenario tidak ditemukan: ${parsed.scriptPath}`);
  const mod = await import(pathToFileURL(absScript).href);
  if (typeof mod.run !== "function") {
    throw new EnvError(`modul skenario harus mengekspor fungsi run(): ${parsed.scriptPath}`);
  }
  const scenarioName = mod.name || path.basename(parsed.scriptPath, path.extname(parsed.scriptPath));
  const { chromium } = loadPlaywright(PW_DIR_RAW);
  let browser = "Chromium (belum dijalankan)";
  let baseUrl = "http://127.0.0.1";
  let result;

  await withCleanup({ needServer: true, serverRoot }, async ({ artifactDir, profile, server }) => {
    baseUrl = server.url;
    let context = null;
    let page = null;
    let out = null;
    let error = null;
    let signals = { extra: [], failedResponses: [] };
    try {
      context = await launch(chromium, profile);
      page = context.pages()[0] ?? (await context.newPage());
      signals = attachSignals(page);
      const ua = await page.evaluate(() => navigator.userAgent).catch(() => null);
      if (ua) browser = browserLabel(ua);
      out = await mod.run({ page, context, baseUrl: server.url, root: ROOT, timeout: SCENARIO_TIMEOUT_MS });
    } catch (e) {
      if (e instanceof EnvError) throw e;
      error = String(e?.message ?? e).split("\n")[0];
    }
    try {
      const allExtra = [...signals.extra, ...signals.failedResponses.map((h) => `http: ${h}`)];
      result = summarizeRunResult({ scenario: scenarioName, out, extra: allExtra, error });
      if (!result.ok) {
        writeScenarioArtifacts(artifactDir, result, out?.logText ?? null);
        if (page) await page.screenshot({ path: path.join(artifactDir, `${scenarioName}.png`), fullPage: true, timeout: 10000 }).catch(() => {});
      }
    } finally {
      if (context) await settleWithin(context.close(), CLOSE_TIMEOUT_MS);
    }
  });

  console.log(formatReport([result], { baseUrl, browser, artifactDir: ARTIFACT_REL }));
  process.exitCode = exitCodeFor([result]);
}

async function runAll() {
  const started = Date.now();
  const parsed = parseWebcheckArgs(process.argv.slice(2));
  const serverRoot = resolveServerRoot(parsed.root);
  if (parsed.mode === "spike") return executeSpike(parsed.scenarios, started, serverRoot);
  if (parsed.mode === "check") return executeCheck(parsed, serverRoot);
  if (parsed.mode === "run") return executeRun(parsed, serverRoot);
}

// Pengawas: bila proses belum selesai sendiri sesudah laporan, ada handle bocor. Timer ini tidak
// menahan proses (unref); jalur normal tidak memakai process.exit.
function armWatchdog() {
  setTimeout(() => {
    console.error(`PERINGATAN: proses belum selesai ${WATCHDOG_MS / 1000} detik setelah laporan (handle bocor?)`);
    process.exit(2);
  }, WATCHDOG_MS).unref();
}

try {
  await runAll();
} catch (error) {
  if (error instanceof EnvError) {
    console.log(`ENV ERROR: ${error.message}`);
  } else {
    console.error(error?.stack ?? String(error));
  }
  process.exitCode = 2;
}
armWatchdog();
