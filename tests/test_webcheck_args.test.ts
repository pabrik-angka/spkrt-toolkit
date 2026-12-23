import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWebcheckArgs } from "../tools/webcheck-args.mjs";
import { EnvError } from "../tools/webcheck-data.mjs";

type CheckArgs = Extract<ReturnType<typeof parseWebcheckArgs>, { target: unknown }>;

test("test_parse_default_and_legacy_spike_args", () => {
  assert.deepEqual(parseWebcheckArgs([]), { mode: "spike", scenarios: ["opfs", "resume", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["spike"]), { mode: "spike", scenarios: ["opfs", "resume", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["spike", "opfs,memory"]), { mode: "spike", scenarios: ["opfs", "memory"] });
  assert.deepEqual(parseWebcheckArgs(["opfs,resume"]), { mode: "spike", scenarios: ["opfs", "resume"] });
});

test("test_parse_mode_check_and_run_distinct_from_spike", () => {
  const c = parseWebcheckArgs(["check", "/index.html", "--wait-text", "Cari", "--reload-offline", "--timeout", "15000"]) as CheckArgs;
  assert.equal(c.mode, "check");
  assert.equal(c.target, "index.html");
  assert.equal(c.isUrl, false);
  assert.equal(c.reloadOffline, true);
  assert.equal(c.timeoutMs, 15000);
  assert.deepEqual(c.steps, [{ type: "waitText", text: "Cari" }]);

  const r = parseWebcheckArgs(["run", "tests/browser/smoke_check_scenario.mjs"]);
  assert.deepEqual(r, { mode: "run", scriptPath: "tests/browser/smoke_check_scenario.mjs" });
});

test("test_parse_check_accepts_http_and_https_urls", () => {
  const u1 = parseWebcheckArgs(["check", "http://127.0.0.1:8000/index.html"]) as CheckArgs;
  assert.equal(u1.isUrl, true);
  assert.equal(u1.target, "http://127.0.0.1:8000/index.html");

  const u2 = parseWebcheckArgs(["check", "https://example.com/path?a=1"]) as CheckArgs;
  assert.equal(u2.isUrl, true);
});

test("test_parse_check_rejects_non_http_schemes", () => {
  for (const bad of ["file:///C:/secret.txt", "javascript:alert(1)", "ftp://example.com"]) {
    assert.throws(() => parseWebcheckArgs(["check", bad]), EnvError);
  }
});

test("test_parse_check_fill_splits_on_first_equals_and_rejects_malformed", () => {
  const parsed = parseWebcheckArgs(["check", "index.html", "--fill", "#q=a=b&c=1", "--click", "button", "--wait-for", ".card"]) as CheckArgs;
  assert.deepEqual(parsed.steps, [
    { type: "fill", selector: "#q", value: "a=b&c=1" },
    { type: "click", selector: "button" },
    { type: "waitFor", selector: ".card" },
  ]);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--fill", "no_equals"]), EnvError);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--fill", "=val"]), EnvError);
  assert.throws(() => parseWebcheckArgs(["check", "index.html", "--unknown"]), EnvError);
});
