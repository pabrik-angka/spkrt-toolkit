import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS, MODELS, buildRequest, parseResponse, readTable } from "../pages/scan/gemini.js";

const ROW = { no: "1", jenis: "BERAS", kualitas: "LAHAP", jumlah: "0.5 KG", nilai: "8.000", cara: "1", pasar: "2" };
const reply = (rows) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
const res = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const run = (fetchImpl) => readTable({ imageBase64: "QUJD", apiKey: "k", fetchImpl });

test("body memakai gambar inline dan responseFormat JSON", () => {
  const body = buildRequest("QUJD");
  assert.deepEqual(body.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "QUJD" } });
  const format = body.generationConfig.responseFormat.text;
  assert.equal(format.mimeType, "APPLICATION_JSON");
  assert.deepEqual(format.schema.properties.rows.items.required, [...FIELDS]);
});

test("parseResponse merapikan baris dan menolak jawaban rusak", () => {
  assert.deepEqual(parseResponse(reply([{ ...ROW, jenis: " BERAS " }])), [ROW]);
  for (const bad of [null, {}, reply([]), { candidates: [{ content: { parts: [{ text: "bukan json" }] } }] }]) {
    assert.throws(() => parseResponse(bad), { kind: "bad-response" });
  }
});

test("key dikirim di header, bukan di URL", async () => {
  let seen;
  await run(async (url, init) => { seen = { url, init }; return res(200, reply([ROW])); });
  assert.equal(seen.init.headers["x-goog-api-key"], "k");
  assert.ok(!seen.url.includes("key="));
  assert.ok(seen.url.endsWith(`${MODELS[0]}:generateContent`));
});

test("503 pindah ke model cadangan; semua sibuk menjadi busy", async () => {
  const urls = [];
  const rows = await run(async (url) => { urls.push(url); return urls.length === 1 ? res(503, {}) : res(200, reply([ROW])); });
  assert.equal(rows.length, 1);
  assert.ok(urls[1].includes(MODELS[1]));
  await assert.rejects(run(async () => res(429, {})), { kind: "busy" });
});

test("jenis galat: key, offline, http", async () => {
  await assert.rejects(run(async () => res(400, "API key not valid")), { kind: "key" });
  await assert.rejects(run(async () => res(403, {})), { kind: "key" });
  await assert.rejects(run(async () => { throw new TypeError("putus"); }), { kind: "offline" });
  await assert.rejects(run(async () => res(500, "x")), { kind: "http" });
});
