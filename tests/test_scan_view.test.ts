import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { DRAFT_NAME, createStore } from "../src/features/scan/data/store.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

test("pages/scan/scan.js dan pages/scan/crop.js dihapus; komponen Cropper dan Scan UI terpasang", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "pages/scan/scan.js")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "pages/scan/crop.js")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "src/components/common/Cropper.tsx")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/index.ts")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/ui/ScanDialog.tsx")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/ui/ResultTable.tsx")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/ui/CodeSheet.tsx")), true);
});

test("berkas UI scan dan Cropper bebas innerHTML, CDN eksternal, dan space-x/y", () => {
  const targets = [
    path.join(ROOT, "src/components/common/Cropper.tsx"),
    ...fs
      .readdirSync(path.join(ROOT, "src/features/scan"), { recursive: true })
      .map((f) => path.join(ROOT, "src/features/scan", String(f)))
      .filter((f) => /\.[jt]sx?$/.test(f)),
  ];
  for (const file of targets) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file).replaceAll("\\", "/");
    assert.doesNotMatch(src, /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/, rel);
    assert.doesNotMatch(src, /https?:\/\/|space-[xy]-/, rel);
  }
});

test("Cropper di src/components/common/Cropper.tsx tidak mengimpor dari src/features/", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/components/common/Cropper.tsx"), "utf8");
  assert.doesNotMatch(src, /@\/features\/|\.\.\/features\//);
  assert.match(src, /@\/lib\/crop-math/);
});

test("button.tsx memiliki varian success dan dialog.tsx memakai tombol tutup >= 44 px", () => {
  const buttonSrc = fs.readFileSync(path.join(ROOT, "src/components/ui/button.tsx"), "utf8");
  assert.match(buttonSrc, /success:\s*"bg-success text-success-foreground/);
  assert.match(buttonSrc, /data-variant=\{variant\}/);
  assert.match(buttonSrc, /"icon-sm":\s*\n?\s*"size-11/);

  const dialogSrc = fs.readFileSync(path.join(ROOT, "src/components/ui/dialog.tsx"), "utf8");
  assert.match(dialogSrc, /size="icon-sm"/);
});

test("store.loadDraft membaca draf format lama (T-018) dan mengembalikan [] untuk draf '{}'", () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
  const store = createStore(storage);

  // Format draf lama: objek baris tanpa candidates atau dengan candidates lama.
  map.set(
    DRAFT_NAME,
    JSON.stringify([
      {
        no: "1",
        jenis: "BERAS",
        kualitas: "LAHAP",
        jumlah: "1 KG",
        nilai: "15000",
        cara: "1",
        pasar: "1",
        kode: "0111001236",
        lk: { badge: "exact", label: "Hal. 1" },
        s: { badge: "exact", label: "Hal. 2" },
      },
    ]),
  );
  const loaded = store.loadDraft();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].kode, "0111001236");
  assert.equal(loaded[0].jenis, "BERAS");
  assert.deepEqual(loaded[0].lk, { badge: "exact", label: "Hal. 1" });
  assert.deepEqual(loaded[0].candidates, []);

  // Draf "{}" bukan array -> harus kembali [] tanpa melempar error.
  map.set(DRAFT_NAME, "{}");
  assert.deepEqual(store.loadDraft(), []);
});

test("SaveScanSheet dan save-guard ada; fitur scan tidak mengimpor fitur lembar", () => {
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/ui/SaveScanSheet.tsx")), true);
  assert.equal(fs.existsSync(path.join(ROOT, "src/features/scan/domain/save-guard.ts")), true);
  for (const f of fs.readdirSync(path.join(ROOT, "src/features/scan"), { recursive: true })) {
    if (!/\.[jt]sx?$/.test(String(f))) continue;
    const src = fs.readFileSync(path.join(ROOT, "src/features/scan", String(f)), "utf8");
    assert.doesNotMatch(src, /@\/features\/lembar|\.\.\/lembar/, String(f));
  }
});
