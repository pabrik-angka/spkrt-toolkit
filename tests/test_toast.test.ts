import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { toastSpec } from "../src/lib/toast-spec.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

test("toastSpec memetakan hasil cek database ke teks dan varian toast", () => {
  assert.deepEqual(toastSpec({ state: "ready", updated: false }), {
    text: "Database sudah terbaru.",
    variant: "success",
  });
  assert.deepEqual(toastSpec({ state: "ready", updated: true }), {
    text: "Database diperbarui.",
    variant: "success",
  });
  assert.equal(toastSpec({ state: "offline-fallback" }).variant, "warning");
  assert.equal(toastSpec({ state: "offline-fallback" }).text, "Offline: tidak bisa memeriksa pembaruan.");
  assert.equal(toastSpec({ state: "version-mismatch" }).variant, "warning");
  assert.equal(toastSpec({ state: "version-mismatch" }).text, "Versi database belum cocok; muat ulang nanti.");
  assert.deepEqual(toastSpec({ state: "error", error: "x" }), {
    text: "Pembaruan gagal: x",
    variant: "error",
  });
});

test("js/toast.js sudah dihapus setelah migrasi toast ke sonner (D-072)", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "js/toast.js")), false);
});
