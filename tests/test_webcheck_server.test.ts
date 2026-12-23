import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { startStaticServer } from "../tools/webcheck-server.mjs";

let tmp: string, root: string, srv: Awaited<ReturnType<typeof startStaticServer>>;

// http.request mengirim path mentah (fetch() menormalkan "/../")
function rawGet(port: number, rawPath: string) {
  return new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("latin1") }));
    });
    req.on("error", reject);
    req.end();
  });
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "webcheck-"));
  root = path.join(tmp, "root");
  fs.mkdirSync(path.join(root, ".dot"), { recursive: true });
  fs.writeFileSync(path.join(root, "a.js"), "export const x = 1;\n");
  fs.writeFileSync(path.join(root, ".dot", "d.json"), "{}");
  fs.writeFileSync(path.join(root, "b.sqlite"), Buffer.from(Array.from({ length: 256 }, (_, i) => i)));
  fs.writeFileSync(path.join(tmp, "secret.txt"), "TOP-SECRET");
  srv = await startStaticServer(root);
});

after(async () => {
  await srv.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("test_serves_js_with_javascript_mime_and_no_store", async () => {
  const res = await fetch(`${srv.url}/a.js`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /^text\/javascript/);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("test_serves_binary_file_byte_for_byte", async () => {
  const buf = Buffer.from(await (await fetch(`${srv.url}/b.sqlite`)).arrayBuffer());
  assert.deepEqual(buf, fs.readFileSync(path.join(root, "b.sqlite")));
});

test("test_serves_dot_directories", async () => {
  assert.equal((await fetch(`${srv.url}/.dot/d.json`)).status, 200);
});

test("test_unknown_path_and_directory_are_404", async () => {
  assert.equal((await fetch(`${srv.url}/nope.js`)).status, 404);
  assert.equal((await fetch(`${srv.url}/`)).status, 404);
});

test("test_path_traversal_never_leaves_root", async () => {
  for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%5Csecret.txt"]) {
    const { status, body } = await rawGet(srv.port, p);
    assert.ok([400, 403, 404].includes(status!), `${p} -> ${status}`);
    assert.ok(!body.includes("TOP-SECRET"), `${p} membocorkan isi di luar root`);
  }
});

test("test_close_releases_port", async () => {
  const s = await startStaticServer(root);
  await s.close();
  await assert.rejects(rawGet(s.port, "/a.js"), { code: "ECONNREFUSED" });
});

test("test_port_zero_gives_distinct_ports", async () => {
  const a = await startStaticServer(root);
  const b = await startStaticServer(root);
  assert.notEqual(a.port, b.port);
  await a.close();
  await b.close();
});
