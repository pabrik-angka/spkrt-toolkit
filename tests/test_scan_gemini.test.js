import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS, MODELS, ScanError, buildRequest, parseResponse, readTable } from "../pages/scan/gemini.js";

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

test("404 di model pertama pindah ke model kedua dan memakai hasilnya", async () => {
  const urls = [];
  const rows = await run(async (url) => {
    urls.push(url);
    return urls.length === 1 ? res(404, {}) : res(200, reply([{ ...ROW, jenis: "DARI MODEL KEDUA" }]));
  });
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes(MODELS[0]));
  assert.ok(urls[1].includes(MODELS[1]));
  assert.equal(rows[0].jenis, "DARI MODEL KEDUA");
});

test("parseResponse mengabaikan part berpikir (thought: true)", () => {
  const body = {
    candidates: [{ content: { parts: [
      { text: JSON.stringify({ rows: [{ ...ROW, jenis: "DARI PIKIRAN" }] }), thought: true },
      { text: JSON.stringify({ rows: [ROW] }) },
    ] } }],
  };
  assert.deepEqual(parseResponse(body), [ROW]);
});

test("timeout dibedakan dari galat jaringan biasa", async () => {
  const fail = (error, timeoutMs) => readTable({
    imageBase64: "QUJD", apiKey: "k", timeoutMs, fetchImpl: async () => { throw error; },
  });
  for (const name of ["TimeoutError", "AbortError"]) {
    await assert.rejects(fail(new DOMException("lewat", name), 60000), (error) => {
      assert.equal(error.kind, "offline");
      assert.match(error.message, /batas waktu/i);
      assert.match(error.message, /60 detik/);
      assert.doesNotMatch(error.message, /Periksa internet/);
      return true;
    });
  }
  await assert.rejects(fail(new DOMException("lewat", "TimeoutError"), 30000), /30 detik/);
  await assert.rejects(fail(new TypeError("putus"), 60000), (error) => {
    assert.equal(error.kind, "offline");
    assert.match(error.message, /Periksa internet/);
    return true;
  });
});

test("semua model 404 menjadi http, bukan busy; 404 lalu 429 tetap busy", async () => {
  await assert.rejects(run(async () => res(404, {})), (error) => {
    assert.equal(error.kind, "http");
    assert.match(error.message, /model tidak ditemukan/i);
    assert.match(error.message, /hubungi pengelola aplikasi/i);
    assert.doesNotMatch(error.message, /key/i);
    return true;
  });
  let calls = 0;
  await assert.rejects(run(async () => { calls += 1; return calls === 1 ? res(404, {}) : res(429, {}); }), { kind: "busy" });
});

test("timeout saat membaca body menjadi offline dengan pesan batas waktu", async () => {
  const json = async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
  const fetchImpl = async () => ({ ok: true, status: 200, json });
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl, timeoutMs: 60000 }),
    (e) => e instanceof ScanError && e.kind === "offline" && /batas waktu/i.test(e.message) && /60 detik/.test(e.message),
  );
});

test("body JSON rusak biasa tetap bad-response", async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } });
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl }),
    (e) => e instanceof ScanError && e.kind === "bad-response",
  );
});

test("batas waktu bawaan 120 detik", async () => {
  const fetchImpl = async () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  await assert.rejects(readTable({ imageBase64: "x", apiKey: "k", fetchImpl }), /120 detik/);
});
