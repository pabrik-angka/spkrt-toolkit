// Tes CLI tools/memory.mjs (D-061). Alat hanya dijalankan sebagai proses, tanpa import.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const TOOL = join(dirname(fileURLToPath(import.meta.url)), "..", "tools", "memory.mjs");
const TASKS = ".memory/tasks.json";
const DECISIONS = ".memory/decisions.json";

const newRoot = () => mkdtempSync(join(tmpdir(), "memory-"));
type Rec = {
  id: string;
  status: string;
  selesai?: boolean;
  keputusan: string;
  hasil: string;
  kriteria: { selesai: boolean }[];
  langkah: { n: number; teks: string; status: string; bukti: string; awal: string; akhir: string; catatan?: string }[];
};

const run = (root: string, ...args: string[]) =>
  spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8", env: { ...process.env, MEMORY_ROOT: root } });

function ok(root: string, ...args: string[]) {
  const r = run(root, ...args);
  assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function refused(root: string, args: string[], pattern: RegExp) {
  const r = run(root, ...args);
  assert.equal(r.status, 1, `harus ditolak: ${args.join(" ")}\n${r.stdout}${r.stderr}`);
  assert.equal(r.stderr.trim().split("\n").length, 1, r.stderr);
  if (pattern) assert.match(r.stderr, pattern);
}

// Berkas masukan sengaja di luar root agar tidak muncul di git status root.
function input(value: unknown, { bom = false } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "memory-in-")), "input");
  const text = typeof value === "string" ? value : JSON.stringify(value);
  writeFileSync(file, (bom ? "\uFEFF" : "") + text);
  return file;
}

function put(root: string, path: string, text: string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}
const raw = (root: string, path: string) => readFileSync(join(root, path), "utf8");
const records = (root: string, path: string): Rec[] => JSON.parse(raw(root, path));
const lines = (out: string): Rec[] => out.trim().split("\n").filter(Boolean).map((l): Rec => JSON.parse(l));

const task = (id: string, status = "todo") => ({ id, task: `tugas ${id}`, owner: "Coder", status, handoff: "-" });

// ---------- Task 1 ----------

test("get mengembalikan teks persis", () => {
  const root = newRoot();
  const keputusan = 'a|b "c" \\ d\ne';
  ok(root, "add", "decision", input({ id: "D-001", keputusan, alasan: "x", menggantikan: "" }));
  assert.equal(lines(ok(root, "get", "D-001"))[0].keputusan, keputusan);
  assert.equal(raw(root, DECISIONS).trimEnd().split("\n").length, 3);
  assert.equal(lines(ok(root, "find", '"c" \\'))[0].id, "D-001");
});

test("ID ganda ditolak", () => {
  const root = newRoot();
  const file = input(task("T-1"));
  ok(root, "add", "task", file);
  const before = raw(root, TASKS);
  refused(root, ["add", "task", file], /T-1/);
  assert.equal(raw(root, TASKS), before);
});

test("task done hanya mengubah status di tempat, dan bisa kembali", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1")));
  ok(root, "add", "task", input(task("T-2")));
  ok(root, "task", "status", "T-1", "done");
  assert.deepEqual(records(root, TASKS).map((t) => [t.id, t.status]), [["T-1", "done"], ["T-2", "todo"]]);
  assert.deepEqual(lines(ok(root, "list", "task")).map((t) => t.id), ["T-2"]);
  assert.equal(lines(ok(root, "get", "T-1"))[0].status, "done");
  assert.equal(lines(ok(root, "find", "tugas T-1"))[0].id, "T-1");
  ok(root, "task", "status", "T-1", "todo");
  assert.deepEqual(lines(ok(root, "list", "task")).map((t) => t.id), ["T-1", "T-2"]);
  refused(root, ["task", "status", "T-1", "selesai"], /status/);
});

test("input ber-BOM diterima", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1"), { bom: true }));
  assert.equal(records(root, TASKS)[0].id, "T-1");
  assert.ok(!raw(root, TASKS).startsWith("\uFEFF"));
});

test("inbox send, list, status", () => {
  const root = newRoot();
  ok(root, "inbox", "send", "coder", input({ id: "T-1", dari: "planner", tujuan: "a" }));
  ok(root, "inbox", "send", "coder", input({ id: "T-2", dari: "planner", tujuan: "b" }));
  assert.deepEqual(lines(ok(root, "list", "inbox", "coder")).map((e) => e.id), ["T-2", "T-1"]);
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  assert.equal(lines(ok(root, "get", "T-1"))[0].status, "blocked");
  refused(root, ["inbox", "status", "coder", "T-1", "ditutup"], /inbox close/);
  refused(root, ["list", "inbox", "tamu"], /role/);
  ok(root, "check");
});

for (const [name, bad] of [["rusak", "[,"], ["konflik merge", "[\n<<<<<<< HEAD\n=======\n>>>>>>> x\n]\n"]]) {
  test(`berkas ${name} menolak tulis`, () => {
    const root = newRoot();
    put(root, TASKS, bad);
    refused(root, ["add", "task", input(task("T-1"))], /tasks\.json/);
    refused(root, ["add", "decision", input({ id: "D-1", keputusan: "k" })], /tasks\.json/);
    refused(root, ["check"], /tasks\.json/);
    assert.equal(raw(root, TASKS), bad);
    assert.ok(!existsSync(join(root, DECISIONS)));
  });
}

test("rename EPERM: gagal tanpa merusak berkas mana pun", { skip: process.platform !== "win32" }, () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1")));
  const before = raw(root, TASKS);
  chmodSync(join(root, TASKS), 0o444);
  try {
    const started = Date.now();
    refused(root, ["task", "status", "T-1", "done"], /tasks\.json/);
    assert.ok(Date.now() - started >= 900, "harus mencoba ulang 5 kali berjarak 200 ms");
    assert.equal(raw(root, TASKS), before);
    assert.ok(!existsSync(join(root, `${TASKS}.tmp`)));
  } finally {
    chmodSync(join(root, TASKS), 0o666);
  }
});

// ---------- Task 2 ----------

const inboxPath = (role: string) => `.agents/inbox/${role}.json`;
// Bukti wajib berada di tmp/<ID>/<role>/ di dalam root (D-101).
function bukti(root: string, role: string, id: string, n: number, text = "tes lulus 8/8") {
  const path = `tmp/${id}/${role}/p0-step-0${n}-bukti.txt`;
  put(root, path, text);
  return join(root, path);
}

// Entri di inbox role; langkah ditambahkan lewat step add.
function work(root: string, role: string, id: string, steps = ["satu", "dua", "tiga"], dari = "planner") {
  ok(root, "inbox", "send", role, input({ id, dari, tujuan: "t", kriteria: ["k1", "k2"] }));
  if (steps.length) ok(root, "step", "add", role, id, input(steps));
}
function finish(root: string, role: string, id: string, n: number) {
  ok(root, "step", "start", role, id, String(n));
  ok(root, "step", "done", role, id, String(n), bukti(root, role, id, n));
}
const sendBack = (id = "T-1") => ["inbox", "send", "reviewer", input({ id, dari: "coder", tujuan: "review" })];

test("step start kedua ditolak selama ada step sedang", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  work(root, "coder", "T-2");
  ok(root, "step", "start", "coder", "T-1", "1");
  const before = raw(root, inboxPath("coder"));
  refused(root, ["step", "start", "coder", "T-1", "2"], /sedang/);
  refused(root, ["step", "start", "coder", "T-2", "1"], /sedang/);
  assert.equal(raw(root, inboxPath("coder")), before);
});

test("step done ditolak bila belum sedang atau bukti kosong", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  refused(root, ["step", "done", "coder", "T-1", "1", bukti(root, "coder", "T-1", 1)], /belum sedang/);
  ok(root, "step", "start", "coder", "T-1", "1");
  refused(root, ["step", "done", "coder", "T-1", "1", bukti(root, "coder", "T-1", 1, "  \n")], /bukti kosong/);
  ok(root, "step", "done", "coder", "T-1", "1", bukti(root, "coder", "T-1", 1));
  const [entry] = records(root, inboxPath("coder"));
  assert.deepEqual([entry.status, entry.langkah[0].status, entry.langkah[0].bukti], ["in-progress", "selesai", "tes lulus 8/8"]);
  refused(root, ["step", "start", "coder", "T-1", "1"], /selesai/);
});

test("criteria done", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  ok(root, "criteria", "done", "coder", "T-1", "2");
  assert.deepEqual(records(root, inboxPath("coder"))[0].kriteria.map((k) => k.selesai), [false, true]);
  refused(root, ["criteria", "done", "coder", "T-1", "9"], /kriteria/);
});

test("close ditolak bila ada step belum selesai; diizinkan bila blocked", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  refused(root, ["inbox", "close", "coder", "T-1", input("hasil")], /belum selesai/);
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diblokir"));
  assert.deepEqual(lines(ok(root, "list", "inbox", "coder")), []);
  const [entry] = records(root, inboxPath("coder"));
  assert.deepEqual([entry.status, entry.hasil], ["ditutup", "diblokir"]);
  assert.equal(lines(ok(root, "find", "diblokir"))[0].id, "T-1");
  assert.match(ok(root, "resume", "coder"), /TIDAK ADA/);
  refused(root, ["inbox", "status", "coder", "T-1", "todo"], /tidak ada entri aktif/);
});

test("entri ditutup dengan step sedang tidak memblokir step start dan tidak muncul di resume", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  ok(root, "step", "start", "coder", "T-1", "1");
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diblokir"));
  work(root, "coder", "T-2");
  assert.match(ok(root, "resume", "coder"), /^\{"id":"T-2",.*\nBERIKUTNYA 1\n/);
  ok(root, "step", "start", "coder", "T-2", "1");
  ok(root, "check");
});

test("send ditolak bila masih ada step todo", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  finish(root, "coder", "T-1", 1);
  ok(root, "step", "start", "coder", "T-1", "2");
  refused(root, sendBack(), /belum selesai/);
  refused(root, sendBack("LAIN"), /belum selesai/);
  assert.ok(!existsSync(join(root, inboxPath("reviewer"))));
});

test("send diizinkan bila hanya step terakhir sedang; close menyelesaikannya", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  finish(root, "coder", "T-1", 1);
  finish(root, "coder", "T-1", 2);
  ok(root, "step", "start", "coder", "T-1", "3");
  ok(root, ...sendBack());
  ok(root, "inbox", "close", "coder", "T-1", input("terkirim"));
  const last = records(root, inboxPath("coder"))[0].langkah[2];
  assert.deepEqual([last.status, last.bukti], ["selesai", "terkirim"]);
});

test("entri tanpa langkah tidak bisa ditutup atau dikirim balik", () => {
  const root = newRoot();
  work(root, "coder", "T-1", []);
  ok(root, "inbox", "status", "coder", "T-1", "in-progress");
  refused(root, ["inbox", "close", "coder", "T-1", input("hasil")], /tanpa langkah/);
  refused(root, sendBack(), /tanpa langkah/);
});

test("resume mencetak isi entri sekali dan menandai step sedang tanpa teks", () => {
  const root = newRoot();
  work(root, "coder", "T-2");
  work(root, "coder", "T-1");
  assert.match(ok(root, "resume", "coder"), /^\{"id":"T-1",.*\nBERIKUTNYA 1\n$/);
  finish(root, "coder", "T-2", 1);
  ok(root, "step", "start", "coder", "T-2", "2");
  const out = ok(root, "resume", "coder");
  const [json, ...rest] = out.trimEnd().split("\n");
  assert.deepEqual(rest, ["SEDANG 2"]);
  assert.deepEqual(JSON.parse(json), records(root, inboxPath("coder")).find((e) => e.id === "T-2"));
  for (const teks of ["satu", "dua", "tiga"]) assert.equal(out.split(`"${teks}"`).length - 1, 1, teks);
  assert.equal(out.split("dua").length - 1, 1);
});

test("resume: entri tanpa langkah", () => {
  const root = newRoot();
  work(root, "coder", "T-1", []);
  assert.match(ok(root, "resume", "coder"), /\nBERIKUTNYA: belum ada langkah \(tambahkan dengan step add\)\n$/);
});

test("list task meringkas task blocked; get dan find tetap lengkap", () => {
  const root = newRoot();
  for (const [id, status] of [["T-1", "blocked"], ["T-2", "todo"], ["T-3", "in-progress"], ["T-4", "done"]]) {
    ok(root, "add", "task", input(task(id, status)));
  }
  const before = raw(root, TASKS);
  assert.deepEqual(lines(ok(root, "list", "task")), [
    { id: "T-1", status: "blocked" },
    task("T-2", "todo"),
    task("T-3", "in-progress"),
  ]);
  assert.deepEqual(lines(ok(root, "get", "T-1")), [task("T-1", "blocked")]);
  assert.deepEqual(lines(ok(root, "find", "tugas T-1")), [task("T-1", "blocked")]);
  ok(root, "resume", "coder");
  assert.equal(raw(root, TASKS), before);
});

function gitRoot() {
  const root = newRoot();
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root }).status, 0);
  return root;
}

test("resume memperingatkan perubahan tanpa step", () => {
  const root = gitRoot();
  work(root, "coder", "T-1");
  put(root, "src/a.js", "1");
  assert.match(ok(root, "resume", "coder"), /^PERINGATAN:.*src\/a\.js/m);
  ok(root, "step", "start", "coder", "T-1", "1");
  assert.doesNotMatch(ok(root, "resume", "coder"), /PERINGATAN/);
  ok(root, "step", "done", "coder", "T-1", "1", bukti(root, "coder", "T-1", 1));
  const [step] = records(root, inboxPath("coder"))[0].langkah;
  assert.match(step.awal, /src\/a\.js/);
  assert.match(step.akhir, /src\/a\.js/);
  assert.doesNotMatch(ok(root, "resume", "coder"), /PERINGATAN/);
  put(root, "src/b.js", "2");
  assert.match(ok(root, "resume", "coder"), /^PERINGATAN:.*src\/b\.js/m);
});

test("perubahan di .memory, .agents, dan tmp tidak memicu peringatan", () => {
  const root = gitRoot();
  work(root, "coder", "T-1");
  put(root, ".memory/catatan.md", "x");
  put(root, "tmp/x.txt", "x");
  assert.doesNotMatch(ok(root, "resume", "coder"), /PERINGATAN/);
});

for (const status of ["todo", "in-progress", "blocked"]) {
  test(`send menolak ID yang masih aktif (${status})`, () => {
    const root = newRoot();
    work(root, "coder", "T-1");
    if (status === "in-progress") ok(root, "step", "start", "coder", "T-1", "1");
    if (status === "blocked") ok(root, "inbox", "status", "coder", "T-1", "blocked");
    const before = raw(root, inboxPath("coder"));
    refused(root, ["inbox", "send", "coder", input({ id: "T-1", dari: "planner" })], /T-1 masih aktif/);
    assert.equal(raw(root, inboxPath("coder")), before);
  });
}

test("send menerima ID yang entri lamanya sudah ditutup", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diganti"));
  ok(root, "inbox", "send", "coder", input({ id: "T-1", dari: "planner" }));
  assert.deepEqual(records(root, inboxPath("coder")).map((e) => e.status), ["todo", "ditutup"]);
  assert.equal(lines(ok(root, "list", "inbox", "coder")).length, 1);
});

// send menolak duplikat, jadi keadaan ini (mis. hasil merge) dibuat langsung di berkas.
test("dua entri aktif ber-ID sama ditolak", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  const [entry] = records(root, inboxPath("coder"));
  put(root, inboxPath("coder"), `[\n${JSON.stringify(entry)},\n${JSON.stringify(entry)}\n]\n`);
  const before = raw(root, inboxPath("coder"));
  for (const args of [
    ["step", "add", "coder", "T-1", input(["x"])],
    ["step", "start", "coder", "T-1", "1"],
    ["step", "done", "coder", "T-1", "1", bukti(root, "coder", "T-1", 1)],
    ["inbox", "close", "coder", "T-1", input("h")],
  ]) {
    refused(root, args, /2 entri aktif/);
  }
  assert.equal(raw(root, inboxPath("coder")), before);
});

test("check gagal bila task done punya step belum selesai", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1")));
  work(root, "coder", "T-1");
  ok(root, "check");
  ok(root, "task", "status", "T-1", "done");
  refused(root, ["check"], /T-1.*belum selesai/);
});

test("check: entri blocked yang sudah digantikan tidak dihitung", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1")));
  work(root, "coder", "T-1");
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diganti"));
  work(root, "coder", "T-1", ["ulang"]);
  finish(root, "coder", "T-1", 1);
  ok(root, "inbox", "close", "coder", "T-1", input("selesai"));
  ok(root, "task", "status", "T-1", "done");
  ok(root, "check");
});

test("check: tanpa entri aktif, entri ditutup terbaru dipakai", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1", "done")));
  work(root, "coder", "T-1", ["lama"]);
  finish(root, "coder", "T-1", 1);
  ok(root, "inbox", "close", "coder", "T-1", input("selesai"));
  ok(root, "check");
  work(root, "coder", "T-1", ["ulang"]);
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diblokir"));
  refused(root, ["check"], /T-1.*belum selesai/);
});

test("check menolak berkas yang diedit tangan", () => {
  const root = newRoot();
  put(root, TASKS, JSON.stringify([task("T-1", "selesai")], null, 2));
  refused(root, ["check"], /tasks\.json/);
});

test("berkas *-archive.json tidak dibaca atau ditulis; migrate tidak dikenal", () => {
  const root = newRoot();
  const paths = [".memory/tasks-archive.json", ".agents/inbox/coder-archive.json"];
  for (const path of paths) put(root, path, "[,");
  ok(root, "add", "task", input(task("T-1", "done")));
  work(root, "coder", "T-1", ["satu"]);
  finish(root, "coder", "T-1", 1);
  ok(root, "inbox", "close", "coder", "T-1", input("h"));
  ok(root, "check");
  for (const path of paths) assert.equal(raw(root, path), "[,");
  refused(root, ["migrate"], /perintah:/);
});

// ---------- daftar ID ----------

const decision = (id: string) => input({ id, keputusan: `isi ${id}` });

test("list decision hanya mencetak ID, urut nomor", () => {
  const root = newRoot();
  for (const id of ["D-002", "D-010", "D-001"]) ok(root, "add", "decision", decision(id));
  assert.equal(ok(root, "list", "decision"), "D-001\nD-002\nD-010\n");
});

test("next memberi ID bebas berikutnya, termasuk dari task done dan inbox", () => {
  const root = newRoot();
  assert.equal(ok(root, "next", "D"), "D-001\n");
  ok(root, "add", "decision", decision("D-061"));
  ok(root, "add", "task", input(task("T-007", "done")));
  ok(root, "add", "task", input(task("T-002")));
  ok(root, "inbox", "send", "coder", input({ id: "F-004", dari: "coder" }));
  assert.equal(ok(root, "next", "D"), "D-062\n");
  assert.equal(ok(root, "next", "T"), "T-008\n");
  assert.equal(ok(root, "next", "F"), "F-005\n");
  refused(root, ["next"], /pakai: next/);
  refused(root, ["next", "D-"], /pakai: next/);
});

// ---------- catatan progres dan format tmp (D-101) ----------

test("step note menambah catatan hanya pada step sedang; berkas kosong ditolak", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  refused(root, ["step", "note", "coder", "T-1", "1", input("a")], /belum sedang/);
  ok(root, "step", "start", "coder", "T-1", "1");
  const before = raw(root, inboxPath("coder"));
  refused(root, ["step", "note", "coder", "T-1", "1", input("  \n")], /catatan kosong/);
  assert.equal(raw(root, inboxPath("coder")), before);
  ok(root, "step", "note", "coder", "T-1", "1", input("sudah a\n"));
  ok(root, "step", "note", "coder", "T-1", "1", input("sudah b"));
  assert.equal(records(root, inboxPath("coder"))[0].langkah[0].catatan, "sudah a\nsudah b");
});

test("resume step sedang menampilkan catatan lalu berkas berubah, yang baru ditandai", () => {
  const root = gitRoot();
  work(root, "coder", "T-1");
  put(root, "src/lama.js", "1");
  ok(root, "step", "start", "coder", "T-1", "1");
  put(root, "src/baru.js", "2");
  ok(root, "step", "note", "coder", "T-1", "1", input("berikutnya: tulis tes"));
  const out = ok(root, "resume", "coder");
  assert.match(
    out,
    /\nSEDANG 1\nCATATAN:\nberikutnya: tulis tes\nBERKAS BERUBAH \(\* = baru sejak awal step\):\n\* \?\? src\/baru\.js\n  \?\? src\/lama\.js\n$/,
  );
});

test("resume: semua step selesai tetapi entri terbuka mencetak petunjuk", () => {
  const root = newRoot();
  work(root, "coder", "T-1", ["satu"]);
  finish(root, "coder", "T-1", 1);
  assert.match(ok(root, "resume", "coder"), /\nSEMUA STEP SELESAI: kirim handoff .*inbox close/);
});

test("step done menolak bukti di luar format tmp tanpa mengubah berkas", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  ok(root, "step", "start", "coder", "T-1", "1");
  const before = raw(root, inboxPath("coder"));
  const paths = [
    "bukti.txt",
    "tmp/bukti.txt",
    "tmp/T-2/coder/p0-step-01.txt",
    "tmp/T-1/reviewer/p0-step-01.txt",
    "tmp/T-1/coder/p1-step-01.txt",
    "tmp/T-1/coder/p0-step-02.txt",
    "tmp/T-1/coder/p0-step-1.txt",
    "tmp/T-1/coder/p0-step-01-Bukti.txt",
    "tmp/T-1/coder/p0-step-01",
  ];
  for (const path of paths) {
    put(root, path, "x");
    refused(root, ["step", "done", "coder", "T-1", "1", join(root, path)], /format bukti/);
  }
  refused(root, ["step", "done", "coder", "T-1", "1", input("x")], /format bukti/);
  assert.equal(raw(root, inboxPath("coder")), before);
  put(root, "tmp/T-1/coder/p0-step-01.log", "x");
  ok(root, "step", "done", "coder", "T-1", "1", join(root, "tmp/T-1/coder/p0-step-01.log"));
});

test("entri lama tanpa field catatan tetap terbaca", () => {
  const root = newRoot();
  const step = { n: 1, teks: "satu", status: "sedang", bukti: "", awal: "", akhir: "" };
  const entry = { id: "T-1", status: "in-progress", langkah: [step] };
  put(root, inboxPath("coder"), `[\n${JSON.stringify(entry)}\n]\n`);
  assert.match(ok(root, "resume", "coder"), /\nSEDANG 1\n$/);
  ok(root, "check");
  ok(root, "step", "note", "coder", "T-1", "1", input("lanjut"));
  assert.equal(records(root, inboxPath("coder"))[0].langkah[0].catatan, "lanjut");
});
