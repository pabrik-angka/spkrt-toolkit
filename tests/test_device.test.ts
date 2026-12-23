// Tes CLI tools/device.mjs (D-066). Hanya memakai repo sementara dengan remote bare lokal.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "tools", "device.mjs");
const WIP = "WIP: pindah device";

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const head = (cwd: string, ref = "HEAD") => git(cwd, "rev-parse", ref);
const count = (cwd: string, ref: string) => git(cwd, "rev-list", "--count", ref);
const read = (cwd: string, path: string) => readFileSync(join(cwd, path), "utf8");

function put(cwd: string, path: string, text: string) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

function commit(cwd: string, path: string, text: string) {
  put(cwd, path, text);
  git(cwd, "add", "--", path);
  git(cwd, "commit", "-m", `ubah ${path}`);
}

const run = (cwd: string, ...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: "utf8" });

function expect(r: ReturnType<typeof run>, status: number) {
  assert.equal(r.status, status, `${r.stdout}${r.stderr}`);
  return r.stdout + r.stderr;
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), "device-"));
  const remote = join(root, "remote.git");
  git(root, "init", "--bare", "-b", "main", remote);
  const clone = (name: string) => {
    const dir = join(root, name);
    git(root, "clone", "-c", "core.autocrlf=false", remote, dir);
    git(dir, "config", "user.name", "Tes");
    git(dir, "config", "user.email", "tes@example.com");
    git(dir, "config", "commit.gpgsign", "false");
    return dir;
  };
  const a = clone("a");
  git(a, "checkout", "-B", "main");
  put(a, ".gitignore", "node_modules/\n");
  put(a, "app.js", "satu\n");
  git(a, "add", "--", ".gitignore", "app.js");
  git(a, "commit", "-m", "awal");
  git(a, "push", "-u", "origin", "main");
  return { root, remote, a, b: clone("b") };
}

// Branch "kerja" dengan satu commit, sudah ada di remote.
function branchKerja(a: string) {
  git(a, "switch", "-c", "kerja");
  commit(a, "app.js", "dua\n");
  git(a, "push", "-u", "origin", "kerja");
}

test("handoff mengirim WIP dan inbox", () => {
  const { remote, a } = setup();
  git(a, "switch", "-c", "kerja");
  put(a, "app.js", "setengah jadi\n");
  put(a, ".agents/inbox/coder.json", "[]\n");

  const out = expect(run(a, "handoff"), 0);

  assert.equal(git(remote, "log", "-1", "--format=%s", "kerja"), WIP);
  assert.equal(git(remote, "show", "kerja:app.js"), "setengah jadi");
  assert.equal(git(remote, "show", "kerja:.agents/inbox/coder.json"), "[]");
  assert.match(out, /takeoff kerja/);
});

test("handoff tanpa perubahan", () => {
  const { remote, a } = setup();
  expect(run(a, "handoff"), 0);
  assert.equal(count(a, "HEAD"), "1");
  assert.equal(count(remote, "main"), "1");
});

test("handoff menolak untracked", () => {
  const { remote, a } = setup();
  git(a, "switch", "-c", "kerja");
  put(a, "foto.png", "x");
  const before = head(a);

  assert.match(expect(run(a, "handoff"), 1), /foto\.png/);

  assert.equal(head(a), before);
  assert.equal(git(remote, "branch", "--list", "kerja"), "");
});

test("handoff menolak WIP di main", () => {
  const { remote, a } = setup();
  put(a, "app.js", "belum selesai\n");
  const before = head(a);

  assert.match(expect(run(a, "handoff"), 1), /branch main/);

  assert.equal(head(a), before);
  assert.equal(head(remote, "main"), before);
});

test("handoff di main boleh untuk inbox", () => {
  const { remote, a } = setup();
  put(a, ".agents/inbox/planner.json", "[]\n");

  expect(run(a, "handoff"), 0);

  assert.equal(git(remote, "show", "main:.agents/inbox/planner.json"), "[]");
});

test("handoff menolak bila tertinggal", () => {
  const { a, b } = setup();
  commit(b, "app.js", "dari b\n");
  git(b, "push");
  put(a, ".memory/tasks.json", "[]\n");

  assert.match(expect(run(a, "handoff"), 1), /belum ada di lokal/);

  assert.equal(count(a, "HEAD"), "1");
});

test("handoff menolak merge belum selesai", () => {
  const { a } = setup();
  git(a, "switch", "-c", "lain");
  commit(a, "app.js", "lain\n");
  git(a, "switch", "-c", "kerja", "main");
  commit(a, "app.js", "kerja\n");
  assert.throws(() => git(a, "merge", "lain"));
  const before = head(a);

  assert.match(expect(run(a, "handoff"), 1), /merge/i);
  assert.match(expect(run(a, "takeoff"), 1), /merge/i);

  assert.equal(head(a), before);
});

test("handoff menolak detached HEAD", () => {
  const { a } = setup();
  git(a, "checkout", "--detach");
  put(a, ".memory/tasks.json", "[]\n");
  const before = head(a);

  assert.match(expect(run(a, "handoff"), 1), /detached/i);
  assert.match(expect(run(a, "takeoff"), 1), /detached/i);

  assert.equal(head(a), before);
});

test("push gagal lalu diulang", () => {
  const { remote, a } = setup();
  git(a, "switch", "-c", "kerja");
  put(a, "app.js", "tiga\n");
  const hook = join(remote, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\nexit 1\n");
  chmodSync(hook, 0o755);

  expect(run(a, "handoff"), 1);
  assert.equal(git(a, "log", "-1", "--format=%s"), WIP);

  rmSync(hook);
  expect(run(a, "handoff"), 0);
  assert.equal(head(remote, "kerja"), head(a));
});

test("takeoff menarik branch baru", () => {
  const { a, b } = setup();
  branchKerja(a);

  expect(run(b, "takeoff", "kerja"), 0);

  assert.equal(read(b, "app.js"), read(a, "app.js"));
  assert.equal(git(b, "rev-parse", "--abbrev-ref", "kerja@{upstream}"), "origin/kerja");
});

test("takeoff menolak perubahan lokal", () => {
  const { a, b } = setup();
  commit(a, "app.js", "baru\n");
  git(a, "push");

  put(b, "app.js", "kotor\n");
  assert.match(expect(run(b, "takeoff"), 1), /perubahan lokal/);
  assert.equal(read(b, "app.js"), "kotor\n");

  git(b, "restore", "app.js");
  put(b, "catatan.txt", "x");
  assert.match(expect(run(b, "takeoff"), 1), /catatan\.txt/);
  assert.equal(read(b, "app.js"), "satu\n");
});

test("takeoff menolak bercabang", () => {
  const { a, b } = setup();
  commit(a, "app.js", "dari a\n");
  git(a, "push");
  commit(b, "app.js", "dari b\n");
  const before = head(b);

  assert.match(expect(run(b, "takeoff"), 1), /bercabang/);
  assert.equal(head(b), before);

  // Dari branch lain: penolakan terjadi sebelum pindah branch.
  git(b, "switch", "-c", "lain");
  assert.match(expect(run(b, "takeoff", "main"), 1), /bercabang/);
  assert.equal(git(b, "branch", "--show-current"), "lain");
});

const PACKAGE = JSON.stringify({ name: "tes", version: "1.0.0" });
const LOCK = JSON.stringify({
  name: "tes",
  version: "1.0.0",
  lockfileVersion: 3,
  requires: true,
  packages: { "": { name: "tes", version: "1.0.0" } },
});

function pushPackage(a: string, pkg = PACKAGE) {
  put(a, "package.json", pkg);
  put(a, "package-lock.json", LOCK);
  git(a, "add", "--", "package.json", "package-lock.json");
  git(a, "commit", "-m", "paket");
  git(a, "push");
}

test("takeoff menjalankan npm ci", () => {
  const { a, b } = setup();
  pushPackage(a);
  // Lock berubah oleh pull, walau node_modules/ sudah ada.
  mkdirSync(join(b, "node_modules"), { recursive: true });
  assert.match(expect(run(b, "takeoff"), 0), /npm ci/);
  // Lock tidak berubah, tetapi node_modules/ belum ada.
  rmSync(join(b, "node_modules"), { recursive: true, force: true });
  assert.match(expect(run(b, "takeoff"), 0), /npm ci/);
});

test("takeoff melewati npm ci", () => {
  const { a, b } = setup();
  assert.doesNotMatch(expect(run(b, "takeoff"), 0), /npm ci/);

  pushPackage(a);
  git(b, "pull");
  mkdirSync(join(b, "node_modules"), { recursive: true });
  assert.ok(existsSync(join(b, "package-lock.json")));
  assert.doesNotMatch(expect(run(b, "takeoff"), 0), /npm ci/);
});

test("npm ci gagal", () => {
  const { a, b } = setup();
  pushPackage(a, JSON.stringify({ name: "tes", version: "1.0.0", dependencies: { "tidak-ada-di-lock": "1.0.0" } }));
  assert.match(expect(run(b, "takeoff"), 1), /npm ci/);
});

test("argumen salah dan di luar repo", () => {
  const { a } = setup();
  for (const args of [[], ["hapus"], ["handoff", "x"], ["takeoff", "a", "b"], ["takeoff", "--force"]]) {
    assert.match(expect(run(a, ...args), 1), /Cara pakai/);
  }
  assert.match(expect(run(mkdtempSync(join(tmpdir(), "bukan-repo-")), "handoff"), 1), /bukan repo git/);
});
