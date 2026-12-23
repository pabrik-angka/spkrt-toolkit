import { test } from "node:test";
import assert from "node:assert/strict";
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
} from "../tools/webcheck-report.mjs";

const ctx = { baseUrl: "http://127.0.0.1:5000", browser: "Chromium 136", artifactDir: "tmp/webcheck" };

function passResult(scenario: string, n: number) {
  return { scenario, ok: true, pass: n, fail: 0, failLines: [], extra: [], error: null };
}
function failResult(scenario: string, over = {}) {
  return { scenario, ok: false, pass: 1, fail: 1, failLines: ["FAIL x | y"], extra: [], error: null, ...over };
}

test("test_summarize_all_pass", () => {
  const r = summarizeScenario({ scenario: "opfs", logText: "PASS a\nPASS b\n", spike: { pass: 2, fail: 0 }, extra: [], error: null });
  assert.equal(r.ok, true);
  assert.deepEqual(r.failLines, []);
  assert.equal(r.pass, 2);
});

test("test_summarize_collects_fail_and_fatal_lines", () => {
  const r = summarizeScenario({
    scenario: "resume",
    logText: "PASS a\nFAIL (ii) providerCalls=0 | providerCalls=1\nFATAL boom\n",
    spike: { pass: 1, fail: 2 },
    extra: [],
    error: null,
  });
  assert.equal(r.ok, false);
  assert.deepEqual(r.failLines, ["FAIL (ii) providerCalls=0 | providerCalls=1", "FATAL boom"]);
});

test("test_summarize_missing_spike_is_failure", () => {
  const r = summarizeScenario({ scenario: "memory", logText: null, spike: null, extra: ["requestfailed: http://x/db.js net::ERR"], error: null });
  assert.equal(r.ok, false);
  assert.match(r.error, /window\.__spike tidak pernah terisi/);
  assert.deepEqual(r.extra, ["requestfailed: http://x/db.js net::ERR"]);
});

test("test_summarize_zero_checks_is_failure", () => {
  const r = summarizeScenario({ scenario: "x", logText: "", spike: { pass: 0, fail: 0 }, extra: [], error: null });
  assert.equal(r.ok, false);
});

test("test_summarize_runner_error_is_failure", () => {
  const r = summarizeScenario({ scenario: "x", logText: "PASS a\n", spike: { pass: 1, fail: 0 }, extra: [], error: "timeout" });
  assert.equal(r.ok, false);
  assert.equal(r.error, "timeout");
});

test("test_format_report_pass_and_fail_strings", () => {
  const out = formatReport([passResult("opfs", 3), failResult("resume")], ctx);
  const lines = out.split("\n");
  assert.equal(lines[0], "webcheck: http://127.0.0.1:5000 | Chromium 136");
  assert.ok(lines.includes("PASS opfs checks=3 pass=3 fail=0"));
  assert.ok(lines.includes("FAIL resume checks=2 pass=1 fail=1"));
  assert.ok(lines.includes("  FAIL x | y"));
  assert.ok(lines.includes("  log: tmp/webcheck/resume.log  screenshot: tmp/webcheck/resume.png"));
  assert.equal(lines.at(-1), "RESULT: 1 dari 2 skenario gagal");
});

test("test_format_report_all_pass_result_line", () => {
  const out = formatReport([passResult("a", 1), passResult("b", 1), passResult("c", 1)], ctx);
  assert.equal(out.split("\n").at(-1), "RESULT: semua 3 skenario lulus");
});

test("test_format_report_shows_error_and_browser_signals", () => {
  const out = formatReport([failResult("memory", { failLines: [], error: "window.__spike tidak pernah terisi (halaman tidak selesai)", extra: ["pageerror: boom"] })], ctx);
  const lines = out.split("\n");
  assert.ok(lines.includes("  error: window.__spike tidak pernah terisi (halaman tidak selesai)"));
  assert.ok(lines.includes("  browser: pageerror: boom"));
});

test("test_format_report_truncates_long_fail_list", () => {
  const failLines = Array.from({ length: 25 }, (_, i) => `FAIL c${i}`);
  const extra = Array.from({ length: 12 }, (_, i) => `console.error: e${i}`);
  const lines = formatReport([failResult("opfs", { failLines, extra })], ctx).split("\n");
  assert.equal(lines.filter((l) => l.startsWith("  FAIL c")).length, 20);
  assert.ok(lines.includes("  ... +5 lagi"));
  assert.equal(lines.filter((l) => l.startsWith("  browser: ")).length, 10);
});

test("test_exit_code", () => {
  assert.equal(exitCodeFor([passResult("a", 1)]), 0);
  assert.equal(exitCodeFor([passResult("a", 1), failResult("b")]), 1);
  assert.equal(exitCodeFor([]), 1); // tanpa skenario tidak boleh dianggap lulus
});

test("test_summarize_check_passes_only_when_clean", () => {
  const ok = summarizeCheck({
    target: "http://127.0.0.1:5000/index.html",
    status: 200,
    title: "SPKRT",
    domText: "Cari Komoditas\nKelompok 01",
    extra: [],
    failedResponses: [],
    error: null,
  });
  assert.equal(ok.ok, true);
  assert.equal(exitCodeForCheck(ok), 0);
});

test("test_summarize_check_fails_on_console_error_or_http_error", () => {
  const r1 = summarizeCheck({
    target: "index.html",
    status: 200,
    title: "SPKRT",
    domText: "Isi",
    extra: ["console.error: ReferenceError: x is not defined"],
    failedResponses: [],
    error: null,
  });
  assert.equal(r1.ok, false);
  assert.equal(exitCodeForCheck(r1), 1);

  const r2 = summarizeCheck({
    target: "index.html",
    status: 200,
    title: "SPKRT",
    domText: "Isi",
    extra: [],
    failedResponses: ["404 http://127.0.0.1:5000/js/missing.js"],
    error: null,
  });
  assert.equal(r2.ok, false);

  const r3 = summarizeCheck({
    target: "https://example.com/nope",
    status: 404,
    title: "Not Found",
    domText: "Not Found",
    extra: [],
    failedResponses: [],
    error: null,
  });
  assert.equal(r3.ok, false);
});

test("test_format_check_report_contains_pinned_strings_and_truncates_dom", () => {
  const longDom = Array.from({ length: 40 }, (_, i) => `Baris ${i}`).join("\n");
  const res = summarizeCheck({
    target: "https://example.com",
    status: 200,
    title: "Example",
    domText: longDom,
    extra: ["pageerror: boom"],
    failedResponses: ["500 https://example.com/api"],
    error: null,
  });
  const out = formatCheckReport(res, { browser: "Chromium 136 headless", artifactBase: "tmp/webcheck/check-example" });
  const lines = out.split("\n");
  assert.equal(lines[0], "webcheck-check: https://example.com | Chromium 136 headless");
  assert.ok(lines[1].startsWith('FAIL status=200 title="Example" console_or_page_errors=1 http_errors=1'));
  assert.ok(lines.includes("  browser: pageerror: boom"));
  assert.ok(lines.includes("  http: 500 https://example.com/api"));
  assert.ok(lines.includes("  artifacts: tmp/webcheck/check-example.log  dom: tmp/webcheck/check-example.dom.txt  screenshot: tmp/webcheck/check-example.png"));
  assert.ok(out.includes("(terpotong; lihat .dom.txt)"));
  assert.equal(lines.at(-1), "RESULT: check gagal");
});

test("test_favicon_404_filters_only_benign_favicon_noise", () => {
  assert.equal(isFavicon404("http://127.0.0.1:5000/favicon.ico", 404), true);
  assert.equal(isFavicon404("http://127.0.0.1:5000/js/missing.js", 404), false);
  assert.equal(isFavicon404("http://127.0.0.1:5000/favicon.ico", 500), false);

  assert.equal(
    shouldIgnoreConsoleError({
      text: "Failed to load resource: the server responded with a status of 404 (Not Found)",
      url: "http://127.0.0.1:5000/favicon.ico",
    }),
    true,
  );
  assert.equal(
    shouldIgnoreConsoleError({
      text: "Failed to load resource: the server responded with a status of 404 (Not Found)",
      url: "http://127.0.0.1:5000/halaman-tidak-ada.html",
    }),
    false,
  );
  assert.equal(
    shouldIgnoreConsoleError({
      text: "ReferenceError: boom is not defined",
      url: "http://127.0.0.1:5000/favicon.ico",
    }),
    false,
  );
});

test("test_summarize_run_result_fails_on_browser_errors_and_missing_output", () => {
  const errOnSignals = summarizeRunResult({
    scenario: "pwa",
    out: { pass: 2, fail: 0, logText: "PASS a\nPASS b\n" },
    extra: ["pageerror: Uncaught TypeError: x is null"],
    error: null,
  });
  assert.equal(errOnSignals.ok, false);
  assert.match(errOnSignals.error, /sinyal error browser\/HTTP/);

  const allowedSignals = summarizeRunResult({
    scenario: "pwa_offline",
    out: { pass: 1, fail: 0, logText: "PASS offline\n", allowBrowserErrors: true },
    extra: ["requestfailed: http://127.0.0.1/x net::ERR_FAILED"],
    error: null,
  });
  assert.equal(allowedSignals.ok, true);

  const missingOut = summarizeRunResult({
    scenario: "pwa_null",
    out: null,
    extra: [],
    error: null,
  });
  assert.equal(missingOut.ok, false);
  assert.match(missingOut.error, /run\(\) tidak mengembalikan hasil/);
  assert.doesNotMatch(missingOut.error, /window\.__spike/);
});
