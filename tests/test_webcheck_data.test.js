import { test } from "node:test";
import assert from "node:assert/strict";
import { needsRebuild, EnvError } from "../tools/webcheck-data.mjs";

const m = { A: { size: 100 }, B: { size: 300 }, Bp: { size: 50 } };

test("test_needs_rebuild_when_manifest_missing", () => {
  assert.equal(needsRebuild(null, { A: 100, B: 300, Bp: 50 }), true);
});

test("test_needs_rebuild_when_a_file_missing", () => {
  assert.equal(needsRebuild(m, { A: 100, B: null, Bp: 50 }), true);
  assert.equal(needsRebuild(m, { A: null, B: 300, Bp: 50 }), true);
});

test("test_needs_rebuild_when_master_size_differs", () => {
  assert.equal(needsRebuild(m, { A: 101, B: 300, Bp: 50 }), true);
});

test("test_needs_rebuild_when_b_size_differs", () => {
  assert.equal(needsRebuild(m, { A: 100, B: 299, Bp: 50 }), true);
  assert.equal(needsRebuild(m, { A: 100, B: 300, Bp: 51 }), true);
});

test("test_no_rebuild_when_all_match", () => {
  assert.equal(needsRebuild(m, { A: 100, B: 300, Bp: 50 }), false);
});

test("test_env_error_is_an_error_with_name", () => {
  const e = new EnvError("x");
  assert.ok(e instanceof Error);
  assert.equal(e.name, "EnvError");
});
