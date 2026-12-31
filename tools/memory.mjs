#!/usr/bin/env node
// Satu-satunya pembaca dan penulis memory JSON (D-061).
// Spec: docs/superpowers/specs/2026-12-22-memory-hybrid-design.md
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(process.env.MEMORY_ROOT || join(dirname(fileURLToPath(import.meta.url)), ".."));
const ROLES = ["planner", "coder", "reviewer"];
const TASK_STATUS = ["todo", "in-progress", "blocked", "done"];
const INBOX_STATUS = ["todo", "in-progress", "blocked", "ditutup"];

// Satu berkas per data (D-064); aktif atau arsip ditentukan field status.
const FILES = {
  decisions: ".memory/decisions.json",
  tasks: ".memory/tasks.json",
};
for (const role of ROLES) FILES[role] = `.agents/inbox/${role}.json`;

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

// Tiap perintah hanya menulis satu berkas.
function save(store, key) {
  try {
    replaceFile(join(ROOT, FILES[key]), serialize(store[key]));
  } catch (error) {
    refuse(`gagal menulis ${FILES[key]}: ${error.code || error.message}`);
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

const activeTasks = (store) => store.tasks.filter((t) => t.status !== "done");
const activeInbox = (store, role) => store[checkRole(role)].filter((e) => e.status !== "ditutup");

// Tepat satu entri aktif; tidak pernah memilih di antara entri ber-ID sama.
function activeEntry(store, role, id) {
  const found = activeInbox(store, role).filter((e) => e.id === id);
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
    return save(store, "decisions");
  }
  if (kind === "task") {
    const input = readObject(file, ["id", "task", "owner", "status", "handoff"]);
    const { id, task, owner, status = "todo", handoff = "" } = input;
    need(task, "task");
    need(owner, "owner");
    checkStatus(status, TASK_STATUS);
    if (store.tasks.some((t) => t.id === id)) refuse(`ID sudah dipakai: ${id}`);
    store.tasks.push({ id, task, owner, status, handoff });
    return save(store, "tasks");
  }
  return refuse("pakai: add decision|task <berkas.json>");
}

function taskStatus(store, id, status) {
  checkStatus(status, TASK_STATUS);
  const found = store.tasks.filter((t) => t.id === id);
  if (found.length === 0) refuse(`task tidak ada: ${id}`);
  if (found.length > 1) refuse(`ada ${found.length} task ber-ID ${id}; tidak dipilih salah satu`);
  found[0].status = status;
  return save(store, "tasks");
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
  if (activeInbox(store, role).some((e) => e.id === input.id)) refuse(`ID ${input.id} masih aktif di inbox ${role}`);
  // Entri kerja pengirim harus tuntas sebelum menyerahkan ke role lain.
  if (dari !== role) {
    activeInbox(store, dari)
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
  return save(store, role);
}

function inboxStatus(store, role, id, status) {
  checkStatus(status, INBOX_STATUS);
  if (status === "ditutup") refuse("untuk menutup entri pakai: inbox close <role> <ID> <berkas-hasil>");
  activeEntry(store, role, id).status = status;
  return save(store, role);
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
  return save(store, role);
}

function stepStart(store, role, id, n) {
  const entry = activeEntry(store, role, id);
  const busy = activeInbox(store, role).find(runningStep);
  if (busy) refuse(`masih ada step sedang: ${busy.id} step ${runningStep(busy).n}`);
  const step = findStep(entry, n);
  if (step.status !== "todo") refuse(`step ${n} sudah ${step.status}`);
  if (entry.status === "blocked") refuse(`entri ${id} blocked; ubah dulu dengan inbox status`);
  entry.status = "in-progress";
  step.status = "sedang";
  step.awal = gitStatus();
  return save(store, role);
}

function findRunningStep(store, role, id, n) {
  const entry = activeEntry(store, role, id);
  const step = findStep(entry, n);
  if (step.status !== "sedang") refuse(`step ${n} belum sedang (status: ${step.status})`);
  return { entry, step };
}

// Bukti wajib tmp/<ID>/<role>/p<putaran>-step-<##>[-label].<ext> (D-101).
function checkEvidencePath(file, entry, role, n) {
  const prefix = `tmp/${entry.id}/${role}/p${entry.putaran ?? 0}-step-${String(n).padStart(2, "0")}`;
  const path = relative(ROOT, resolve(file)).replaceAll("\\", "/");
  if (!path.startsWith(prefix) || !/^(-[a-z0-9-]+)?\.[A-Za-z0-9]+$/.test(path.slice(prefix.length))) {
    refuse(`format bukti salah: ${file}; harus ${prefix}[-label].<ext>`);
  }
}

function stepNote(store, role, id, n, file) {
  const { step } = findRunningStep(store, role, id, n);
  const catatan = readText(file).trim();
  if (!catatan) refuse("catatan kosong");
  step.catatan = step.catatan ? `${step.catatan}\n${catatan}` : catatan;
  return save(store, role);
}

function completeStep(step, bukti) {
  step.status = "selesai";
  step.bukti = bukti;
  step.akhir = gitStatus();
}

function stepDone(store, role, id, n, file) {
  const { entry, step } = findRunningStep(store, role, id, n);
  const bukti = readText(file).trim();
  checkEvidencePath(file, entry, role, step.n);
  if (!bukti) refuse("bukti kosong");
  completeStep(step, bukti);
  return save(store, role);
}

function criteriaDone(store, role, id, n) {
  const item = (activeEntry(store, role, id).kriteria || []).find((k) => String(k.n) === n);
  if (!item) refuse(`tidak ada kriteria ${n} di entri ${id}`);
  item.selesai = true;
  return save(store, role);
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
  return save(store, role);
}

// Catatan dan berkas berubah untuk step yang terputus di sesi sebelumnya.
function printProgress(step) {
  if (step.catatan) console.log(`CATATAN:\n${step.catatan}`);
  const before = new Set((step.awal || "").split("\n"));
  const changed = gitStatus().split("\n").filter(Boolean);
  if (!changed.length) return;
  const marked = changed.map((line) => `${before.has(line) ? " " : "*"} ${line}`);
  console.log(`BERKAS BERUBAH (* = baru sejak awal step):\n${marked.join("\n")}`);
}

function resume(store, role) {
  const entries = activeInbox(store, role);
  const entry =
    entries.find(runningStep) ||
    entries.find((e) => e.status === "in-progress") ||
    entries.find((e) => e.status === "todo");
  const done = entry ? stepsOf(entry).filter((s) => s.status === "selesai") : [];
  if (!entry) {
    console.log(`TIDAK ADA entri in-progress atau todo di inbox ${role}`);
  } else {
    print([entry]);
    // Isi entri sudah ada di baris JSON; penanda cukup menyebut nomor step.
    const next = runningStep(entry) || stepsOf(entry).find((s) => s.status === "todo");
    if (next) console.log(`${next.status === "sedang" ? "SEDANG" : "BERIKUTNYA"} ${next.n}`);
    else if (stepsOf(entry).length) {
      console.log("SEMUA STEP SELESAI: kirim handoff (bila belum ada di inbox tujuan), lalu inbox close");
    } else console.log("BERIKUTNYA: belum ada langkah (tambahkan dengan step add)");
    if (next?.status === "sedang") printProgress(next);
  }
  if (entries.some(runningStep)) return;
  // Pembanding: keadaan saat step selesai terakhir.
  const known = new Set((done.at(-1)?.akhir || "").split("\n"));
  const changed = gitStatus()
    .split("\n")
    .filter((line) => line && !known.has(line));
  if (changed.length) console.log(`PERINGATAN: ada perubahan tanpa step sedang: ${changed.join("; ")}`);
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
  for (const t of store.tasks) {
    if (!TASK_STATUS.includes(t.status)) problems.push(`${FILES.tasks}: ${t.id} berstatus ${t.status}`);
  }
  for (const role of ROLES) {
    for (const e of store[role]) {
      if (!INBOX_STATUS.includes(e.status)) {
        problems.push(`${FILES[role]}: ${e.id} berstatus ${e.status}`);
      }
    }
    if (activeInbox(store, role).flatMap(stepsOf).filter((s) => s.status === "sedang").length > 1) {
      problems.push(`${FILES[role]}: lebih dari satu step sedang`);
    }
  }
  for (const { id } of store.tasks.filter((t) => t.status === "done")) {
    for (const role of ROLES) {
      // Entri aktif; bila tidak ada, hanya entri ditutup terbaru (teratas; yang lama sudah digantikan).
      const active = activeInbox(store, role).filter((e) => e.id === id);
      const latest = active.length ? active : store[role].filter((e) => e.id === id).slice(0, 1);
      if (latest.some((e) => stepsOf(e).some((s) => s.status !== "selesai"))) {
        problems.push(`task ${id} done tetapi step ${role} belum selesai`);
      }
    }
  }
  if (problems.length) refuse(`check gagal: ${problems.join("; ")}`);
  console.log("check: OK");
}

const COMMANDS = {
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
    // Task blocked diringkas agar hemat token; detailnya diambil dengan get.
    if (kind === "task") {
      return print(activeTasks(store).map((t) => (t.status === "blocked" ? { id: t.id, status: t.status } : t)));
    }
    if (kind === "inbox") return print(activeInbox(store, role));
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
    if (sub === "note") return stepNote(store, role, id, a, b);
    if (sub === "done") return stepDone(store, role, id, a, b);
    return refuse("pakai: step add|start|note|done ...");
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
