import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as webArgs from "../tools/webcheck-args.mjs";
import { parseWebcheckArgs } from "../tools/webcheck-args.mjs";
import { EnvError } from "../tools/webcheck-data.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));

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

test("test_parse_root_on_check_run_spike_keeps_other_args", () => {
  const variants = [
    ["check", "index.html", "--click", "button", "--reload-offline"],
    ["run", "tests/browser/shell_scenario.mjs"],
    ["spike", "opfs,memory"],
    ["spike"],
    ["opfs,resume"],
    [],
  ];
  for (const argv of variants) {
    assert.deepEqual(parseWebcheckArgs([...argv, "--root", "dist"]), { ...parseWebcheckArgs(argv), root: "dist" });
  }
  assert.deepEqual(parseWebcheckArgs(["run", "--root", "dist", "a.mjs"]), { mode: "run", scriptPath: "a.mjs", root: "dist" });
});

test("test_parse_root_requires_value_and_appears_once", () => {
  for (const argv of [
    ["check", "index.html", "--root"],
    ["run", "a.mjs", "--root"],
    ["spike", "--root"],
    ["check", "index.html", "--root", "--reload-offline"],
    ["run", "a.mjs", "--root", ""],
    ["run", "a.mjs", "--root", "dist", "--root", "src"],
  ]) {
    assert.throws(() => parseWebcheckArgs(argv), (e) => e instanceof EnvError && /--root/.test(e.message), argv.join(" "));
  }
});

test("test_parse_root_text_as_value_of_other_flag_is_not_consumed", () => {
  const parsed = parseWebcheckArgs(["check", "index.html", "--wait-text", "--root"]) as CheckArgs;
  assert.deepEqual(parsed.steps, [{ type: "waitText", text: "--root" }]);
  assert.equal("root" in parsed, false);
});

test("test_choose_root_priority_flag_then_env_then_repo", () => {
  assert.equal(webArgs.chooseRoot("dist", "public"), "dist");
  assert.equal(webArgs.chooseRoot(undefined, "public"), "public");
  assert.equal(webArgs.chooseRoot(undefined, undefined), ".");
});

test("test_cli_root_missing_or_outside_repo_is_env_error", () => {
  for (const folder of ["tidak-ada-folder", "package.json", ".."]) {
    const res = spawnSync(process.execPath, ["tools/webcheck.mjs", "run", "tests/browser/shell_scenario.mjs", "--root", folder], {
      cwd: REPO,
      encoding: "utf8",
      timeout: 30000,
    });
    assert.equal(res.status, 2, folder);
    assert.match(res.stdout, /^ENV ERROR: .*--root/m, folder);
  }
});
