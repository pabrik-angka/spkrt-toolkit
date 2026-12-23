import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";

const files = readdirSync("src", { recursive: true }).map((f) => `src/${String(f).replaceAll("\\", "/")}`)
  .filter((f) => /\.[jt]sx?$/.test(f));
// Menangkap `from "x"`, `import "x"`, dan `import("x")`.
const imports = (f: string) => [...readFileSync(f, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g)]
  .map((m) => m[1]);
const resolve = (file: string, spec: string) => spec.startsWith("@/") ? `src/${spec.slice(2)}`
  : spec.startsWith(".") ? posix.join(posix.dirname(file), spec) : null;
const internal = files.flatMap((file) => imports(file).map((spec) => ({ file, spec, target: resolve(file, spec) })))
  .filter((i) => i.target);
const featureOf = (path: string) => path.match(/features\/([^/]+)\//)?.[1];
const RANK = { app: 4, features: 3, components: 2, services: 2, lib: 1 };
const rankOf = (path: string) => RANK[path.split("/")[1] as keyof typeof RANK];
const isPure = (f: string) => /^src\/(lib|services)\/|^src\/features\/[^/]+\/(domain|data)\//.test(f);

test("fitur tidak mengimpor fitur lain", () => {
  assert.ok(files.some((f) => f.startsWith("src/features/")), "src/features kosong");
  for (const { file, spec, target } of internal.filter((i) => featureOf(i.file))) {
    const other = featureOf(`${target}/`);
    assert.ok(!other || other === featureOf(file), `${file} -> ${spec}`);
  }
});

test("impor tidak naik lapisan", () => {
  for (const { file, spec, target } of internal) {
    assert.ok(!(rankOf(target!) > rankOf(file)), `${file} -> ${spec}`);
  }
});

test("app mengimpor fitur hanya lewat index", () => {
  for (const { file, spec, target } of internal.filter((i) => i.file.startsWith("src/app/"))) {
    if (target!.startsWith("src/features/")) {
      assert.match(target!, /^src\/features\/[^/]+(\/index(\.ts)?)?$/, `${file} -> ${spec}`);
    }
  }
});

test("lapisan logika tanpa React", () => {
  for (const file of files.filter(isPure)) {
    for (const spec of imports(file)) assert.doesNotMatch(spec, /^react($|[-/])|^@base-ui\//, `${file} -> ${spec}`);
  }
});

test("lapisan logika memakai impor relatif berakhiran .ts", () => {
  for (const file of files.filter(isPure)) {
    for (const spec of imports(file).filter((s) => s.startsWith(".") || s.startsWith("@/"))) {
      assert.match(spec, /^\..*\.(ts|json)$/, `${file} -> ${spec}`);
    }
  }
});

test(".tsx hanya di tempat UI", () => {
  for (const file of files.filter((f) => f.endsWith(".tsx"))) {
    assert.match(file, /^src\/(main\.tsx$|app\/|components\/|features\/[^/]+\/ui\/)/, file);
  }
});

test("tanpa any, ts-ignore, dan innerHTML", () => {
  for (const file of files) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /:\s*any\b|\bas any\b|<any[>,]|@ts-(ignore|nocheck)|innerHTML/i, file);
  }
});
