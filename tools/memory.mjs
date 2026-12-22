#!/usr/bin/env node
// Satu-satunya pembaca dan penulis memory JSON (D-061).
// Spec: docs/superpowers/specs/2026-12-22-memory-hybrid-design.md
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(process.env.MEMORY_ROOT || join(dirname(fileURLToPath(import.meta.url)), ".."));
const ROLES = ["planner", "coder", "reviewer"];
const TASK_STATUS = ["todo", "in-progress", "blocked", "done"];
const INBOX_STATUS = ["todo", "in-progress", "blocked", "ditutup"];

const FILES = {
  decisions: ".memory/decisions.json",
  tasks: ".memory/tasks.json",
  tasksArchive: ".memory/tasks-archive.json",
};
for (const role of ROLES) {
  FILES[role] = `.agents/inbox/${role}.json`;
  FILES[`${role}Archive`] = `.agents/inbox/${role}-archive.json`;
}

class Refusal extends Error {}
const refuse = (message) => {
  throw new Refusal(message);
};

const stripBom = (text) => text.replace(/^\uFEFF/, "");

// ---------- penyimpanan ----------

// Semua berkas dibaca tiap perintah, sehingga satu berkas rusak menghentikan semua penulisan.
function load() {
  const store = {};
  for (const [key, path] of Object.entries(FILES)) {
    const full = join(ROOT, path);
    if (!existsSync(full)) {
      store[key] = [];
      continue;
    }
    let data;
    try {
      data = JSON.parse(stripBom(readFileSync(full, "utf8")));
    } catch (error) {
      refuse(`berkas rusak (JSON tidak sah atau konflik merge): ${path}: ${error.message}`);
    }
    if (!Array.isArray(data) || data.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
      refuse(`berkas rusak (bukan array record): ${path}`);
    }
    store[key] = data;
  }
  return store;
}

const serialize = (records) => `[\n${records.map((r) => JSON.stringify(r)).join(",\n")}${records.length ? "\n" : ""}]\n`;

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Rename bisa gagal EPERM saat Drive menyinkronkan: 1 percobaan + 5 ulangan.
function replaceFile(full, text) {
  mkdirSync(dirname(full), { recursive: true });
  const tmp = `${full}.tmp`;
  writeFileSync(tmp, text, "utf8");
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSync(tmp, full);
      return;
    } catch (error) {
      if (error.code !== "EPERM" || attempt >= 5) {
        rmSync(tmp, { force: true });
        throw error;
      }
      sleep(200);
    }
  }
}

// Menulis beberapa berkas; bila salah satu gagal, yang sudah tertulis dikembalikan.
function save(store, keys) {
  const done = [];
  for (const key of keys) {
    const full = join(ROOT, FILES[key]);
    const before = existsSync(full) ? readFileSync(full, "utf8") : null;
    try {
      replaceFile(full, serialize(store[key]));
    } catch (error) {
      for (const [path, text] of done.reverse()) {
        if (text === null) rmSync(path, { force: true });
        else replaceFile(path, text);
      }
      refuse(`gagal menulis ${FILES[key]}: ${error.code || error.message}`);
    }
    done.push([full, before]);
  }
}

// ---------- masukan ----------

function readText(file) {
  if (!file) refuse("berkas masukan belum disebut");
  let text;
  try {
    text = readFileSync(resolve(file), "utf8");
  } catch (error) {
    refuse(`berkas masukan tidak bisa dibaca: ${file} (${error.code})`);
  }
  return stripBom(text).replace(/\r\n/g, "\n");
}

function readJson(file) {
  const text = readText(file);
  try {
    return JSON.parse(text);
  } catch (error) {
    return refuse(`berkas masukan bukan JSON sah: ${file}: ${error.message}`);
  }
}

function readObject(file, allowed) {
  const value = readJson(file);
  if (!value || typeof value !== "object" || Array.isArray(value)) refuse("masukan harus satu objek JSON");
  const unknown = Object.keys(value).filter((k) => !allowed.includes(k));
  if (unknown.length) refuse(`field tidak dikenal: ${unknown.join(", ")}`);
  if (typeof value.id !== "string" || !/^\S+$/.test(value.id)) refuse("field id wajib, tanpa spasi");
  return value;
}

const need = (value, name) => {
  if (typeof value !== "string" || !value.trim()) refuse(`field ${name} wajib diisi`);
};
const checkRole = (role) => (ROLES.includes(role) ? role : refuse(`role tidak dikenal: ${role} (${ROLES.join("|")})`));
const checkStatus = (status, list) =>
  list.includes(status) ? status : refuse(`status tidak sah: ${status} (${list.join("|")})`);

// Tepat satu entri aktif; tidak pernah memilih di antara entri ber-ID sama.
function activeEntry(store, role, id) {
  const found = store[checkRole(role)].filter((e) => e.id === id);
  if (found.length === 0) refuse(`tidak ada entri aktif ${id} di inbox ${role}`);
  if (found.length > 1) refuse(`ada ${found.length} entri aktif ber-ID ${id} di inbox ${role}; tidak dipilih salah satu`);
  return found[0];
}

// ---------- perintah ----------

const print = (records) => {
  for (const record of records) console.log(JSON.stringify(record));
};
const allRecords = (store) => Object.keys(FILES).flatMap((key) => store[key]);
const strings = (value) =>
  value && typeof value === "object" ? Object.values(value).flatMap(strings) : [String(value)];

function add(store, kind, file) {
  if (kind === "decision") {
    const input = readObject(file, ["id", "keputusan", "alasan", "menggantikan"]);
    need(input.keputusan, "keputusan");
    if (store.decisions.some((d) => d.id === input.id)) refuse(`ID sudah dipakai: ${input.id}`);
    const { id, keputusan, alasan = "", menggantikan = "" } = input;
    store.decisions.push({ id, keputusan, alasan, menggantikan });
    return save(store, ["decisions"]);
  }
  if (kind === "task") {
    const input = readObject(file, ["id", "task", "owner", "status", "handoff"]);
    const { id, task, owner, status = "todo", handoff = "" } = input;
    need(task, "task");
    need(owner, "owner");
    checkStatus(status, TASK_STATUS);
    if ([...store.tasks, ...store.tasksArchive].some((t) => t.id === id)) refuse(`ID sudah dipakai: ${id}`);
    const key = status === "done" ? "tasksArchive" : "tasks";
    store[key].push({ id, task, owner, status, handoff });
    return save(store, [key]);
  }
  return refuse("pakai: add decision|task <berkas.json>");
}

function taskStatus(store, id, status) {
  checkStatus(status, TASK_STATUS);
  const found = [];
  for (const key of ["tasks", "tasksArchive"]) {
    for (const record of store[key]) if (record.id === id) found.push([key, record]);
  }
  if (found.length === 0) refuse(`task tidak ada: ${id}`);
  if (found.length > 1) refuse(`ada ${found.length} task ber-ID ${id}; tidak dipilih salah satu`);
  const [from, record] = found[0];
  const to = status === "done" ? "tasksArchive" : "tasks";
  record.status = status;
  if (from === to) return save(store, [from]);
  store[from].splice(store[from].indexOf(record), 1);
  store[to].push(record);
  // Tujuan ditulis dulu: bila penulisan putus, record tidak hilang.
  return save(store, [to, from]);
}

const SEND_FIELDS = [
  "id", "dari", "ke", "putaran", "status", "tujuan", "berkas",
  "kriteria", "verifikasi", "langkah", "bukti", "batasan", "hasil",
];

const newSteps = (texts, start = 0) => {
  if (!Array.isArray(texts) || texts.some((t) => typeof t !== "string" || !t.trim())) {
    refuse("langkah harus array teks yang tidak kosong");
  }
  return texts.map((teks, i) => ({ n: start + i + 1, teks, status: "todo", bukti: "", awal: "", akhir: "" }));
};

function inboxSend(store, role, file) {
  checkRole(role);
  const input = readObject(file, SEND_FIELDS);
  const dari = checkRole(String(input.dari || "").toLowerCase());
  if (input.ke && input.ke !== role) refuse(`field ke (${input.ke}) tidak sama dengan tujuan kirim (${role})`);
  const status = checkStatus(input.status || "todo", ["todo", "blocked"]);
  // Entri ganda membuat step, status, dan close menolak keduanya.
  if (store[role].some((e) => e.id === input.id)) refuse(`ID ${input.id} masih aktif di inbox ${role}`);
  // Entri kerja pengirim harus tuntas sebelum menyerahkan ke role lain.
  if (dari !== role) {
    store[dari]
      .filter((e) => e.status === "in-progress" || (e.id === input.id && e.status === "todo"))
      .forEach(requireFinished);
  }
  const kriteria = (input.kriteria || []).map((teks, i) => ({ n: i + 1, teks: String(teks), selesai: false }));
  store[role].unshift({
    id: input.id,
    dari,
    ke: role,
    putaran: input.putaran ?? 0,
    status,
    tujuan: input.tujuan || "",
    berkas: input.berkas || [],
    kriteria,
    verifikasi: input.verifikasi || "",
    langkah: newSteps(input.langkah || []),
    bukti: input.bukti || "",
    batasan: input.batasan || "",
    hasil: input.hasil || "",
  });
  return save(store, [role]);
}

function inboxStatus(store, role, id, status) {
  checkStatus(status, INBOX_STATUS);
  if (status === "ditutup") refuse("untuk menutup entri pakai: inbox close <role> <ID> <berkas-hasil>");
  activeEntry(store, role, id).status = status;
  return save(store, [role]);
}

// ---------- checkpoint ----------

const IGNORED = [".memory/", ".agents/", "tmp/"];

// git status --porcelain tanpa memory dan tmp; kosong bila bukan repo git.
function gitStatus() {
  const result = spawnSync(
    "git",
    ["-C", ROOT, "-c", "core.quotePath=false", "status", "--porcelain", "--untracked-files=all"],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (result.status !== 0) return "";
  return result.stdout
    .split("\n")
    .filter((line) => {
      const path = line.slice(3).split(" -> ").pop().replace(/^"/, "");
      return line && !IGNORED.some((prefix) => path.startsWith(prefix));
    })
    .join("\n");
}

const stepsOf = (entry) => entry.langkah || [];
const runningStep = (entry) => stepsOf(entry).find((s) => s.status === "sedang");

function findStep(entry, n) {
  const step = stepsOf(entry).find((s) => String(s.n) === n);
  return step || refuse(`tidak ada step ${n} di entri ${entry.id}`);
}

// Boleh lanjut: blocked, atau semua step selesai, atau hanya step terakhir yang sedang.
function requireFinished(entry) {
  if (entry.status === "blocked") return;
  const steps = stepsOf(entry);
  if (!steps.length) refuse(`entri ${entry.id} tanpa langkah; tambahkan dengan step add`);
  const open = steps.filter((s) => s.status !== "selesai");
  if (!open.length || (open.length === 1 && open[0] === steps.at(-1) && open[0].status === "sedang")) return;
  refuse(`entri ${entry.id} punya step belum selesai: ${open.map((s) => s.n).join(", ")}`);
}

function stepAdd(store, role, id, file) {
  const entry = activeEntry(store, role, id);
  const steps = stepsOf(entry);
  entry.langkah = [...steps, ...newSteps(readJson(file), steps.length)];
  return save(store, [role]);
}

function stepStart(store, role, id, n) {
  const entry = activeEntry(store, role, id);
  const busy = store[role].find(runningStep);
  if (busy) refuse(`masih ada step sedang: ${busy.id} step ${runningStep(busy).n}`);
  const step = findStep(entry, n);
  if (step.status !== "todo") refuse(`step ${n} sudah ${step.status}`);
  if (entry.status === "blocked") refuse(`entri ${id} blocked; ubah dulu dengan inbox status`);
  entry.status = "in-progress";
  step.status = "sedang";
  step.awal = gitStatus();
  return save(store, [role]);
}

function completeStep(step, bukti) {
  step.status = "selesai";
  step.bukti = bukti;
  step.akhir = gitStatus();
}

function stepDone(store, role, id, n, file) {
  const step = findStep(activeEntry(store, role, id), n);
  if (step.status !== "sedang") refuse(`step ${n} belum sedang (status: ${step.status})`);
  const bukti = readText(file).trim();
  if (!bukti) refuse("bukti kosong");
  completeStep(step, bukti);
  return save(store, [role]);
}

function criteriaDone(store, role, id, n) {
  const item = (activeEntry(store, role, id).kriteria || []).find((k) => String(k.n) === n);
  if (!item) refuse(`tidak ada kriteria ${n} di entri ${id}`);
  item.selesai = true;
  return save(store, [role]);
}

function inboxClose(store, role, id, file) {
  const entry = activeEntry(store, role, id);
  const hasil = readText(file).trim();
  if (!hasil) refuse("hasil kosong");
  requireFinished(entry);
  // Step terakhir yang sedang adalah step pengiriman/penutupan itu sendiri.
  const last = runningStep(entry);
  if (last && entry.status !== "blocked") completeStep(last, hasil);
  entry.status = "ditutup";
  entry.hasil = hasil;
  store[role].splice(store[role].indexOf(entry), 1);
  const archive = `${role}Archive`;
  store[archive].unshift(entry);
  return save(store, [archive, role]);
}

function resume(store, role) {
  const entries = store[checkRole(role)];
  const entry =
    entries.find(runningStep) ||
    entries.find((e) => e.status === "in-progress") ||
    entries.find((e) => e.status === "todo");
  const done = entry ? stepsOf(entry).filter((s) => s.status === "selesai") : [];
  if (!entry) {
    console.log(`TIDAK ADA entri in-progress atau todo di inbox ${role}`);
  } else {
    print([entry]);
    console.log(`ENTRI ${entry.id} (${entry.status}, putaran ${entry.putaran}): ${entry.tujuan || ""}`);
    for (const step of done) console.log(`SELESAI ${step.n}: ${step.teks}`);
    const next = runningStep(entry) || stepsOf(entry).find((s) => s.status === "todo");
    if (next) console.log(`${next.status === "sedang" ? "SEDANG" : "BERIKUTNYA"} ${next.n}: ${next.teks}`);
    else if (!stepsOf(entry).length) console.log("BERIKUTNYA: belum ada langkah (tambahkan dengan step add)");
  }
  if (entries.some(runningStep)) return;
  // Pembanding: keadaan saat step selesai terakhir.
  const known = new Set((done.at(-1)?.akhir || "").split("\n"));
  const changed = gitStatus()
    .split("\n")
    .filter((line) => line && !known.has(line));
  if (changed.length) console.log(`PERINGATAN: ada perubahan tanpa step sedang: ${changed.join("; ")}`);
}

// ---------- migrasi ----------

const MARKER = /^<!-- (INBOX|TASKS|ARSIP|DECISIONS)_INSERT -->\s*$/;
const HEADING = /^## Handoff (\S+).*? dari (\S+).*? ke (\S+) \(Putaran (\d+)[^)]*\)/;

function sourceLines(path) {
  const full = join(ROOT, path);
  if (!existsSync(full)) refuse(`sumber tidak ada: ${path}`);
  return stripBom(readFileSync(full, "utf8")).split(/\r?\n/);
}

// Tiap baris harus menjadi record atau bagian yang dikenal; selain itu migrasi batal.
const stray = (path, index, line) =>
  refuse(`${path} baris ${index + 1} tidak masuk record mana pun: ${line.slice(0, 80)}`);

const cellsOf = (line) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());

function parseTable(path, onRow) {
  let preamble = true;
  sourceLines(path).forEach((line, i) => {
    const header = /^\|\s*ID\s*\|/.test(line);
    if (preamble) {
      if (!header && !line.startsWith("## ")) {
        if (line.startsWith("|") || MARKER.test(line)) stray(path, i, line);
        return;
      }
      preamble = false;
    }
    if (!line.trim() || header || /^\|[\s:|-]+\|\s*$/.test(line) || MARKER.test(line)) return;
    if (/^## (Aktif|Arsip)\s*$/.test(line)) return;
    const cells = line.startsWith("|") ? cellsOf(line) : [];
    if (!/^[A-Z]+-\d+$/.test(cells[0] || "")) stray(path, i, line);
    onRow(cells, line, i);
  });
}

function criteriaOf(lines) {
  const start = lines.findIndex((l) => l.startsWith("- Kriteria selesai:"));
  const found = [];
  if (start < 0) return found;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("- ")) break;
    const item = line.match(/^\s+- \[([ xX~])\] (.*)$/);
    if (item) found.push({ n: found.length + 1, teks: item[2], selesai: item[1].toLowerCase() === "x" });
  }
  return found;
}

function parseInbox(path, onEntry) {
  let entry = null;
  let preamble = true;
  let archiveIntro = false;
  const flush = () => {
    if (!entry) return;
    const { lines, index } = entry;
    while (!lines.at(-1).trim()) lines.pop();
    const head = lines[0].match(HEADING);
    if (!head) stray(path, index, lines[0]);
    const status = lines.join("\n").match(/^- Status:[ \t]*([\w-]+)/m)?.[1];
    if (!INBOX_STATUS.includes(status)) refuse(`${path} baris ${index + 1}: status entri tidak sah: ${status}`);
    const record = {
      id: head[1],
      dari: head[2].toLowerCase(),
      ke: head[3].toLowerCase(),
      putaran: Number(head[4]),
      status,
      teks: lines.join("\n"),
    };
    if (status !== "ditutup") record.kriteria = criteriaOf(lines);
    onEntry(record);
    entry = null;
  };
  sourceLines(path).forEach((line, i) => {
    const boundary = MARKER.test(line) || /^## Arsip\s*$/.test(line);
    if (line.startsWith("## Handoff")) {
      flush();
      preamble = false;
      archiveIntro = false;
      entry = { lines: [line], index: i };
    } else if (boundary) {
      flush();
      preamble = false;
      if (line.startsWith("## ")) archiveIntro = true;
    } else if (line.startsWith("## ")) {
      stray(path, i, line);
    } else if (entry) {
      entry.lines.push(line);
    } else if (preamble) {
      if (/^(###|- Status:)/.test(line)) stray(path, i, line);
    } else if (line.trim()) {
      // Catatan "(...)" di bawah ## Arsip adalah pembuka bagian, bukan record.
      if (!(archiveIntro && /^\(.*\)\s*$/.test(line))) stray(path, i, line);
    }
  });
  flush();
}

function migrate(store) {
  for (const path of Object.values(FILES)) {
    if (existsSync(join(ROOT, path))) refuse(`sudah ada, migrasi hanya sekali: ${path}`);
  }
  parseTable(".memory/decisions.md", (cells, line) => {
    const [id, keputusan, alasan, menggantikan] = cells;
    store.decisions.push(cells.length === 4 ? { id, keputusan, alasan, menggantikan } : { id, teks: line });
  });
  parseTable(".memory/tasks.md", (cells, line, i) => {
    const [id, task, owner, status, handoff] = cells;
    if (cells.length !== 5 || !TASK_STATUS.includes(status)) {
      refuse(`.memory/tasks.md baris ${i + 1}: kolom atau status tidak sah (${id})`);
    }
    store[status === "done" ? "tasksArchive" : "tasks"].push({ id, task, owner, status, handoff });
  });
  for (const role of ROLES) {
    parseInbox(`.agents/inbox/${role}.md`, (record) => {
      store[record.status === "ditutup" ? `${role}Archive` : role].push(record);
    });
  }
  // Semua sumber sudah lolos; baru menulis. Berkas .md tidak disentuh.
  save(store, Object.keys(FILES));
  for (const [key, path] of Object.entries(FILES)) console.log(`${path}: ${store[key].length}`);
}

// ---------- jaga ----------

function check(store) {
  const problems = [];
  for (const [key, path] of Object.entries(FILES)) {
    const full = join(ROOT, path);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, "utf8");
    if (text.startsWith("\uFEFF")) problems.push(`${path} ber-BOM`);
    if (text.trimEnd().split(/\r?\n/).length !== store[key].length + 2) {
      problems.push(`${path} bukan satu record per baris`);
    }
    if (store[key].some((r) => !r.id)) problems.push(`${path} memuat record tanpa id`);
  }
  for (const [key, list] of [["tasks", TASK_STATUS.filter((s) => s !== "done")], ["tasksArchive", ["done"]]]) {
    for (const t of store[key]) {
      if (!list.includes(t.status)) problems.push(`${FILES[key]}: ${t.id} berstatus ${t.status}`);
    }
  }
  for (const role of ROLES) {
    for (const e of store[role]) {
      if (!INBOX_STATUS.includes(e.status) || e.status === "ditutup") {
        problems.push(`${FILES[role]}: ${e.id} berstatus ${e.status}`);
      }
    }
    for (const e of store[`${role}Archive`]) {
      if (e.status !== "ditutup") problems.push(`${FILES[`${role}Archive`]}: ${e.id} berstatus ${e.status}`);
    }
    if (store[role].flatMap(stepsOf).filter((s) => s.status === "sedang").length > 1) {
      problems.push(`${FILES[role]}: lebih dari satu step sedang`);
    }
  }
  for (const { id } of store.tasksArchive) {
    for (const role of ROLES) {
      // Entri aktif; bila tidak ada, hanya entri arsip terbaru (yang lama sudah digantikan).
      const active = store[role].filter((e) => e.id === id);
      const latest = active.length ? active : store[`${role}Archive`].filter((e) => e.id === id).slice(0, 1);
      if (latest.some((e) => stepsOf(e).some((s) => s.status !== "selesai"))) {
        problems.push(`task ${id} done tetapi step ${role} belum selesai`);
      }
    }
  }
  if (problems.length) refuse(`check gagal: ${problems.join("; ")}`);
  console.log("check: OK");
}

const COMMANDS = {
  migrate: (store) => migrate(store),
  get(store, [id]) {
    const found = allRecords(store).filter((r) => r.id === id);
    if (!found.length) refuse(`tidak ada record ${id}`);
    print(found);
  },
  find(store, words) {
    const needle = words.join(" ").toLowerCase();
    if (!needle) refuse("pakai: find <kata>");
    print(allRecords(store).filter((r) => strings(r).some((s) => s.toLowerCase().includes(needle))));
  },
  list(store, [kind, role]) {
    if (kind === "task") return print(store.tasks);
    if (kind === "inbox") return print(store[checkRole(role)]);
    if (kind === "decision") {
      // ID saja agar hemat token; isinya diambil dengan get.
      const ids = store.decisions.map((d) => d.id).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
      return ids.forEach((id) => console.log(id));
    }
    return refuse("pakai: list decision | list task | list inbox <role>");
  },
  next(store, [prefix]) {
    if (!/^[A-Z]+$/.test(prefix || "")) refuse("pakai: next <awalan ID, mis. D|T|F>");
    // Semua berkas termasuk arsip, agar ID lama tidak dipakai ulang.
    const pattern = new RegExp(`^${prefix}-(\\d+)$`);
    const highest = allRecords(store).reduce((max, r) => Math.max(max, Number(pattern.exec(r.id)?.[1] || 0)), 0);
    console.log(`${prefix}-${String(highest + 1).padStart(3, "0")}`);
  },
  add: (store, [kind, file]) => add(store, kind, file),
  task: (store, [sub, id, status]) =>
    sub === "status" ? taskStatus(store, id, status) : refuse("pakai: task status <ID> <status>"),
  inbox(store, [sub, role, a, b]) {
    if (sub === "send") return inboxSend(store, role, a);
    if (sub === "status") return inboxStatus(store, role, a, b);
    if (sub === "close") return inboxClose(store, role, a, b);
    return refuse("pakai: inbox send|status|close ...");
  },
  step(store, [sub, role, id, a, b]) {
    if (sub === "add") return stepAdd(store, role, id, a);
    if (sub === "start") return stepStart(store, role, id, a);
    if (sub === "done") return stepDone(store, role, id, a, b);
    return refuse("pakai: step add|start|done ...");
  },
  criteria: (store, [sub, role, id, n]) =>
    sub === "done" ? criteriaDone(store, role, id, n) : refuse("pakai: criteria done <role> <ID> <n>"),
  resume: (store, [role]) => resume(store, role),
  check: (store) => check(store),
};

try {
  const [command, ...args] = process.argv.slice(2);
  if (!Object.hasOwn(COMMANDS, command || "")) refuse(`perintah: ${Object.keys(COMMANDS).join(", ")}`);
  COMMANDS[command](load(), args);
} catch (error) {
  console.error(`memory: ${String(error.message).replace(/\s*[\r\n]+\s*/g, " ")}`);
  process.exitCode = 1;
}
