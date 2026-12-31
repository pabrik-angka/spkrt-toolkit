// src/features/lembar/domain/rules.ts — mesin aturan murni Blok IV.1 dokumen S (D-054, D-055). Tanpa DOM, tanpa penyimpanan.
// Aturan dibaca dari rules/blok-iv1.json. Logika tiga nilai: true, false, null (tak dapat ditentukan,
// misalnya karena sel "?"). Temuan hanya muncul bila `when` benar dan `expect` salah, jadi sel "?"
// tidak pernah memicu error palsu; sel "?" dilaporkan lewat warning bawaan TAK-TERBACA.

import { ART_COLUMNS, UNREADABLE, normalizeArtRow } from "./art-model.ts";
import type { ArtCell, ArtColumn, ArtRow, CompareOp, Cond, CountCond, Finding, Leaf, Level, RuleSet } from "./types.ts";

export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}

const COLUMN_SET = new Set<unknown>(ART_COLUMNS);
const LEVELS = new Set<unknown>(["error", "warning"]);
const SCOPES = new Set<unknown>(["art", "rt"]);
const COMPARE_OPS = new Set<unknown>(["eq", "ne", "gt", "gte", "lt", "lte"]);
const LIST_OPS = new Set<unknown>(["in", "notIn"]);
const PRESENCE_OPS = new Set<unknown>(["filled", "empty"]);
const RESERVED_ID = "TAK-TERBACA";
const DOMAIN_PREFIX = "DOM-";

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const fail = (label: string, message: string): never => {
  throw new RuleError(`${label}: ${message}`);
};

// ---------------------------------------------------------------- validasi

function validateLeaf(leaf: unknown, label: string): void {
  if (!isPlainObject(leaf) || !("k" in leaf)) fail(label, "daun harus berupa objek dengan kunci k");
  const record = leaf as Record<string, unknown>;
  if (!COLUMN_SET.has(record.k)) fail(label, `kolom tidak dikenal "${String(record.k)}"`);
  const { op, value, ref } = record;
  const hasValue = value !== undefined;
  const hasRef = ref !== undefined;
  if (PRESENCE_OPS.has(op)) {
    if (hasValue || hasRef) fail(label, `op ${op} tidak boleh memakai value atau ref`);
    return;
  }
  if (LIST_OPS.has(op)) {
    if (hasRef) fail(label, `op ${op} tidak boleh memakai ref`);
    if (!Array.isArray(value) || value.length === 0 || !value.every(Number.isFinite)) {
      fail(label, `op ${op} butuh value berupa larik bilangan tidak kosong`);
    }
    return;
  }
  if (COMPARE_OPS.has(op)) {
    if (hasValue === hasRef) fail(label, `op ${op} butuh tepat satu dari value atau ref`);
    if (hasValue && !Number.isFinite(value)) fail(label, `op ${op} butuh value berupa bilangan`);
    if (hasRef && !COLUMN_SET.has(ref)) fail(label, `ref tidak dikenal "${String(ref)}"`);
    return;
  }
  fail(label, `op tidak dikenal "${String(op)}"`);
}

/** scope "art": kondisi tingkat baris. scope "rt": daun hanya boleh di dalam first atau count. */
function validateCond(input: unknown, label: string, scope: unknown): void {
  if (!isPlainObject(input)) fail(label, "kondisi harus berupa objek");
  const cond = input as Record<string, unknown>;
  const kinds = ["all", "any", "not", "first", "count", "k"].filter((key) => key in cond);
  if (kinds.length !== 1) fail(label, "kondisi harus memuat tepat satu dari all, any, not, first, count, atau k");
  const [kind] = kinds;
  if (kind === "all" || kind === "any") {
    const children = cond[kind];
    if (!Array.isArray(children) || children.length === 0) fail(label, `${kind} harus berupa larik tidak kosong`);
    for (const child of children as unknown[]) validateCond(child, label, scope);
  } else if (kind === "not") {
    validateCond(cond.not, label, scope);
  } else if (kind === "first") {
    if (scope !== "rt") fail(label, "first hanya boleh pada aturan per rt");
    validateLeaf(cond.first, label);
  } else if (kind === "count") {
    if (scope !== "rt") fail(label, "count hanya boleh pada aturan per rt");
    validateLeaf(cond.count, label);
    if (!COMPARE_OPS.has(cond.op)) fail(label, `op count tidak dikenal "${String(cond.op)}"`);
    if (!Number.isInteger(cond.value) || (cond.value as number) < 0) fail(label, "value count harus bilangan bulat >= 0");
  } else {
    if (scope === "rt") fail(label, "aturan per rt hanya boleh memakai first atau count, daun harus di dalamnya");
    validateLeaf(cond, label);
  }
}

/** Mengembalikan masukan yang sama bila sah; melempar RuleError yang menyebut id aturan atau nama kolom. */
export function validateRuleSet(ruleSet: unknown): RuleSet {
  if (!isPlainObject(ruleSet)) throw new RuleError("aturan harus berupa objek");
  if (ruleSet.versi !== 1) throw new RuleError(`versi aturan tidak didukung: ${String(ruleSet.versi)}`);
  if (!isPlainObject(ruleSet.domain)) throw new RuleError("domain harus berupa objek");
  if (!Array.isArray(ruleSet.rules)) throw new RuleError("rules harus berupa larik");
  if (!Array.isArray(ruleSet.rekap)) throw new RuleError("rekap harus berupa larik");

  for (const [col, range] of Object.entries(ruleSet.domain)) {
    const label = `domain ${col}`;
    if (!COLUMN_SET.has(col)) fail(label, "kolom tidak dikenal");
    if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite)) fail(label, "harus [min, max] berupa bilangan");
    const [min, max] = range as number[];
    if (min > max) fail(label, "min tidak boleh lebih besar dari max");
  }

  const seen = new Set();
  for (const rule of ruleSet.rules) {
    const id = isPlainObject(rule) && isNonEmptyText(rule.id) ? rule.id : "";
    const label = `aturan ${id || "(tanpa id)"}`;
    if (!isPlainObject(rule)) fail(label, "aturan harus berupa objek");
    if (id === "") fail(label, "id wajib berupa teks tidak kosong");
    if (id === RESERVED_ID || id.startsWith(DOMAIN_PREFIX)) fail(label, "id dicadangkan untuk aturan bawaan mesin");
    if (seen.has(id)) fail(label, "id ganda");
    seen.add(id);
    if (!LEVELS.has(rule.level)) fail(label, "level harus error atau warning");
    if (!SCOPES.has(rule.per)) fail(label, "per harus art atau rt");
    if (!isNonEmptyText(rule.pesan)) fail(label, "pesan wajib berupa teks tidak kosong");
    if (rule.when !== undefined) validateCond(rule.when, label, rule.per);
    if (rule.expect === undefined) fail(label, "expect wajib ada");
    validateCond(rule.expect, label, rule.per);
  }

  const seenRekap = new Set();
  for (const item of ruleSet.rekap) {
    const id = isPlainObject(item) && isNonEmptyText(item.id) ? item.id : "";
    const label = `rekap ${id || "(tanpa id)"}`;
    if (!isPlainObject(item)) fail(label, "butir rekap harus berupa objek");
    if (id === "") fail(label, "id wajib berupa teks tidak kosong");
    if (seenRekap.has(id)) fail(label, "id ganda");
    seenRekap.add(id);
    if (!isNonEmptyText(item.label)) fail(label, "label wajib berupa teks tidak kosong");
    if (item.untuk !== undefined && typeof item.untuk !== "string") fail(label, "untuk harus berupa teks");
    if (item.where !== undefined) validateCond(item.where, label, "art");
  }
  return ruleSet as unknown as RuleSet;
}

// ---------------------------------------------------------------- logika tiga nilai

type Tri = boolean | null;

const and3 = (values: Tri[]): Tri => {
  let unknown = false;
  for (const v of values) {
    if (v === false) return false;
    if (v === null) unknown = true;
  }
  return unknown ? null : true;
};
const or3 = (values: Tri[]): Tri => {
  let unknown = false;
  for (const v of values) {
    if (v === true) return true;
    if (v === null) unknown = true;
  }
  return unknown ? null : false;
};
const not3 = (v: Tri): Tri => (v === null ? null : !v);

function compare(op: CompareOp, a: number, b: number): boolean {
  switch (op) {
    case "eq":
      return a === b;
    case "ne":
      return a !== b;
    case "gt":
      return a > b;
    case "gte":
      return a >= b;
    case "lt":
      return a < b;
    default:
      return a <= b;
  }
}

/** Daun pada satu baris. Sel null membuat perbandingan salah; sel "?" membuat hasil tak dapat ditentukan. */
function evalLeaf(row: ArtRow, leaf: Leaf): Tri {
  const cell = row[leaf.k];
  if (leaf.op === "filled") return cell === UNREADABLE ? null : cell !== null;
  if (leaf.op === "empty") return cell === UNREADABLE ? null : cell === null;
  if (cell === null) return false;
  let operand: ArtCell | undefined;
  if (leaf.ref !== undefined) {
    operand = row[leaf.ref];
    if (operand === null) return false;
  }
  if (cell === UNREADABLE || operand === UNREADABLE) return null;
  if (leaf.op === "in") return (leaf.value as number[]).includes(cell);
  if (leaf.op === "notIn") return !(leaf.value as number[]).includes(cell);
  return compare(leaf.op as CompareOp, cell, (leaf.ref !== undefined ? operand : leaf.value) as number);
}

function evalRowCond(row: ArtRow, cond: Cond): Tri {
  if ("all" in cond) return and3(cond.all.map((c) => evalRowCond(row, c)));
  if ("any" in cond) return or3(cond.any.map((c) => evalRowCond(row, c)));
  if ("not" in cond) return not3(evalRowCond(row, cond.not));
  return evalLeaf(row, cond as Leaf);
}

function evalRtCond(rows: ArtRow[], cond: Cond): Tri {
  if ("all" in cond) return and3(cond.all.map((c) => evalRtCond(rows, c)));
  if ("any" in cond) return or3(cond.any.map((c) => evalRtCond(rows, c)));
  if ("not" in cond) return not3(evalRtCond(rows, cond.not));
  if ("first" in cond) return rows.length === 0 ? null : evalLeaf(rows[0], cond.first);
  // count: jumlah baris pasti cocok (sure) sampai sure + baris tak-tentu (maybe); benar bila perbandingan
  // berlaku untuk seluruh kemungkinan jumlah, salah bila tak satu pun berlaku, selain itu tak dapat ditentukan.
  const counting = cond as CountCond;
  let sure = 0;
  let maybe = 0;
  for (const row of rows) {
    const r = evalLeaf(row, counting.count);
    if (r === true) sure += 1;
    else if (r === null) maybe += 1;
  }
  let holds = 0;
  for (let n = sure; n <= sure + maybe; n += 1) if (compare(counting.op, n, counting.value)) holds += 1;
  if (holds === maybe + 1) return true;
  return holds === 0 ? false : null;
}

// ---------------------------------------------------------------- evaluasi

type RtLike = { art?: unknown } | null | undefined;

const artRowsOf = (rt: RtLike): ArtRow[] => (Array.isArray(rt?.art) ? (rt.art as unknown[]) : []).map(normalizeArtRow);

/** Kolom pertama yang disebut pesan sebagai "kolom (n)"; null bila tidak ada atau bukan kolom ART. */
function targetColumn(message: string): ArtColumn | null {
  const col = `k${/kolom \((\d+)\)/.exec(message)?.[1]}`;
  return COLUMN_SET.has(col) ? (col as ArtColumn) : null;
}

/**
 * Memeriksa satu RT. Urutan: tingkat RT (row null) dahulu, lalu baris naik; di dalam satu baris:
 * domain, aturan JSON sesuai urutan file, lalu TAK-TERBACA.
 */
export function evaluate(ruleSet: RuleSet, rt: RtLike): Finding[] {
  const rows = artRowsOf(rt);
  const findings: Finding[] = [];

  for (const rule of ruleSet.rules) {
    if (rule.per !== "rt") continue;
    const when = rule.when === undefined ? true : evalRtCond(rows, rule.when);
    if (when === true && evalRtCond(rows, rule.expect) === false) {
      findings.push({ key: `${rule.id}#-`, ruleId: rule.id, level: rule.level, row: null, col: targetColumn(rule.pesan), message: rule.pesan });
    }
  }

  rows.forEach((row, index) => {
    const no = index + 1;
    for (const [col, [min, max]] of Object.entries(ruleSet.domain)) {
      const cell = row[col as ArtColumn];
      if (typeof cell === "number" && (cell < min || cell > max)) {
        findings.push({
          key: `${DOMAIN_PREFIX}${col}#${index}`,
          ruleId: `${DOMAIN_PREFIX}${col}`,
          level: "error",
          row: index,
          col: col as ArtColumn,
          message: `Baris ${no}: kolom (${col.slice(1)}) bernilai ${cell}, di luar batas ${min}-${max}.`,
        });
      }
    }
    for (const rule of ruleSet.rules) {
      if (rule.per !== "art") continue;
      const when = rule.when === undefined ? true : evalRowCond(row, rule.when);
      if (when === true && evalRowCond(row, rule.expect) === false) {
        findings.push({
          key: `${rule.id}#${index}`,
          ruleId: rule.id,
          level: rule.level,
          row: index,
          col: targetColumn(rule.pesan),
          message: rule.pesan.replaceAll("{no}", String(no)),
        });
      }
    }
    for (const col of ART_COLUMNS) {
      if (row[col] === UNREADABLE) {
        findings.push({
          key: `${RESERVED_ID}:${col}#${index}`,
          ruleId: RESERVED_ID,
          level: "warning",
          row: index,
          col,
          message: `Baris ${no}: kolom (${col.slice(1)}) belum terbaca atau tidak sah, isi manual.`,
        });
      }
    }
  });
  return findings;
}

/** Menandai temuan yang sudah dicek. Hanya warning yang bisa; error tidak pernah. Masukan tidak diubah. */
export function applyDismissed(findings: Finding[], dicek: unknown): Finding[] {
  const dismissed = new Set(Array.isArray(dicek) ? dicek : []);
  return findings.map((f) => ({ ...f, dicek: f.level === "warning" && dismissed.has(f.key) }));
}

/** Menghitung temuan yang belum dicek. */
export function summarize(findings: ReadonlyArray<Pick<Finding, "level" | "dicek">>) {
  const total = { error: 0, warning: 0 };
  for (const f of findings) {
    if (f.dicek !== true && f.level in total) total[f.level] += 1;
  }
  return total;
}

/**
 * Rekap keterangan RT dari butir `rekap` di JSON. Baris yang hasilnya tak dapat ditentukan karena sel "?"
 * tidak masuk `jumlah`, melainkan `tidakPasti`.
 */
export function computeRekap(ruleSet: RuleSet, rt: RtLike) {
  const rows = artRowsOf(rt);
  return ruleSet.rekap.map((item) => {
    let jumlah = 0;
    let tidakPasti = 0;
    for (const row of rows) {
      const hit = item.where === undefined ? true : evalRowCond(row, item.where);
      if (hit === true) jumlah += 1;
      else if (hit === null) tidakPasti += 1;
    }
    return { id: item.id, label: item.label, untuk: item.untuk ?? null, jumlah, tidakPasti };
  });
}

/** Memuat dan memvalidasi aturan. Semua kegagalan (jaringan, status, JSON, isi) menjadi RuleError. */
interface RuleResponse {
  ok: boolean;
  status?: number;
  json(): Promise<unknown>;
}

export async function loadRuleSet({
  fetchImpl = globalThis.fetch,
  url = "./rules/blok-iv1.json",
}: { fetchImpl?: (url: string) => Promise<RuleResponse>; url?: string } = {}) {
  let response: RuleResponse | undefined;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    throw new RuleError(`aturan tidak dapat dimuat: ${(error as Error | undefined)?.message ?? error}`);
  }
  if (!response?.ok) throw new RuleError(`aturan tidak dapat dimuat (status ${response?.status ?? "?"})`);
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    throw new RuleError(`berkas aturan bukan JSON yang sah: ${(error as Error | undefined)?.message ?? error}`);
  }
  return validateRuleSet(data);
}
