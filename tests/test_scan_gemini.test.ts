import assert from "node:assert/strict";
import test from "node:test";
import { FIELDS, MODELS, ScanError, buildRequest, parseResponse, readTable } from "../src/services/gemini/gemini.ts";
import * as geminiModule from "../src/services/gemini/gemini.ts";

const ROW = { no: "1", jenis: "BERAS", kualitas: "LAHAP", jumlah: "0.5 KG", nilai: "8.000", cara: "1", pasar: "2" };
type FetchImpl = NonNullable<Parameters<typeof readTable>[0]["fetchImpl"]>;
const reply = (rows: unknown[]) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
const res = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const run = (fetchImpl: FetchImpl) => readTable({ imageBase64: "QUJD", apiKey: "k", fetchImpl });

test("body memakai gambar inline, responseFormat JSON, dan thinkingLevel MEDIUM", () => {
  const body = buildRequest("QUJD");
  assert.deepEqual(body.contents[0].parts[0], { inline_data: { mime_type: "image/jpeg", data: "QUJD" } });
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "MEDIUM" });
  const format = body.generationConfig.responseFormat.text;
  assert.equal(format.mimeType, "APPLICATION_JSON");
  assert.deepEqual((format.schema as { properties: { rows: { items: { required: string[] } } } }).properties.rows.items.required, [...FIELDS]);
});

test("parseResponse merapikan baris dan menolak jawaban rusak", () => {
  assert.deepEqual(parseResponse(reply([{ ...ROW, jenis: " BERAS " }])), [ROW]);
  for (const bad of [null, {}, reply([]), { candidates: [{ content: { parts: [{ text: "bukan json" }] } }] }]) {
    assert.throws(() => parseResponse(bad), { kind: "bad-response" });
  }
});

test("key dikirim di header, bukan di URL", async () => {
  let seen!: { url: string; init: Parameters<FetchImpl>[1] };
  await run(async (url, init) => { seen = { url, init }; return res(200, reply([ROW])); });
  assert.equal(seen.init.headers["x-goog-api-key"], "k");
  assert.ok(!seen.url.includes("key="));
  assert.ok(seen.url.endsWith(`${MODELS[0]}:generateContent`));
});

test("503 pindah ke model cadangan; semua sibuk menjadi busy", async () => {
  const urls: string[] = [];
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
  const urls: string[] = [];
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
  const fail = (error: Error, timeoutMs: number) => readTable({
    imageBase64: "QUJD", apiKey: "k", timeoutMs, fetchImpl: async () => { throw error; },
  });
  for (const name of ["TimeoutError", "AbortError"]) {
    await assert.rejects(fail(new DOMException("lewat", name), 60000), (error: Error & { kind?: string }) => {
      assert.equal(error.kind, "offline");
      assert.match(error.message, /batas waktu/i);
      assert.match(error.message, /60 detik/);
      assert.doesNotMatch(error.message, /Periksa internet/);
      return true;
    });
  }
  await assert.rejects(fail(new DOMException("lewat", "TimeoutError"), 30000), /30 detik/);
  await assert.rejects(fail(new TypeError("putus"), 60000), (error: Error & { kind?: string }) => {
    assert.equal(error.kind, "offline");
    assert.match(error.message, /Periksa internet/);
    return true;
  });
});

test("semua model 404 menjadi http, bukan busy; 404 lalu 429 tetap busy", async () => {
  await assert.rejects(run(async () => res(404, {})), (error: Error & { kind?: string }) => {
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
  const fetchImpl = (async () => ({ ok: true, status: 200, json })) as unknown as FetchImpl;
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl, timeoutMs: 60000 }),
    (e) => e instanceof ScanError && e.kind === "offline" && /batas waktu/i.test(e.message) && /60 detik/.test(e.message),
  );
});

test("body JSON rusak biasa tetap bad-response", async () => {
  const fetchImpl = (async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } })) as unknown as FetchImpl;
  await assert.rejects(
    readTable({ imageBase64: "x", apiKey: "k", fetchImpl }),
    (e) => e instanceof ScanError && e.kind === "bad-response",
  );
});

test("batas waktu bawaan 120 detik", async () => {
  const fetchImpl = async () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  await assert.rejects(readTable({ imageBase64: "x", apiKey: "k", fetchImpl }), /120 detik/);
});

test("timeout di model pertama pindah ke model kedua dan memakai hasilnya", async () => {
  const urls: string[] = [];
  const rows = await run(async (url) => {
    urls.push(url);
    if (urls.length === 1) throw new DOMException("lewat", "TimeoutError");
    return res(200, reply([{ ...ROW, jenis: "CADANGAN TIMEOUT" }]));
  });
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes(MODELS[0]));
  assert.ok(urls[1].includes(MODELS[1]));
  assert.equal(rows[0].jenis, "CADANGAN TIMEOUT");
});

test("timeout saat membaca body model pertama pindah ke model kedua", async () => {
  const urls: string[] = [];
  const rows = await run((async (url: string) => {
    urls.push(url);
    if (urls.length === 1) {
      return { ok: true, status: 200, json: async () => { throw new DOMException("lewat", "TimeoutError"); } };
    }
    return res(200, reply([{ ...ROW, jenis: "CADANGAN BODY" }]));
  }) as unknown as FetchImpl);
  assert.equal(urls.length, 2);
  assert.equal(rows[0].jenis, "CADANGAN BODY");
});

test("prioritas galat gabungan: 429 dan timeout menjadi busy; 404 dan timeout menjadi offline batas waktu", async () => {
  let calls = 0;
  await assert.rejects(
    run(async () => {
      calls += 1;
      if (calls === 1) return res(429, {});
      throw new DOMException("lewat", "TimeoutError");
    }),
    { kind: "busy" },
  );

  calls = 0;
  await assert.rejects(
    run(async () => {
      calls += 1;
      if (calls === 1) throw new DOMException("lewat", "TimeoutError");
      return res(503, {});
    }),
    { kind: "busy" },
  );

  calls = 0;
  await assert.rejects(
    run(async () => {
      calls += 1;
      if (calls === 1) return res(404, {});
      throw new DOMException("lewat", "TimeoutError");
    }),
    (e) => e instanceof ScanError && e.kind === "offline" && /120 detik/.test(e.message),
  );
});

test("anggaran waktu model pertama menyisakan waktu untuk model kedua", async () => {
  let calls = 0;
  const keepAlive = setTimeout(() => {}, 2000);
  try {
    const rows = await readTable({
      imageBase64: "QUJD",
      apiKey: "k",
      timeoutMs: 600,
      fetchImpl: async (_url, init) => {
        calls += 1;
        if (calls === 1) {
          return new Promise((_, reject) => {
            init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
          });
        }
        await new Promise((r) => setTimeout(r, 20));
        if (init.signal.aborted) throw init.signal.reason;
        return res(200, reply([{ ...ROW, jenis: "SISA ANGGARAN" }]));
      },
    });
    assert.equal(calls, 2);
    assert.equal(rows[0].jenis, "SISA ANGGARAN");
  } finally {
    clearTimeout(keepAlive);
  }
});

// --- T-037: generalisasi dengan `spec` (D-054). Jalur komoditas tidak boleh berubah sedikit pun. ---

// Diambil dari JSON.stringify(buildRequest("AAA")) pada kode SEBELUM refaktor (931 karakter,
// SHA-256 16383feee7a29f84ab05324017bf9c905c264305811566655478ffdd38ff209f).
const KOMODITAS_SNAPSHOT =
  `{"contents":[{"parts":[{"inline_data":{"mime_type":"image/jpeg","data":"AAA"}},{"text":"Gambar ini tabel daftar komoditas tulisan tangan. Salin setiap baris yang terisi, apa adanya, tanpa memperbaiki ejaan atau menebak. Kolom: no (Nomor Urut), jenis (Jenis Barang), kualitas (Kualitas/Merek), jumlah (Jumlah dan Satuan), nilai (Nilai Rp), cara (kode Cara Perolehan), pasar (kode Jenis Pasar). Sel kosong diisi string kosong."}]}],"generationConfig":{"thinkingConfig":{"thinkingLevel":"MEDIUM"},"responseFormat":{"text":{"mimeType":"APPLICATION_JSON","schema":{"type":"object","properties":{"rows":{"type":"array","items":{"type":"object","properties":{"no":{"type":"string"},"jenis":{"type":"string"},"kualitas":{"type":"string"},"jumlah":{"type":"string"},"nilai":{"type":"string"},"cara":{"type":"string"},"pasar":{"type":"string"}},"required":["no","jenis","kualitas","jumlah","nilai","cara","pasar"]}}},"required":["rows"]}}}}}`;

const MINI_SPEC = {
  fields: ["a", "b"],
  prompt: "PROMPT MINI",
  schema: {
    type: "object",
    properties: {
      rows: {
        type: "array",
        items: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } }, required: ["a", "b"] },
      },
    },
    required: ["rows"],
  },
};

test("buildRequest tanpa spec sama persis dengan hasil sebelum refaktor (snapshot, urutan kunci ikut)", () => {
  assert.equal(JSON.stringify(buildRequest("AAA")), KOMODITAS_SNAPSHOT);
});

test("KOMODITAS_SPEC diekspor, beku, berisi fields, prompt, schema, dan sama dengan bawaan", () => {
  const spec = geminiModule.KOMODITAS_SPEC;
  assert.ok(spec, "KOMODITAS_SPEC harus diekspor");
  assert.ok(Object.isFrozen(spec));
  assert.deepEqual(Object.keys(spec).sort(), ["fields", "prompt", "schema"]);
  assert.deepEqual(spec.fields, [...FIELDS]);
  assert.equal(JSON.stringify(buildRequest("AAA", spec)), KOMODITAS_SNAPSHOT);
});

test("buildRequest dengan spec memakai prompt dan skema spec, bukan milik komoditas", () => {
  const body = buildRequest("AAA", MINI_SPEC);
  assert.deepEqual(body.contents[0].parts, [
    { inline_data: { mime_type: "image/jpeg", data: "AAA" } },
    { text: "PROMPT MINI" },
  ]);
  assert.deepEqual(body.generationConfig.responseFormat.text.schema, MINI_SPEC.schema);
  assert.equal(body.generationConfig.responseFormat.text.mimeType, "APPLICATION_JSON");
  assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "MEDIUM" });
});

test("parseResponse dengan spec hanya memetakan fields milik spec dan merapikan teksnya", () => {
  const body = reply([{ a: " 1 ", b: 2, jenis: "BERAS", no: "9" }, { a: "" }]);
  assert.deepEqual(parseResponse(body, MINI_SPEC), [{ a: "1", b: "2" }, { a: "", b: "" }]);
  assert.throws(() => parseResponse(reply([]), MINI_SPEC), { kind: "bad-response" });
});

test("readTable meneruskan spec ke permintaan dan ke parseResponse", async () => {
  let sent!: { contents: { parts: { text?: string }[] }[]; generationConfig: { responseFormat: { text: { schema: unknown } } } };
  const rows = await readTable({
    imageBase64: "QUJD",
    apiKey: "k",
    spec: MINI_SPEC,
    fetchImpl: async (_url, init) => { sent = JSON.parse(init.body); return res(200, reply([{ a: "1", b: "2", no: "x" }])); },
  });
  assert.equal(sent.contents[0].parts[1].text, "PROMPT MINI");
  assert.deepEqual(sent.generationConfig.responseFormat.text.schema, MINI_SPEC.schema);
  assert.deepEqual(rows, [{ a: "1", b: "2" }]);
});

test("SCAN_DOC_SPEC: beku, 11 kolom, prompt membedakan HR dan BL serta mengabaikan Keterangan", () => {
  const spec = geminiModule.SCAN_DOC_SPEC;
  assert.ok(spec, "SCAN_DOC_SPEC harus diekspor");
  assert.ok(Object.isFrozen(spec));
  assert.deepEqual(spec.fields, ["sumber", "tgl", "no", "kode", "jenis", "kualitas", "jumlah", "harga", "nilai", "cara", "pasar"]);
  assert.match(spec.prompt, /abaikan kolom Keterangan/i);
  assert.match(spec.prompt, /HR/);
  assert.match(spec.prompt, /BL/);
  assert.deepEqual((spec.schema as { properties: { rows: { items: { required: string[] } } } }).properties.rows.items.required, [...spec.fields]);
  assert.equal(JSON.stringify(buildRequest("AAA")), KOMODITAS_SNAPSHOT);
});

test("readTable tanpa spec tetap mengirim permintaan komoditas yang sama persis", async () => {
  let body;
  await readTable({
    imageBase64: "AAA",
    apiKey: "k",
    fetchImpl: async (_url, init) => { body = init.body; return res(200, reply([ROW])); },
  });
  assert.equal(body, KOMODITAS_SNAPSHOT);
});
