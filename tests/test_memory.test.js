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
const ARCHIVE = ".memory/tasks-archive.json";
const DECISIONS = ".memory/decisions.json";

const newRoot = () => mkdtempSync(join(tmpdir(), "memory-"));
const run = (root, ...args) =>
  spawnSync(process.execPath, [TOOL, ...args], { encoding: "utf8", env: { ...process.env, MEMORY_ROOT: root } });

function ok(root, ...args) {
  const r = run(root, ...args);
  assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
}

function refused(root, args, pattern) {
  const r = run(root, ...args);
  assert.equal(r.status, 1, `harus ditolak: ${args.join(" ")}\n${r.stdout}${r.stderr}`);
  assert.equal(r.stderr.trim().split("\n").length, 1, r.stderr);
  if (pattern) assert.match(r.stderr, pattern);
}

// Berkas masukan sengaja di luar root agar tidak muncul di git status root.
function input(value, { bom = false } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "memory-in-")), "input");
  const text = typeof value === "string" ? value : JSON.stringify(value);
  writeFileSync(file, (bom ? "\uFEFF" : "") + text);
  return file;
}

function put(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}
const raw = (root, path) => readFileSync(join(root, path), "utf8");
const records = (root, path) => JSON.parse(raw(root, path));
const lines = (out) => out.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

const task = (id, status = "todo") => ({ id, task: `tugas ${id}`, owner: "Coder", status, handoff: "-" });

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

test("task done terarsip, dan bisa kembali", () => {
  const root = newRoot();
  ok(root, "add", "task", input(task("T-1")));
  ok(root, "add", "task", input(task("T-2")));
  ok(root, "task", "status", "T-1", "done");
  assert.deepEqual(records(root, TASKS).map((t) => t.id), ["T-2"]);
  assert.deepEqual(records(root, ARCHIVE).map((t) => [t.id, t.status]), [["T-1", "done"]]);
  assert.deepEqual(lines(ok(root, "list", "task")).map((t) => t.id), ["T-2"]);
  ok(root, "task", "status", "T-1", "todo");
  assert.deepEqual(records(root, ARCHIVE), []);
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
    assert.ok(!existsSync(join(root, ARCHIVE)), "arsip harus digulung balik");
    assert.ok(!existsSync(join(root, `${TASKS}.tmp`)));
  } finally {
    chmodSync(join(root, TASKS), 0o666);
  }
});

// ---------- Task 2 ----------

const inboxPath = (role) => `.agents/inbox/${role}.json`;
const archivePath = (role) => `.agents/inbox/${role}-archive.json`;
const BUKTI = () => input("tes lulus 8/8");

// Entri di inbox role; langkah ditambahkan lewat step add.
function work(root, role, id, steps = ["satu", "dua", "tiga"], dari = "planner") {
  ok(root, "inbox", "send", role, input({ id, dari, tujuan: "t", kriteria: ["k1", "k2"] }));
  if (steps.length) ok(root, "step", "add", role, id, input(steps));
}
function finish(root, role, id, n) {
  ok(root, "step", "start", role, id, String(n));
  ok(root, "step", "done", role, id, String(n), BUKTI());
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
  refused(root, ["step", "done", "coder", "T-1", "1", BUKTI()], /belum sedang/);
  ok(root, "step", "start", "coder", "T-1", "1");
  refused(root, ["step", "done", "coder", "T-1", "1", input("  \n")], /bukti/);
  ok(root, "step", "done", "coder", "T-1", "1", BUKTI());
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
  assert.deepEqual(records(root, inboxPath("coder")), []);
  const [entry] = records(root, archivePath("coder"));
  assert.deepEqual([entry.status, entry.hasil], ["ditutup", "diblokir"]);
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
  const last = records(root, archivePath("coder"))[0].langkah[2];
  assert.deepEqual([last.status, last.bukti], ["selesai", "terkirim"]);
});

test("entri tanpa langkah tidak bisa ditutup atau dikirim balik", () => {
  const root = newRoot();
  work(root, "coder", "T-1", []);
  ok(root, "inbox", "status", "coder", "T-1", "in-progress");
  refused(root, ["inbox", "close", "coder", "T-1", input("hasil")], /tanpa langkah/);
  refused(root, sendBack(), /tanpa langkah/);
});

test("resume menyebut step sedang sesudah step start", () => {
  const root = newRoot();
  work(root, "coder", "T-2");
  work(root, "coder", "T-1");
  assert.match(ok(root, "resume", "coder"), /ENTRI T-1 \(todo/);
  finish(root, "coder", "T-2", 1);
  ok(root, "step", "start", "coder", "T-2", "2");
  const out = ok(root, "resume", "coder");
  assert.match(out, /ENTRI T-2 \(in-progress/);
  assert.match(out, /SELESAI 1: satu/);
  assert.match(out, /SEDANG 2: dua/);
  assert.doesNotMatch(out, /PERINGATAN/);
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
  ok(root, "step", "done", "coder", "T-1", "1", BUKTI());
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

test("send menerima ID yang entri lamanya sudah diarsipkan", () => {
  const root = newRoot();
  work(root, "coder", "T-1");
  ok(root, "inbox", "status", "coder", "T-1", "blocked");
  ok(root, "inbox", "close", "coder", "T-1", input("diganti"));
  ok(root, "inbox", "send", "coder", input({ id: "T-1", dari: "planner" }));
  assert.equal(records(root, inboxPath("coder")).length, 1);
  assert.equal(records(root, archivePath("coder")).length, 1);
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
    ["step", "done", "coder", "T-1", "1", BUKTI()],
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

test("check menolak berkas yang diedit tangan", () => {
  const root = newRoot();
  put(root, TASKS, JSON.stringify([task("T-1", "selesai")], null, 2));
  refused(root, ["check"], /tasks\.json/);
});

// ---------- Task 3 ----------

const ODD_DECISION = "| D-002 | pakai a | b | alasan | - |";

const SOURCES = {
  ".memory/tasks.md": [
    "# Tasks", "", "Pembuka.", "", "## Aktif", "",
    "| ID    | Task | Owner | Status | Handoff |",
    "| ----- | ---- | ----- | ------ | ------- |",
    "| T-002 | dua `a\\|b` | Coder | todo | plan |",
    "<!-- TASKS_INSERT -->", "", "## Arsip", "",
    "| ID | Task | Owner | Status | Handoff |",
    "| --- | --- | --- | --- | --- |",
    "| T-001 | satu | Coder | done | - |",
    "<!-- ARSIP_INSERT -->", "",
  ],
  ".memory/decisions.md": [
    "# Decisions", "", "Format: `D-nnn | Keputusan`", "",
    "| ID | Keputusan | Alasan | Menggantikan |",
    "| --- | --- | --- | --- |",
    "| D-001 | pakai x | murah |  |",
    ODD_DECISION,
    "<!-- DECISIONS_INSERT -->", "",
  ],
  ".agents/inbox/planner.md": [
    "# Inbox: Planner", "", "<!-- INBOX_INSERT -->", "", "## Arsip", "",
    "## Handoff webcheck dari Coder (sesi panjang) ke Planner (Putaran 0)", "", "- Status: ditutup", "- Tujuan: x", "",
  ],
  ".agents/inbox/coder.md": [
    "# Inbox: Coder", "", "Pesan masuk.", "",
    "<!-- INBOX_INSERT -->", "", "## Arsip", "",
    "## Handoff T-002 dari Planner ke Coder (Putaran 1)", "",
    "- Status: todo",
    "- Kriteria selesai:",
    "  - [x] sudah",
    "  - [ ] belum \"kutip\" \\ |",
    "- Langkah:",
    "  - [ ] 1. bukan kriteria",
    "",
  ],
  ".agents/inbox/reviewer.md": [
    "# Inbox: Reviewer", "", "<!-- INBOX_INSERT -->", "", "## Arsip", "",
    "## Handoff T-001 dari Coder ke Reviewer (Putaran 0)", "", "- Status: ditutup", "",
    "<!-- INBOX_INSERT -->", "", "## Arsip", "",
    "## Handoff T-001 dari Coder ke Reviewer (Putaran 0)", "", "- Status: ditutup", "",
  ],
};
const TARGETS = [
  DECISIONS, TASKS, ARCHIVE,
  ...["planner", "coder", "reviewer"].flatMap((r) => [inboxPath(r), archivePath(r)]),
];

function sample(change = {}, { eol = "\n", bom = "" } = {}) {
  const root = newRoot();
  for (const [path, content] of Object.entries(SOURCES)) {
    const edit = change[path] || ((l) => l);
    put(root, path, bom + edit([...content]).join(eol));
  }
  return root;
}
const noTargets = (root) => TARGETS.forEach((path) => assert.ok(!existsSync(join(root, path)), path));

for (const [name, options] of [["LF", {}], ["CRLF dan BOM", { eol: "\r\n", bom: "\uFEFF" }]]) {
  test(`migrate menyimpan semua record (${name})`, () => {
    const root = sample({}, options);
    const out = ok(root, "migrate");
    assert.match(out, /tasks-archive\.json: 1/);
    assert.match(out, /reviewer-archive\.json: 2/);
    assert.deepEqual(records(root, TASKS), [
      { id: "T-002", task: "dua `a\\|b`", owner: "Coder", status: "todo", handoff: "plan" },
    ]);
    assert.equal(records(root, ARCHIVE)[0].id, "T-001");
    assert.deepEqual(records(root, DECISIONS), [
      { id: "D-001", keputusan: "pakai x", alasan: "murah", menggantikan: "" },
      { id: "D-002", teks: ODD_DECISION },
    ]);
    const [active] = records(root, inboxPath("coder"));
    assert.deepEqual([active.id, active.dari, active.ke, active.putaran, active.status], ["T-002", "planner", "coder", 1, "todo"]);
    assert.equal(active.teks, SOURCES[".agents/inbox/coder.md"].slice(8, -1).join("\n"));
    assert.deepEqual(active.kriteria, [
      { n: 1, teks: "sudah", selesai: true },
      { n: 2, teks: 'belum "kutip" \\ |', selesai: false },
    ]);
    assert.deepEqual(records(root, archivePath("planner")).map((e) => [e.id, e.dari]), [["webcheck", "coder"]]);
    assert.equal(records(root, archivePath("reviewer")).length, 2);
    for (const path of Object.keys(SOURCES)) assert.ok(existsSync(join(root, path)), `${path} tidak boleh dihapus`);
    ok(root, "check");
  });
}

const after = (marker, line) => (l) => {
  l.splice(l.indexOf(marker) + 1, 0, "", line);
  return l;
};
for (const [name, change] of [
  ["teks liar sesudah marker", { ".agents/inbox/coder.md": after("## Arsip", "catatan tercecer") }],
  ["heading tidak dikenal", { ".agents/inbox/coder.md": (l) => [...l, "## Catatan", "isi"] }],
  ["heading handoff tidak baku", { ".agents/inbox/coder.md": (l) => [...l, "## Handoff tanpa arah"] }],
  ["entri di pembuka", { ".agents/inbox/coder.md": after("Pesan masuk.", "- Status: todo") }],
  ["baris liar di tasks", { ".memory/tasks.md": after("<!-- TASKS_INSERT -->", "T-003 tanpa tabel") }],
  ["baris tabel di pembuka", { ".memory/decisions.md": after("# Decisions", "| D-000 | a | b | c |") }],
  ["status task asing", { ".memory/tasks.md": (l) => l.map((x) => x.replace("| todo |", "| nanti |")) }],
]) {
  test(`migrate menolak tanpa menulis: ${name}`, () => {
    const root = sample(change);
    refused(root, ["migrate"], /\.md/);
    noTargets(root);
  });
}

test("migrate menerima catatan pembuka bagian Arsip", () => {
  const note = "(Entri `done` dipindahkan ke sini. Jangan dihapus.)";
  const root = sample({ ".agents/inbox/planner.md": after("## Arsip", note) });
  ok(root, "migrate");
  assert.equal(records(root, archivePath("planner")).length, 1);
});

test("migrate menolak bila .json sudah ada", () => {
  const root = sample();
  put(root, DECISIONS, "[\n]\n");
  refused(root, ["migrate"], /decisions\.json/);
  assert.equal(raw(root, DECISIONS), "[\n]\n");
  assert.ok(!existsSync(join(root, TASKS)));
});

// ---------- daftar ID ----------

const decision = (id) => input({ id, keputusan: `isi ${id}` });

test("list decision hanya mencetak ID, urut nomor", () => {
  const root = newRoot();
  for (const id of ["D-002", "D-010", "D-001"]) ok(root, "add", "decision", decision(id));
  assert.equal(ok(root, "list", "decision"), "D-001\nD-002\nD-010\n");
});

test("next memberi ID bebas berikutnya, termasuk dari arsip task dan inbox", () => {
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
