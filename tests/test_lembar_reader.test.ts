import assert from "node:assert/strict";
import test from "node:test";
import { MODELS, ScanError, buildRequest, parseResponse } from "../src/services/gemini/gemini.ts";
import { ART_COLUMNS, createArtRow } from "../src/features/lembar/domain/art-model.ts";
import { ART_SPEC, readArt, toArtRows } from "../src/features/lembar/domain/art-reader.ts";

const blank = () => Object.fromEntries(ART_COLUMNS.map((col) => [col, ""]));
const rawRow = (overrides = {}) => ({ ...blank(), ...overrides });
type FetchImpl = NonNullable<Parameters<typeof readArt>[0]["fetchImpl"]>;
const reply = (rows: unknown[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
const res = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const run = (fetchImpl: FetchImpl, extra = {}) => readArt({ imageBase64: "QUJD", apiKey: "k", fetchImpl, ...extra });

test("ART_SPEC: fields = ART_COLUMNS, beku, skema 13 properti string semua required", () => {
  assert.ok(Object.isFrozen(ART_SPEC));
  assert.deepEqual(ART_SPEC.fields, [...ART_COLUMNS]);
  assert.equal(ART_COLUMNS.length, 13);
  const items = ART_SPEC.schema.properties.rows.items;
  assert.deepEqual(Object.keys(items.properties), [...ART_COLUMNS]);
  for (const col of ART_COLUMNS) assert.deepEqual(items.properties[col], { type: "string" });
  assert.deepEqual(items.required, [...ART_COLUMNS]);
  assert.deepEqual(ART_SPEC.schema.required, ["rows"]);
  assert.equal(ART_SPEC.schema.properties.rows.type, "array");
});

test("buildRequest dengan ART_SPEC: gambar inline, thinkingConfig, skema k3-k15", () => {
  const body = buildRequest("AAA", ART_SPEC);
  assert.deepEqual(body.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "AAA" } });
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "MEDIUM" });
  const format = body.generationConfig.responseFormat.text;
  assert.equal(format.mimeType, "APPLICATION_JSON");
  type Items = { properties: Record<string, { type: string }>; required: string[] };
  const items = (format.schema as { properties: { rows: { items: Items } } }).properties.rows.items;
  assert.equal(Object.keys(items.properties).length, 13);
  assert.deepEqual(Object.keys(items.properties), ["k3", "k4", "k5", "k6", "k7", "k8", "k9", "k10", "k11", "k12", "k13", "k14", "k15"]);
  assert.ok(Object.values(items.properties).every((p) => p.type === "string"));
  assert.deepEqual(items.required, [...ART_COLUMNS]);
});

test("prompt ART: tanda tanya untuk sel tak terbaca, larangan menebak, umur dua kotak digabung", () => {
  const text = buildRequest("AAA", ART_SPEC).contents[0].parts[1].text!;
  assert.match(text, /tanda tanya/i);
  assert.match(text, /\?/);
  assert.match(text, /jangan menebak/i);
  assert.match(text, /dua kotak/i);
  assert.match(text, /digabung/i);
  assert.match(text, /kolom 3 sampai 15/i);
  assert.match(text, /tanpa nama/i);
  assert.match(text, /string kosong/i);
});

test("parseResponse dengan ART_SPEC hanya memetakan kunci ART dan membuang kunci lain", () => {
  const body = reply([{ ...rawRow({ k3: " 1 ", k5: "2 5" }), nama: "BUDI", alamat: "JL X", no: "1" }]);
  const [row] = parseResponse(body, ART_SPEC);
  assert.deepEqual(Object.keys(row), [...ART_COLUMNS]);
  assert.equal(row.k3, "1");
  assert.equal(row.k5, "2 5");
  assert.equal(row.k6, "");
  assert.equal("nama" in row, false);
  assert.equal("alamat" in row, false);
  assert.throws(() => parseResponse(reply([]), ART_SPEC), { kind: "bad-response" });
});

test("toArtRows: umur dua kotak '2 5' dan '25' keduanya menjadi 25 (Review Focus)", () => {
  const rows = toArtRows([rawRow({ k3: "1", k4: "2", k5: "2 5", k6: "2" }), rawRow({ k3: "2", k5: "25" })]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].k5, 25);
  assert.equal(rows[1].k5, 25);
  assert.equal(rows[0].k3, 1);
  assert.equal(rows[0].k4, 2);
  assert.equal(rows[0].k6, 2);
});

test("toArtRows: '' menjadi null, '?' tetap '?', teks tak sah menjadi '?'", () => {
  const [row] = toArtRows([rawRow({ k3: "1", k4: "", k5: "?", k6: "abc", k7: "12 3", k8: " 7 " })]);
  assert.equal(row.k3, 1);
  assert.equal(row.k4, null);
  assert.equal(row.k5, "?");
  assert.equal(row.k6, "?");
  assert.equal(row.k7, "?");
  assert.equal(row.k8, 7);
  assert.equal(row.k9, null);
});

test("toArtRows: selalu tepat 13 kunci k3-k15, kunci lain dibuang", () => {
  const rows = toArtRows([{ ...rawRow({ k3: "1" }), nama: "BUDI", alamat: "JL X", no: "1" }]);
  assert.deepEqual(Object.keys(rows[0]), [...ART_COLUMNS]);
  assert.deepEqual(toArtRows([{ k3: "1" }])[0], { ...createArtRow(), k3: 1 });
});

test("toArtRows: baris yang seluruh selnya null dibuang; baris berisi '?' dipertahankan", () => {
  const rows = toArtRows([rawRow(), rawRow({ k3: "1" }), rawRow({ k9: "   " }), rawRow({ k10: "?" })]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].k3, 1);
  assert.equal(rows[1].k10, "?");
  assert.deepEqual(toArtRows([rawRow(), rawRow()]), []);
  assert.deepEqual(toArtRows([]), []);
});

test("toArtRows: masukan bukan larik atau baris bukan objek tidak melempar", () => {
  assert.deepEqual(toArtRows(null), []);
  assert.deepEqual(toArtRows(undefined), []);
  assert.deepEqual(toArtRows([null, "x", 5, rawRow({ k3: "3" })]).map((r) => r.k3), [3]);
});

test("readArt: balasan sah menghasilkan baris ter-normalisasi; kunci hanya di header", async () => {
  let seen!: { url: string; init: Parameters<FetchImpl>[1] };
  const rows = await run(async (url, init) => {
    seen = { url, init };
    return res(200, reply([rawRow({ k3: "1", k4: "1", k5: "3 4", k6: "1", k12: "2" }), rawRow()]));
  });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { ...createArtRow(), k3: 1, k4: 1, k5: 34, k6: 1, k12: 2 });
  assert.equal(seen.init.headers["x-goog-api-key"], "k");
  assert.ok(!seen.url.includes("key="));
  assert.ok(seen.url.endsWith(`${MODELS[0]}:generateContent`));
  const sent = JSON.parse(seen.init.body);
  const items = sent.generationConfig.responseFormat.text.schema.properties.rows.items;
  assert.deepEqual(Object.keys(items.properties), [...ART_COLUMNS]);
  assert.match(sent.contents[0].parts[1].text, /dua kotak/i);
});

test("readArt: jawaban tanpa baris menjadi ScanError bad-response", async () => {
  await assert.rejects(run(async () => res(200, reply([]))), (e) => e instanceof ScanError && e.kind === "bad-response");
  await assert.rejects(run(async () => res(200, { candidates: [] })), { kind: "bad-response" });
});

test("readArt: semua baris kosong sesudah dinormalisasi juga bad-response (Ruling)", async () => {
  await assert.rejects(
    run(async () => res(200, reply([rawRow(), rawRow()]))),
    (e) => e instanceof ScanError && e.kind === "bad-response" && /Tidak ada baris tabel yang terbaca/.test(e.message),
  );
});

test("readArt memakai jalur readTable: model cadangan, models dan galat diteruskan", async () => {
  const urls: string[] = [];
  const rows = await run(
    async (url) => { urls.push(url); return urls.length === 1 ? res(503, {}) : res(200, reply([rawRow({ k3: "1" })])); },
    { models: ["model-a", "model-b"] },
  );
  assert.equal(rows.length, 1);
  assert.ok(urls[0].includes("model-a") && urls[1].includes("model-b"));
  await assert.rejects(run(async () => res(429, {})), { kind: "busy" });
  await assert.rejects(run(async () => res(403, {})), { kind: "key" });
  await assert.rejects(run(async () => { throw new TypeError("putus"); }), { kind: "offline" });
  await assert.rejects(run(async () => res(500, "x")), { kind: "http" });
});
