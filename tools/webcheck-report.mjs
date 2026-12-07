// Fungsi murni untuk ringkasan dan laporan uji web (webcheck). Tanpa I/O.
const MAX_FAIL_LINES = 20;
const MAX_EXTRA = 10;

export function summarizeScenario({ scenario, logText, spike, extra, error }) {
  const failLines = (logText ?? "")
    .split(/\r?\n/)
    .filter((l) => l.startsWith("FAIL ") || l.startsWith("FATAL "));
  let err = error ?? null;
  if (spike == null && err === null) {
    err = "window.__spike tidak pernah terisi (halaman tidak selesai)";
  }
  const pass = spike?.pass ?? 0;
  const fail = spike?.fail ?? 0;
  const ok = err === null && spike != null && fail === 0 && pass > 0;
  return { scenario, ok, pass, fail, failLines, extra: extra ?? [], error: err };
}

export function formatReport(results, { baseUrl, browser, artifactDir }) {
  const lines = [`webcheck: ${baseUrl} | ${browser}`];
  for (const r of results) {
    lines.push(`${r.ok ? "PASS" : "FAIL"} ${r.scenario} checks=${r.pass + r.fail} pass=${r.pass} fail=${r.fail}`);
    if (r.ok) continue;
    for (const l of r.failLines.slice(0, MAX_FAIL_LINES)) lines.push(`  ${l}`);
    if (r.failLines.length > MAX_FAIL_LINES) lines.push(`  ... +${r.failLines.length - MAX_FAIL_LINES} lagi`);
    if (r.error) lines.push(`  error: ${r.error}`);
    for (const e of r.extra.slice(0, MAX_EXTRA)) lines.push(`  browser: ${e}`);
    lines.push(`  log: ${artifactDir}/${r.scenario}.log  screenshot: ${artifactDir}/${r.scenario}.png`);
  }
  const failed = results.filter((r) => !r.ok).length;
  lines.push(failed === 0 ? `RESULT: semua ${results.length} skenario lulus` : `RESULT: ${failed} dari ${results.length} skenario gagal`);
  return lines.join("\n");
}

export function exitCodeFor(results) {
  return results.length > 0 && results.every((r) => r.ok) ? 0 : 1;
}

const MAX_DOM_CHARS = 1500;
const MAX_DOM_LINES = 25;

function truncateDomPreview(domText) {
  const clean = (domText ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return "";
  const rawLines = clean.split("\n");
  let preview = rawLines.slice(0, MAX_DOM_LINES).join("\n");
  let cut = rawLines.length > MAX_DOM_LINES;
  if (preview.length > MAX_DOM_CHARS) {
    preview = preview.slice(0, MAX_DOM_CHARS);
    cut = true;
  }
  return cut ? `${preview}\n... (terpotong; lihat .dom.txt)` : preview;
}

export function summarizeCheck({ target, status, title, domText, extra, failedResponses, error }) {
  const extraList = extra ?? [];
  const httpErrors = failedResponses ?? [];
  const err = error ?? null;
  const st = status ?? null;
  const ok = err === null && st !== null && st >= 200 && st < 400 && extraList.length === 0 && httpErrors.length === 0;
  return {
    target,
    ok,
    status: st,
    title: title ?? "",
    domPreview: truncateDomPreview(domText),
    extra: extraList,
    failedResponses: httpErrors,
    error: err,
  };
}

export function formatCheckReport(result, { browser, artifactBase }) {
  const lines = [
    `webcheck-check: ${result.target} | ${browser}`,
    `${result.ok ? "PASS" : "FAIL"} status=${result.status ?? "-"} title=${JSON.stringify(result.title)} console_or_page_errors=${result.extra.length} http_errors=${result.failedResponses.length}`,
  ];
  if (result.error) lines.push(`  error: ${result.error}`);
  for (const e of result.extra.slice(0, MAX_EXTRA)) lines.push(`  browser: ${e}`);
  for (const h of result.failedResponses.slice(0, MAX_EXTRA)) lines.push(`  http: ${h}`);
  lines.push(`  artifacts: ${artifactBase}.log  dom: ${artifactBase}.dom.txt  screenshot: ${artifactBase}.png`);
  if (result.domPreview) {
    lines.push("  dom_preview:");
    for (const l of result.domPreview.split("\n")) lines.push(`    ${l}`);
  }
  lines.push(result.ok ? "RESULT: check lulus" : "RESULT: check gagal");
  return lines.join("\n");
}

export function exitCodeForCheck(result) {
  return result.ok ? 0 : 1;
}

export function isFavicon404(url, status = 404) {
  if (status !== 404 || !url) return false;
  try {
    return new URL(url).pathname === "/favicon.ico";
  } catch {
    return false;
  }
}

export function shouldIgnoreConsoleError({ text, url }) {
  return isFavicon404(url, 404) && /Failed to load resource:.*404/i.test(text ?? "");
}

export function summarizeRunResult({ scenario, out, extra, error }) {
  const signals = extra ?? [];
  let err = error ?? null;
  if (err === null && out == null) {
    err = "skenario run() tidak mengembalikan hasil { pass, fail }";
  } else if (err === null && signals.length > 0 && !out?.allowBrowserErrors) {
    err = "sinyal error browser/HTTP terdeteksi";
  }
  return summarizeScenario({
    scenario,
    logText: out?.logText ?? "",
    spike: out ? { pass: out.pass ?? 0, fail: out.fail ?? 0 } : null,
    extra: signals,
    error: err,
  });
}
