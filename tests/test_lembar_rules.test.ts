import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createArtRow } from "../src/features/lembar/domain/art-model.ts";
import { RuleError, applyDismissed, computeRekap, evaluate, loadRuleSet, summarize, validateRuleSet } from "../src/features/lembar/domain/rules.ts";
import type { Finding, RuleSet } from "../src/features/lembar/domain/types.ts";

const RULES_URL = new URL("../public/rules/blok-iv1.json", import.meta.url);
const readRulesFile = (): RuleSet => JSON.parse(readFileSync(RULES_URL, "utf8"));
const real = () => validateRuleSet(readRulesFile());

// --- bantuan ---
const BASE = { k3: 1, k4: 1, k5: 40, k6: 2, k7: 3, k8: 4, k9: 4, k12: 1, k13: 1, k14: 1, k15: 1 };
const R = (over = {}) => ({ ...createArtRow(), ...BASE, ...over });
const CHILD = { ...createArtRow(), k3: 3, k4: 1, k5: 2, k6: 1 };
const SPOUSE = R({ k3: 2, k4: 2 });
const rt = (...art: unknown[]) => ({ art });
const ids = (findings: ReadonlyArray<{ ruleId: string }>) => findings.map((f) => f.ruleId);

const mk = (over = {}) => ({ versi: 1, domain: {}, rules: [], rekap: [], ...over });
const rule = (over = {}) => ({ id: "X1", per: "art", level: "error", expect: { k: "k3", op: "filled" }, pesan: "p {no}", ...over });
const rejects = (ruleSet: unknown, needle: string) =>
  assert.throws(
    () => validateRuleSet(ruleSet),
    (e) => e instanceof RuleError && e.message.includes(needle),
    `harus ditolak dengan pesan memuat "${needle}"`,
  );

// --- validateRuleSet ---
test("validateRuleSet menolak: op tak dikenal, kolom tak dikenal, ref tak dikenal", () => {
  rejects(mk({ rules: [rule({ id: "OP1", expect: { k: "k3", op: "xx", value: 1 } })] }), "OP1");
  rejects(mk({ rules: [rule({ id: "COL1", expect: { k: "k99", op: "filled" } })] }), "COL1");
  rejects(mk({ rules: [rule({ id: "REF1", expect: { k: "k3", op: "eq", ref: "zz" } })] }), "REF1");
});

test("validateRuleSet menolak: id ganda, id cadangan, level, per, pesan, expect", () => {
  rejects(mk({ rules: [rule({ id: "DUP" }), rule({ id: "DUP" })] }), "DUP");
  rejects(mk({ rules: [rule({ id: "TAK-TERBACA" })] }), "TAK-TERBACA");
  rejects(mk({ rules: [rule({ id: "DOM-k3" })] }), "DOM-k3");
  rejects(mk({ rules: [rule({ id: "LV1", level: "info" })] }), "LV1");
  rejects(mk({ rules: [rule({ id: "PER1", per: "x" })] }), "PER1");
  rejects(mk({ rules: [rule({ id: "MSG1", pesan: "" })] }), "MSG1");
  rejects(mk({ rules: [rule({ id: "EXP1", expect: undefined })] }), "EXP1");
  rejects(mk({ rules: [rule({ id: "WHEN1", when: "x" })] }), "WHEN1");
  rejects(mk({ rules: [rule({ id: "ALL1", expect: { all: [] } })] }), "ALL1");
});

test("validateRuleSet menolak: first dan count pada per art, daun telanjang pada per rt", () => {
  rejects(mk({ rules: [rule({ id: "FA1", expect: { first: { k: "k3", op: "eq", value: 1 } } })] }), "FA1");
  rejects(mk({ rules: [rule({ id: "CA1", expect: { count: { k: "k3", op: "eq", value: 1 }, op: "eq", value: 1 } })] }), "CA1");
  rejects(mk({ rules: [rule({ id: "RL1", per: "rt", expect: { k: "k3", op: "filled" } })] }), "RL1");
  rejects(
    mk({ rules: [rule({ id: "CT1", per: "rt", expect: { count: { k: "k3", op: "eq", value: 1 }, op: "between", value: 1 } })] }),
    "CT1",
  );
  rejects(
    mk({ rules: [rule({ id: "CT2", per: "rt", expect: { count: { k: "k3", op: "eq", value: 1 }, op: "eq", value: -1 } })] }),
    "CT2",
  );
});

test("validateRuleSet menolak: value bukan bilangan, larik tak sah, kombinasi value dan ref", () => {
  rejects(mk({ rules: [rule({ id: "VAL1", expect: { k: "k3", op: "eq", value: "1" } })] }), "VAL1");
  rejects(mk({ rules: [rule({ id: "VAL2", expect: { k: "k3", op: "in", value: 1 } })] }), "VAL2");
  rejects(mk({ rules: [rule({ id: "VAL3", expect: { k: "k3", op: "in", value: [1, "2"] } })] }), "VAL3");
  rejects(mk({ rules: [rule({ id: "VAL4", expect: { k: "k3", op: "notIn", value: [] } })] }), "VAL4");
  rejects(mk({ rules: [rule({ id: "VAL5", expect: { k: "k3", op: "eq" } })] }), "VAL5");
  rejects(mk({ rules: [rule({ id: "VAL6", expect: { k: "k3", op: "filled", value: 1 } })] }), "VAL6");
  rejects(mk({ rules: [rule({ id: "VAL7", expect: { k: "k3", op: "eq", value: 1, ref: "k4" } })] }), "VAL7");
});

test("validateRuleSet menolak: domain tak sah memuat nama kolom", () => {
  rejects(mk({ domain: { k5: [9, 1] } }), "k5");
  rejects(mk({ domain: { k99: [1, 2] } }), "k99");
  rejects(mk({ domain: { k4: [1] } }), "k4");
  rejects(mk({ domain: { k6: ["a", "b"] } }), "k6");
});

test("validateRuleSet menolak: versi asing dan masukan bukan objek", () => {
  rejects(mk({ versi: 2 }), "versi");
  assert.throws(() => validateRuleSet(null), RuleError);
  assert.throws(() => validateRuleSet("x"), RuleError);
  assert.throws(() => validateRuleSet({ versi: 1 }), RuleError);
});

test("validateRuleSet menolak: rekap id ganda, first atau count di where, label kosong", () => {
  rejects(mk({ rekap: [{ id: "RK", label: "a" }, { id: "RK", label: "b" }] }), "RK");
  rejects(mk({ rekap: [{ id: "RKF", label: "x", where: { first: { k: "k3", op: "eq", value: 1 } } }] }), "RKF");
  rejects(
    mk({ rekap: [{ id: "RKC", label: "x", where: { count: { k: "k3", op: "eq", value: 1 }, op: "eq", value: 1 } }] }),
    "RKC",
  );
  rejects(mk({ rekap: [{ id: "RKL", label: "" }] }), "RKL");
});

test("validateRuleSet menerima aturan sah dan mengembalikan masukan yang sama", () => {
  const ruleSet = mk({
    domain: { k5: [0, 110] },
    rules: [
      rule({ id: "OK1", when: { k: "k5", op: "gte", value: 3 }, expect: { all: [{ k: "k7", op: "filled" }, { k: "k9", op: "lte", ref: "k8" }] } }),
      rule({ id: "OK2", per: "rt", level: "warning", expect: { first: { k: "k3", op: "eq", value: 1 } } }),
      rule({ id: "OK3", per: "rt", expect: { count: { k: "k3", op: "eq", value: 1 }, op: "eq", value: 1 } }),
    ],
    rekap: [{ id: "RK1", label: "satu", untuk: "x", where: { k: "k4", op: "in", value: [1, 2] } }],
  });
  assert.equal(validateRuleSet(ruleSet), ruleSet);
});

// --- berkas aturan nyata ---
const EXPECTED_IDS = [
  "S4-KRT-BARIS-1",
  "S4-KRT-TEPAT-1",
  "S4-WAJIB-3-6",
  "S4-SEKOLAH-ISI",
  "S4-SEKOLAH-BALITA",
  "S4-JENJANG-IJAZAH-ISI",
  "S4-SEKOLAH-SARANA",
  "S4-SEKOLAH-SARANA-KOSONG",
  "S4-IJAZAH-JENJANG",
  "S4-KERJA-ISI",
  "S4-KERJA-ANAK",
  "S4-KERJA-2",
  "S4-KERJA-1",
  "S4-JENJANG-UMUR",
  "S4-KAWIN-UMUR",
];

test("rules/blok-iv1.json lolos validateRuleSet dan sesuai tabel spec (15 aturan, 13 domain, 8 rekap)", () => {
  const file = readRulesFile();
  assert.doesNotThrow(() => validateRuleSet(file));
  assert.equal(file.versi, 1);
  assert.deepEqual(file.rules.map((r) => r.id), EXPECTED_IDS);
  assert.deepEqual(file.domain, {
    k3: [1, 7],
    k4: [1, 2],
    k5: [0, 110],
    k6: [1, 4],
    k7: [1, 3],
    k8: [1, 7],
    k9: [1, 8],
    k10: [1, 7],
    k11: [1, 3],
    k12: [1, 2],
    k13: [1, 2],
    k14: [1, 7],
    k15: [1, 3],
  });
  assert.deepEqual(file.rekap.map((r) => r.id), ["ART-TOTAL", "ART-LAKI", "ART-PEREMPUAN", "ART-SEKOLAH", "ART-WANITA-DEWASA", "ART-BALITA", "ART-BEKERJA", "ART-PENGUSAHA"]);
  const level = Object.fromEntries(file.rules.map((r) => [r.id, r.level]));
  const per = Object.fromEntries(file.rules.map((r) => [r.id, r.per]));
  assert.deepEqual(
    EXPECTED_IDS.filter((id) => level[id] === "warning"),
    ["S4-JENJANG-UMUR", "S4-KAWIN-UMUR"],
  );
  assert.deepEqual(
    EXPECTED_IDS.filter((id) => per[id] === "rt"),
    ["S4-KRT-BARIS-1", "S4-KRT-TEPAT-1"],
  );
  for (const r of file.rules) {
    assert.equal(typeof r.pesan, "string");
    assert.ok(r.pesan.length > 0, r.id);
    if (r.per === "art") assert.ok(r.pesan.includes("{no}"), `${r.id} harus memuat {no}`);
  }
});

// --- tabel FIXTURES: tiap aturan punya kasus salah dan benar ---
const FIXTURES = {
  "S4-KRT-BARIS-1": { bad: rt(SPOUSE, R()), good: rt(R(), SPOUSE) },
  "S4-KRT-TEPAT-1": { bad: rt(R(), R()), good: rt(R(), SPOUSE) },
  "S4-WAJIB-3-6": { bad: rt(R({ k6: null })), good: rt(R()) },
  "S4-SEKOLAH-ISI": { bad: rt(R({ k7: null })), good: rt(R()) },
  "S4-SEKOLAH-BALITA": { bad: rt(R(), { ...CHILD, k7: 1 }), good: rt(R(), CHILD) },
  "S4-JENJANG-IJAZAH-ISI": { bad: rt(R({ k9: null })), good: rt(R()) },
  "S4-SEKOLAH-SARANA": { bad: rt(R({ k7: 2 })), good: rt(R({ k7: 2, k10: 1, k11: 1 })) },
  "S4-SEKOLAH-SARANA-KOSONG": { bad: rt(R({ k10: 1 })), good: rt(R()) },
  "S4-IJAZAH-JENJANG": { bad: rt(R({ k8: 3, k9: 5 })), good: rt(R({ k8: 5, k9: 4 })) },
  "S4-KERJA-ISI": { bad: rt(R({ k12: null, k13: null, k14: null, k15: null })), good: rt(R()) },
  "S4-KERJA-ANAK": { bad: rt(R(), { ...CHILD, k12: 1 }), good: rt(R(), CHILD) },
  "S4-KERJA-2": { bad: rt(R({ k12: 2 })), good: rt(R({ k12: 2, k13: null, k14: null, k15: null })) },
  "S4-KERJA-1": { bad: rt(R({ k13: null })), good: rt(R()) },
  "S4-JENJANG-UMUR": { bad: rt(R({ k5: 12 })), good: rt(R({ k5: 14 })) },
  "S4-KAWIN-UMUR": { bad: rt(R(), { ...CHILD, k6: 2 }), good: rt(R(), CHILD) },
  "DOM-k3": { bad: rt(R({ k3: 9 })), good: rt(R()) },
};

test("meta: kumpulan id di JSON sama dengan kunci FIXTURES (tanpa DOM- dan TAK-TERBACA)", () => {
  const fromFile = readRulesFile().rules.map((r) => r.id).sort();
  const fromTable = Object.keys(FIXTURES).filter((id) => !id.startsWith("DOM-") && id !== "TAK-TERBACA").sort();
  assert.deepEqual(fromFile, fromTable);
});

test("baris dasar, pasangan, dan anak yang lengkap tidak menghasilkan temuan apa pun", () => {
  const rules = real();
  assert.deepEqual(evaluate(rules, rt(R())), []);
  assert.deepEqual(evaluate(rules, rt(R(), SPOUSE)), []);
  assert.deepEqual(evaluate(rules, rt(R(), CHILD)), []);
});

for (const [id, { bad, good }] of Object.entries(FIXTURES)) {
  test(`FIXTURES ${id}: kasus salah memicu, kasus benar bersih`, () => {
    const rules = real();
    assert.ok(ids(evaluate(rules, bad)).includes(id), `kasus salah harus memuat ${id}`);
    assert.deepEqual(evaluate(rules, good), [], `kasus benar harus bersih untuk ${id}`);
  });
}

// Kolom tujuan saat temuan diketuk (T-094): "kolom (n)" pertama yang disebut pesan.
const KOLOM_TUJUAN: Record<string, string> = {
  "S4-KRT-BARIS-1": "k3",
  "S4-KRT-TEPAT-1": "k3",
  "S4-WAJIB-3-6": "k3",
  "S4-SEKOLAH-ISI": "k7",
  "S4-SEKOLAH-BALITA": "k7",
  "S4-JENJANG-IJAZAH-ISI": "k7",
  "S4-SEKOLAH-SARANA": "k7",
  "S4-SEKOLAH-SARANA-KOSONG": "k7",
  "S4-IJAZAH-JENJANG": "k9",
  "S4-KERJA-ISI": "k12",
  "S4-KERJA-ANAK": "k12",
  "S4-KERJA-2": "k12",
  "S4-KERJA-1": "k12",
  "S4-JENJANG-UMUR": "k8",
  "S4-KAWIN-UMUR": "k6",
  "DOM-k3": "k3",
};

test("temuan memuat kolom tujuan untuk semua aturan, domain, dan TAK-TERBACA", () => {
  const rules = real();
  assert.deepEqual(Object.keys(KOLOM_TUJUAN).sort(), Object.keys(FIXTURES).sort());
  for (const [id, { bad }] of Object.entries(FIXTURES)) {
    assert.equal(evaluate(rules, bad).find((f) => f.ruleId === id)!.col, KOLOM_TUJUAN[id], id);
  }
  assert.equal(evaluate(rules, rt(R({ k8: "?" }))).find((f) => f.ruleId === "TAK-TERBACA")!.col, "k8");
});

test("tingkat temuan sesuai tabel: error kecuali dua warning", () => {
  const rules = real();
  const level = (id: string, rtData: Parameters<typeof evaluate>[1]) => evaluate(rules, rtData).find((f) => f.ruleId === id)!.level;
  assert.equal(level("S4-JENJANG-UMUR", FIXTURES["S4-JENJANG-UMUR"].bad), "warning");
  assert.equal(level("S4-KAWIN-UMUR", FIXTURES["S4-KAWIN-UMUR"].bad), "warning");
  assert.equal(level("S4-WAJIB-3-6", FIXTURES["S4-WAJIB-3-6"].bad), "error");
  assert.equal(level("S4-KRT-TEPAT-1", FIXTURES["S4-KRT-TEPAT-1"].bad), "error");
});

test("domain: batas atas lolos, di atas batas memicu DOM-kN, nilai kosong dan '?' tidak", () => {
  const rules = real();
  for (const [col, [min, max]] of Object.entries(readRulesFile().domain)) {
    const code = `DOM-${col}`;
    assert.equal(ids(evaluate(rules, rt(R({ [col]: max })))).includes(code), false, `${col} = ${max}`);
    assert.equal(ids(evaluate(rules, rt(R({ [col]: min })))).includes(code), false, `${col} = ${min}`);
    const over = evaluate(rules, rt(R({ [col]: max + 1 }))).filter((f) => f.ruleId === code);
    assert.equal(over.length, 1, `${col} = ${max + 1}`);
    assert.equal(over[0].level, "error");
    assert.equal(over[0].row, 0);
    assert.equal(over[0].key, `${code}#0`);
    assert.ok(over[0].message.includes(`(${col.slice(1)})`), over[0].message);
    assert.equal(ids(evaluate(rules, rt(R({ [col]: null })))).includes(code), false);
    assert.equal(ids(evaluate(rules, rt(R({ [col]: "?" })))).includes(code), false);
  }
});

test("sel '?' tidak memicu error: hanya TAK-TERBACA", () => {
  const rules = real();
  const row = { ...createArtRow(), k3: 1, k4: 1, k5: "?", k6: 1 };
  const found = evaluate(rules, rt(row));
  assert.deepEqual(ids(found), ["TAK-TERBACA"]);
  assert.equal(found[0].row, 0);
  assert.equal(found[0].level, "warning");
  assert.ok(found[0].message.includes("(5)"), found[0].message);
});

test("sel '?' pada beberapa kolom: satu TAK-TERBACA per sel dengan kunci berbeda", () => {
  const rules = real();
  const found = evaluate(rules, rt(R({ k8: "?", k9: "?" }))).filter((f) => f.ruleId === "TAK-TERBACA");
  assert.equal(found.length, 2);
  assert.equal(new Set(found.map((f) => f.key)).size, 2);
  assert.ok(found.every((f) => /#0$/.test(f.key)));
  assert.ok(found[0].message.includes("(8)"));
  assert.ok(found[1].message.includes("(9)"));
});

test("RT tanpa ART tidak melempar: hanya S4-KRT-TEPAT-1", () => {
  const rules = real();
  assert.deepEqual(ids(evaluate(rules, { art: [] })), ["S4-KRT-TEPAT-1"]);
  assert.deepEqual(ids(evaluate(rules, {})), ["S4-KRT-TEPAT-1"]);
});

test("kunci dan pesan: baris 0-based pada kunci, {no} menjadi nomor 1-based", () => {
  const rules = real();
  const found = evaluate(rules, rt(R(), SPOUSE, R({ k3: 3, k4: 2, k6: null })));
  const wajib = found.find((f) => f.ruleId === "S4-WAJIB-3-6")!;
  assert.equal(wajib.key, "S4-WAJIB-3-6#2");
  assert.equal(wajib.row, 2);
  assert.ok(wajib.message.includes("3"));
  assert.equal(wajib.message.includes("{no}"), false);
  assert.match(wajib.message, /Baris 3\b/);
  const tepat = evaluate(rules, { art: [] }).find((f) => f.ruleId === "S4-KRT-TEPAT-1")!;
  assert.equal(tepat.key, "S4-KRT-TEPAT-1#-");
  assert.equal(tepat.row, null);
});

test("urutan temuan: tingkat RT dahulu, lalu baris naik; per baris domain, aturan JSON, TAK-TERBACA", () => {
  const rules = real();
  // Baris kedua ber-k3 = 1 agar jumlah kepala rumah tangga tepat satu (tanpa itu S4-KRT-TEPAT-1 ikut menyala).
  const found = evaluate(rules, rt(R({ k3: 9, k6: null, k8: "?" }), R({ k3: 1, k4: 2, k6: null })));
  assert.deepEqual(ids(found), [
    "S4-KRT-BARIS-1",
    "DOM-k3",
    "S4-WAJIB-3-6",
    "TAK-TERBACA",
    "S4-WAJIB-3-6",
  ]);
  assert.deepEqual(found.map((f) => f.row), [null, 0, 0, 0, 1]);
});

test("evaluate menormalkan baris: nilai asing dianggap kosong, kunci asing diabaikan", () => {
  const rules = real();
  const dirty = { ...R(), nama: "BUDI", k5: "40" };
  assert.ok(ids(evaluate(rules, rt(dirty))).includes("S4-WAJIB-3-6"));
});

// --- batas ambang umur dan daftar jenjang (T-048, D-057 butir 1) ---
// Angka batas ditulis apa adanya dari rules/blok-iv1.json dan tabel spec dan SENGAJA tidak dibaca dari JSON:
// bila angka di JSON bergeser, tes ini harus merah. Tiap asersi memeriksa kehadiran atau ketiadaan ruleId
// TERTENTU pada baris TERTENTU lewat kunci `<ruleId>#<baris>`, bukan "RT bersih", agar aturan lain tidak
// menutupi mutan yang menggeser ambang.
const BARIS_UJI = 1; // baris 0 = kepala rumah tangga lengkap R(); baris 1 = ART yang diuji
const ORANG = (over = {}) => ({ ...createArtRow(), k3: 3, k4: 1, k6: 1, ...over });
const memicu = (ruleId: string, art: unknown) => evaluate(real(), rt(R(), art)).some((f) => f.key === `${ruleId}#${BARIS_UJI}`);

// memicuPadaBatas: true bila `when` berbentuk `k5 >= batas` (memicu pada umur = batas, tidak di bawahnya);
// false bila `when` berbentuk `k5 < batas` atau `expect` berbentuk `k5 >= batas` (memicu di bawah batas, tidak pada batas).
const AMBANG_UMUR = [
  { id: "S4-SEKOLAH-ISI", batas: 3, memicuPadaBatas: true, art: (umur: number) => ORANG({ k5: umur }) },
  { id: "S4-SEKOLAH-BALITA", batas: 3, memicuPadaBatas: false, art: (umur: number) => ORANG({ k5: umur, k7: 1 }) },
  { id: "S4-KERJA-ISI", batas: 10, memicuPadaBatas: true, art: (umur: number) => ORANG({ k5: umur }) },
  { id: "S4-KERJA-ANAK", batas: 10, memicuPadaBatas: false, art: (umur: number) => ORANG({ k5: umur, k12: 1 }) },
  { id: "S4-KAWIN-UMUR", batas: 10, memicuPadaBatas: false, art: (umur: number) => ORANG({ k5: umur, k6: 2 }) },
  { id: "S4-JENJANG-UMUR", batas: 14, memicuPadaBatas: false, art: (umur: number) => ORANG({ k5: umur, k7: 3, k8: 4, k9: 4 }) },
];

test("ambang umur: tabel mencakup tepat enam ambang (3 pada dua aturan, 10 pada tiga aturan, 14 pada satu aturan)", () => {
  assert.deepEqual(
    AMBANG_UMUR.map((c) => `${c.id}@${c.batas}`),
    ["S4-SEKOLAH-ISI@3", "S4-SEKOLAH-BALITA@3", "S4-KERJA-ISI@10", "S4-KERJA-ANAK@10", "S4-KAWIN-UMUR@10", "S4-JENJANG-UMUR@14"],
  );
});

for (const { id, batas, memicuPadaBatas, art } of AMBANG_UMUR) {
  test(`ambang umur ${id}: umur ${batas - 1} dan ${batas} memicu sesuai operator di JSON`, () => {
    assert.equal(memicu(id, art(batas - 1)), !memicuPadaBatas, `${id} pada umur ${batas - 1}`);
    assert.equal(memicu(id, art(batas)), memicuPadaBatas, `${id} pada umur ${batas}`);
  });
}

test("S4-JENJANG-UMUR: hanya k8 = 4 sampai 7 memicu (umur 10); k8 = 1 sampai 3 dan 8 tidak", () => {
  const dengan = (k8: number | string) => memicu("S4-JENJANG-UMUR", ORANG({ k5: 10, k7: 3, k8, k9: 1 }));
  for (const k8 of [3, 2, 1, 8]) assert.equal(dengan(k8), false, `k8 = ${k8} tidak boleh memicu`);
  for (const k8 of [4, 5, 6, 7]) assert.equal(dengan(k8), true, `k8 = ${k8} harus memicu`);
});

// --- logika tiga nilai ---
const ROW_TFU = { ...createArtRow(), k3: 1, k4: 1, k5: "?" };
const T = { k: "k3", op: "eq", value: 1 };
const F = { k: "k4", op: "eq", value: 9 };
const U = { k: "k5", op: "eq", value: 1 };
const valueOf = (cond: unknown) => {
  const set = validateRuleSet(mk({ rules: [rule({ id: "EXP", expect: cond }), rule({ id: "NEG", expect: { not: cond } })] }));
  const found = ids(evaluate(set, rt(ROW_TFU)));
  if (found.includes("EXP")) return false;
  if (found.includes("NEG")) return true;
  return null;
};

test("logika tiga nilai: daun, any, all, not (Kleene)", () => {
  assert.equal(valueOf(T), true);
  assert.equal(valueOf(F), false);
  assert.equal(valueOf(U), null);
  assert.equal(valueOf({ any: [F, U] }), null);
  assert.equal(valueOf({ any: [T, U] }), true);
  assert.equal(valueOf({ any: [F, F] }), false);
  assert.equal(valueOf({ all: [T, U] }), null);
  assert.equal(valueOf({ all: [F, U] }), false);
  assert.equal(valueOf({ all: [T, T] }), true);
  assert.equal(valueOf({ not: U }), null);
  assert.equal(valueOf({ not: T }), false);
  assert.equal(valueOf({ not: F }), true);
});

test("logika tiga nilai: filled dan empty pada sel '?' tak-tentu; sel kosong membuat perbandingan salah", () => {
  assert.equal(valueOf({ k: "k5", op: "filled" }), null);
  assert.equal(valueOf({ k: "k5", op: "empty" }), null);
  assert.equal(valueOf({ k: "k3", op: "filled" }), true);
  assert.equal(valueOf({ k: "k6", op: "empty" }), true);
  assert.equal(valueOf({ k: "k6", op: "filled" }), false);
  assert.equal(valueOf({ k: "k6", op: "eq", value: 1 }), false);
  assert.equal(valueOf({ k: "k6", op: "ne", value: 1 }), false);
  assert.equal(valueOf({ k: "k6", op: "notIn", value: [1] }), false);
});

test("when tak-tentu atau salah tidak memicu temuan; when benar dan expect salah memicu", () => {
  // ROW_TFU memuat sel "?" sehingga TAK-TERBACA bawaan selalu ada; yang diuji hanya aturan W.
  const withWhen = (when: unknown) =>
    ids(evaluate(validateRuleSet(mk({ rules: [rule({ id: "W", when, expect: F })] })), rt(ROW_TFU))).filter((id) => id === "W");
  assert.deepEqual(withWhen(U), []);
  assert.deepEqual(withWhen(F), []);
  assert.deepEqual(withWhen(T), ["W"]);
});

test("tingkat RT: first pada daftar kosong tak-tentu; count membandingkan rentang bila ada sel tak-tentu", () => {
  const first = validateRuleSet(mk({ rules: [rule({ id: "FST", per: "rt", expect: { first: T } })] }));
  assert.deepEqual(ids(evaluate(first, { art: [] })), []);
  assert.deepEqual(ids(evaluate(first, rt({ ...createArtRow(), k3: 2 }))), ["FST"]);
  const count = (op: string, value: number) => validateRuleSet(mk({ rules: [rule({ id: "CNT", per: "rt", expect: { count: T, op, value } })] }));
  const one = count("eq", 1);
  assert.deepEqual(ids(evaluate(one, rt({ ...createArtRow(), k3: 1 }))), []);
  assert.deepEqual(ids(evaluate(one, rt({ ...createArtRow(), k3: 1 }, { ...createArtRow(), k3: 1 }))), ["CNT"]);
  assert.deepEqual(ids(evaluate(one, { art: [] })), ["CNT"]);
  // Sel "?" menyalakan TAK-TERBACA bawaan; yang diuji hanya bahwa CNT tidak menyala (jumlah tak dapat ditentukan).
  const onlyCnt = (ruleSet: RuleSet, data: Parameters<typeof evaluate>[1]) => ids(evaluate(ruleSet, data)).filter((id) => id === "CNT");
  assert.deepEqual(onlyCnt(one, rt({ ...createArtRow(), k3: 1 }, { ...createArtRow(), k3: "?" })), []);
  assert.deepEqual(onlyCnt(one, rt({ ...createArtRow(), k3: "?" }, { ...createArtRow(), k3: "?" })), []);
  assert.deepEqual(ids(evaluate(count("gte", 1), rt({ ...createArtRow(), k3: 2 }, { ...createArtRow(), k3: 2 }))), ["CNT"]);
});

test("ref: perbandingan antarkolom", () => {
  const set = validateRuleSet(mk({ rules: [rule({ id: "REFC", expect: { k: "k9", op: "lte", ref: "k8" } })] }));
  assert.deepEqual(ids(evaluate(set, rt({ ...createArtRow(), k9: 3, k8: 4 }))), []);
  assert.deepEqual(ids(evaluate(set, rt({ ...createArtRow(), k9: 5, k8: 4 }))), ["REFC"]);
  assert.deepEqual(ids(evaluate(set, rt({ ...createArtRow(), k9: "?", k8: 4 }))).filter((id) => id === "REFC"), []);
  assert.deepEqual(ids(evaluate(set, rt({ ...createArtRow(), k9: 5, k8: "?" }))).filter((id) => id === "REFC"), []);
});

// --- applyDismissed dan summarize ---
test("applyDismissed: hanya warning yang bisa ditandai sudah dicek; error tidak", () => {
  const findings: Finding[] = [
    { key: "A#0", ruleId: "A", level: "warning", row: 0, col: null, message: "a" },
    { key: "B#0", ruleId: "B", level: "error", row: 0, col: null, message: "b" },
    { key: "C#1", ruleId: "C", level: "warning", row: 1, col: null, message: "c" },
  ];
  const out = applyDismissed(findings, ["A#0", "B#0"]);
  assert.deepEqual(out.map((f) => f.dicek), [true, false, false]);
  assert.equal(findings[0].dicek, undefined, "masukan tidak diubah");
  assert.deepEqual(applyDismissed(findings, []).map((f) => f.dicek), [false, false, false]);
});

test("summarize: tidak menghitung temuan yang sudah dicek", () => {
  const findings: Pick<Finding, "key" | "level" | "dicek">[] = [
    { key: "A#0", level: "warning", dicek: true },
    { key: "B#0", level: "error", dicek: false },
    { key: "C#0", level: "warning", dicek: false },
    { key: "D#0", level: "error" },
  ];
  assert.deepEqual(summarize(findings), { error: 2, warning: 1 });
  assert.deepEqual(summarize([]), { error: 0, warning: 0 });
});

// --- loadRuleSet ---
const okFetch = (data: unknown, seen: string[] = []) => async (url: string) => {
  seen.push(url);
  return { ok: true, status: 200, json: async () => data };
};

test("loadRuleSet: 200 dengan JSON sah mengembalikan RuleSet dari URL bawaan atau URL yang diberikan", async () => {
  const data = readRulesFile();
  const seen: string[] = [];
  const set = await loadRuleSet({ fetchImpl: okFetch(data, seen) });
  assert.equal(set.rules.length, 15);
  assert.deepEqual(seen, ["./rules/blok-iv1.json"]);
  await loadRuleSet({ fetchImpl: okFetch(data, seen), url: "./x.json" });
  assert.equal(seen[1], "./x.json");
});

test("loadRuleSet: 404, JSON rusak, jaringan gagal, atau aturan tak sah menjadi RuleError", async () => {
  await assert.rejects(loadRuleSet({ fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) }), RuleError);
  await assert.rejects(
    loadRuleSet({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError("rusak")) }) }),
    RuleError,
  );
  await assert.rejects(loadRuleSet({ fetchImpl: async () => Promise.reject(new TypeError("offline")) }), RuleError);
  await assert.rejects(loadRuleSet({ fetchImpl: okFetch({ versi: 9, rules: [] }) }), RuleError);
});

// --- computeRekap ---
const REKAP_ROWS = [
  R({ k3: 1, k4: 1, k5: 40 }),
  R({ k3: 2, k4: 2, k5: 38 }),
  R({ k3: 3, k4: 2, k5: 14, k7: 2, k10: 1, k11: 1 }),
  R({ k3: 3, k4: 1, k5: 4 }),
  R({ k3: 3, k4: 2, k5: 4 }),
];
const byId = (rekap: ReturnType<typeof computeRekap>) => Object.fromEntries(rekap.map((r) => [r.id, r]));

test("computeRekap: enam angka dari data contoh, urutan sama dengan JSON", () => {
  const rules = real();
  const rekap = computeRekap(rules, rt(...REKAP_ROWS));
  assert.deepEqual(rekap.map((r) => r.id), rules.rekap.map((r) => r.id));
  const x = byId(rekap);
  assert.equal(x["ART-TOTAL"].jumlah, 5);
  assert.equal(x["ART-LAKI"].jumlah, 2);
  assert.equal(x["ART-PEREMPUAN"].jumlah, 3);
  assert.equal(x["ART-SEKOLAH"].jumlah, 1);
  assert.equal(x["ART-WANITA-DEWASA"].jumlah, 2);
  assert.equal(x["ART-BALITA"].jumlah, 2);
  assert.ok(rekap.every((r) => r.tidakPasti === 0));
  assert.equal(x["ART-TOTAL"].label, "Jumlah anggota rumah tangga");
  assert.equal(x["ART-TOTAL"].untuk, null);
  assert.equal(x["ART-SEKOLAH"].untuk, "kebutuhan sekolah");
  assert.equal(x["ART-WANITA-DEWASA"].untuk, "wanita dewasa");
  assert.equal(x["ART-BALITA"].untuk, "balita");
});

test("computeRekap: batas umur tepat 12 (bukan wanita dewasa) dan tepat 5 (bukan balita)", () => {
  const x = byId(computeRekap(real(), rt(R({ k4: 2, k5: 12 }), R({ k4: 1, k5: 5 }), R({ k4: 2, k5: 13 }), R({ k4: 1, k5: 4 }))));
  assert.equal(x["ART-WANITA-DEWASA"].jumlah, 1);
  assert.equal(x["ART-BALITA"].jumlah, 1);
});

test("computeRekap: sel '?' dilaporkan belum pasti, tidak dihitung diam-diam", () => {
  const x = byId(
    computeRekap(
      real(),
      rt(
        R({ k4: 2, k5: "?" }), // perempuan, umur tak terbaca
        R({ k4: 1, k5: "?" }), // laki-laki, umur tak terbaca
        R({ k4: "?", k5: 30 }), // jenis kelamin tak terbaca
        R({ k4: 2, k5: 30, k7: "?" }), // status sekolah tak terbaca
      ),
    ),
  );
  assert.equal(x["ART-TOTAL"].jumlah, 4);
  assert.equal(x["ART-TOTAL"].tidakPasti, 0);
  assert.deepEqual([x["ART-BALITA"].jumlah, x["ART-BALITA"].tidakPasti], [0, 2]);
  assert.deepEqual([x["ART-WANITA-DEWASA"].jumlah, x["ART-WANITA-DEWASA"].tidakPasti], [1, 2]);
  assert.deepEqual([x["ART-LAKI"].jumlah, x["ART-LAKI"].tidakPasti], [1, 1]);
  assert.deepEqual([x["ART-PEREMPUAN"].jumlah, x["ART-PEREMPUAN"].tidakPasti], [2, 1]);
  assert.deepEqual([x["ART-SEKOLAH"].jumlah, x["ART-SEKOLAH"].tidakPasti], [0, 1]);
});

test("computeRekap: RT tanpa baris menghasilkan semua jumlah 0 dan tidakPasti 0", () => {
  for (const data of [{ art: [] }, {}]) {
    const rekap = computeRekap(real(), data);
    assert.equal(rekap.length, 8);
    assert.ok(rekap.every((r) => r.jumlah === 0 && r.tidakPasti === 0));
  }
});

test("computeRekap: ART Bekerja (k12 = 1) dan Pengusaha (k13 = 2), sel '?' dilaporkan belum pasti", () => {
  const x = byId(
    computeRekap(real(), rt(R({ k12: 1, k13: 2 }), R({ k12: 1, k13: 1 }), R({ k12: 2 }), R({ k12: "?", k13: "?" }))),
  );
  assert.equal(x["ART-BEKERJA"].label, "Jumlah ART berstatus Bekerja");
  assert.equal(x["ART-PENGUSAHA"].label, "Jumlah ART berstatus Pengusaha");
  assert.deepEqual([x["ART-BEKERJA"].jumlah, x["ART-BEKERJA"].tidakPasti], [2, 1]);
  assert.deepEqual([x["ART-PENGUSAHA"].jumlah, x["ART-PENGUSAHA"].tidakPasti], [1, 1]);
});
