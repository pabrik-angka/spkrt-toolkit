import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDrilldownKomoditasQuery,
  buildFtsAndMatch,
  buildKomoditasDetailQuery,
  buildKomoditasSearchQuery,
  buildKualitasCandidateQuery,
  buildKualitasSearchQuery,
  buildMetaQuery,
  escapeFtsPhrase,
  normalizeCodeQuery,
  tokenizeKeyword,
} from "../src/services/db/db-queries.ts";
import { createDbClient } from "../src/services/db/db.ts";

// ---------------------------------------------------------------- query builder

test("escapeFtsPhrase quotes punctuation and escapes internal double quotes", () => {
  assert.equal(
    escapeFtsPhrase('JASTIP (BARANG) "118"'),
    '"JASTIP (BARANG) ""118"""',
  );
  assert.throws(() => escapeFtsPhrase("   "), /kosong/i);
});

test("normalizeCodeQuery strips dots and spaces, returns null for non-digit input", () => {
  assert.equal(normalizeCodeQuery("01.11.001"), "0111001");
  assert.equal(normalizeCodeQuery(" 0111 001 "), "0111001");
  assert.equal(normalizeCodeQuery("118 SUPER"), null);
  assert.equal(normalizeCodeQuery("..  "), null);
});

test("buildFtsAndMatch ANDs phrase-quoted tokens of >= 3 chars and ignores shorter ones", () => {
  assert.equal(buildFtsAndMatch("beras lokal"), '"beras" AND "lokal"');
  assert.equal(buildFtsAndMatch("  beras   (lokal) "), '"beras" AND "(lokal)"');
  assert.equal(buildFtsAndMatch('7" beras'), '"beras"');
  assert.throws(() => buildFtsAndMatch("77 ab"), /3 karakter/i);
});

test("short queries (< 3 chars) route to LIKE instead of trigram FTS5", () => {
  const komShort = buildKomoditasSearchQuery("01");
  assert.equal(komShort.mode, "like");
  assert.doesNotMatch(komShort.sql, /komoditas_fts/);
  assert.deepEqual(komShort.params, ["01%", "%01%", 50]);

  const kualShort = buildKualitasSearchQuery("77");
  assert.equal(kualShort.mode, "like");
  assert.doesNotMatch(kualShort.sql, /kualitas_fts/);
  assert.match(kualShort.sql, /nama_kual LIKE \?/);
  assert.deepEqual(kualShort.params, ["77%", 50]);
});

test("LIKE patterns escape % _ and backslash from user input", () => {
  const kom = buildKomoditasSearchQuery("5%");
  assert.equal(kom.mode, "like");
  assert.match(kom.sql, /ESCAPE '\\'/);
  assert.deepEqual(kom.params, ["5\\%%", "%5\\%%", 50]);

  const kual = buildKualitasSearchQuery("a_");
  assert.deepEqual(kual.params, ["a\\_%", 50]);
});

test("queries >= 3 chars use trigram FTS5 with AND of phrase-quoted tokens", () => {
  const komFts = buildKomoditasSearchQuery("beras (lokal)");
  assert.equal(komFts.mode, "fts");
  assert.match(komFts.sql, /komoditas_fts MATCH \?/);
  assert.deepEqual(komFts.params, ['"beras" AND "(lokal)"', 50]);

  const kualFts = buildKualitasSearchQuery("118 SUPER");
  assert.equal(kualFts.mode, "fts");
  assert.match(kualFts.sql, /kualitas_fts MATCH \?/);
  assert.deepEqual(kualFts.params, ['"118" AND "SUPER"', 50]);
});

test("FTS5 special characters stay inside quoted phrases", () => {
  const q = buildKualitasSearchQuery('JASTIP (BARANG) 77"');
  assert.equal(q.mode, "fts");
  assert.deepEqual(q.params, ['"JASTIP" AND "(BARANG)" AND "77"""', 50]);
  assert.deepEqual(buildKomoditasSearchQuery('a"b"c').params, ['"a""b""c"', 50]);
});

test("short tokens next to long tokens are kept as extra LIKE filters, not dropped", () => {
  const kual = buildKualitasSearchQuery("beras 77");
  assert.equal(kual.mode, "fts");
  assert.match(kual.sql, /kualitas_fts MATCH \?/);
  assert.match(kual.sql, /nama_kual LIKE \?/);
  assert.deepEqual(kual.params, ['"beras"', "%77%", 50]);

  const kom = buildKomoditasSearchQuery("beras 77");
  assert.deepEqual(kom.params, ['"beras"', "%77%", 50]);
});

test("numeric code input (>= 3 digits) is normalised and matched as kode_kom prefix", () => {
  const q = buildKomoditasSearchQuery("01.11.001");
  assert.equal(q.mode, "code");
  assert.doesNotMatch(q.sql, /komoditas_fts/);
  assert.match(q.sql, /level = 'KOMODITAS'/);
  assert.match(q.sql, /kode_kom LIKE \?/);
  assert.deepEqual(q.params, ["0111001%", 50]);
});

test("empty search terms and bad limits are rejected", () => {
  assert.throws(() => buildKomoditasSearchQuery("   "), /kosong/i);
  assert.throws(() => buildKualitasSearchQuery(""), /kosong/i);
  assert.throws(() => buildKomoditasSearchQuery("beras", 0), /limit/i);
});

test("tokenizeKeyword trims, splits on whitespace, lowercases, and drops duplicates keeping first order", () => {
  assert.deepEqual(tokenizeKeyword("  Tempe  MURNI tempe "), ["tempe", "murni"]);
  assert.deepEqual(tokenizeKeyword("   "), []);
});

test("buildKualitasCandidateQuery matches every token in nama or nama_kual with at least one in nama_kual", () => {
  const q = buildKualitasCandidateQuery("tempe murni");
  assert.equal(q.mode, "candidate");
  assert.match(q.sql, /ESCAPE '\\'/);
  assert.match(q.sql, /k\.nama LIKE \?/);
  assert.match(q.sql, /q\.nama_kual LIKE \?/);
  assert.match(q.sql, /ORDER BY k\.kode_kom, q\.id LIMIT \?/);
  assert.ok(q.params.includes("%tempe%"));
  assert.ok(q.params.includes("%murni%"));
  assert.equal(q.params.at(-1), 1000);
  assert.equal(buildKualitasCandidateQuery("tempe murni", 25).params.at(-1), 25);
  // jumlah placeholder = jumlah parameter
  assert.equal(q.sql.split("?").length - 1, q.params.length);
});

test("buildKualitasCandidateQuery reads %, _ and backslash from user input literally", () => {
  const q = buildKualitasCandidateQuery("50%_x\\y");
  assert.ok(q.params.includes("%50\\%\\_x\\\\y%"));
  assert.equal(q.sql.split("?").length - 1, q.params.length);
});

test("buildKualitasCandidateQuery keeps quotes out of the SQL text", () => {
  const q = buildKualitasCandidateQuery(`o'brien "x"`);
  assert.doesNotMatch(q.sql, /brien|"x"/);
  assert.ok(q.params.includes("%o'brien%"));
  assert.ok(q.params.includes('%"x"%'));
});

test("buildKualitasCandidateQuery rejects empty keywords and bad limits", () => {
  assert.throws(() => buildKualitasCandidateQuery(""), /kosong/i);
  assert.throws(() => buildKualitasCandidateQuery("   "), /kosong/i);
  assert.throws(() => buildKualitasCandidateQuery("tempe", 0), /limit/i);
  assert.throws(() => buildKualitasCandidateQuery("tempe", 1.5), /limit/i);
});

test("komoditas search queries only return KOMODITAS level rows", () => {
  for (const q of [
    buildKomoditasSearchQuery("01"),
    buildKomoditasSearchQuery("beras"),
    buildKomoditasSearchQuery("0111001"),
  ]) {
    assert.match(q.sql, /level = 'KOMODITAS'/);
  }
});

test("kualitas search queries do not filter on komoditas.level, so idx_kual_nama can lead the plan", () => {
  // kualitas hanya berisi baris level KOMODITAS (D-010); filter level di sini membuat
  // planner memulai dari komoditas dan melewatkan idx_kual_nama (diukur pada data nyata).
  for (const q of [buildKualitasSearchQuery("77"), buildKualitasSearchQuery("super")]) {
    assert.doesNotMatch(q.sql, /\blevel\b/);
  }
});

test("drilldown, detail, and meta queries are parameterised", () => {
  const q1 = buildDrilldownKomoditasQuery("0111");
  assert.match(q1.sql, /level = 'KOMODITAS'/);
  assert.match(q1.sql, /kode_kl = \?/);
  assert.deepEqual(q1.params, ["0111"]);

  const q2 = buildKomoditasDetailQuery(42);
  assert.match(q2.sql, /FROM kualitas WHERE komoditas_id = \?/);
  assert.deepEqual(q2.params, [42]);

  const q3 = buildMetaQuery();
  assert.match(q3.sql, /FROM meta/);
  assert.deepEqual(q3.params, []);
});

// ---------------------------------------------------------------- RPC client

type Msg = { id: number; type: string; payload: { sql: string; params: unknown[]; buffer?: ArrayBuffer } };

function makeMockWorker(handler: (message: Msg) => unknown) {
  const worker = {
    calls: [] as Msg[],
    terminated: false,
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: unknown) => void) | null,
    postMessage(message: Msg) {
      worker.calls.push(message);
      Promise.resolve()
        .then(() => handler(message))
        .then(
          (result) => worker.onmessage?.({ data: { id: message.id, ok: true, result } }),
          (error: Error) =>
            worker.onmessage?.({
              data: { id: message.id, ok: false, error: error.message },
            }),
        );
    },
    terminate() {
      worker.terminated = true;
    },
  };
  return worker;
}

test("init() is single-flight: concurrent callers share one worker and one init message", async () => {
  let factoryCalls = 0;
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") {
      return { backend: "opfs-sahpool", needsBuffer: false, meta: { excel_sha256: "abc" } };
    }
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({
    workerFactory: () => {
      factoryCalls += 1;
      return worker;
    },
  });

  let providerCalls = 0;
  const provider = async () => {
    providerCalls += 1;
    return new ArrayBuffer(4);
  };
  const [a, b] = await Promise.all([client.init(provider), client.init(provider)]);

  assert.equal(factoryCalls, 1);
  assert.equal(worker.calls.filter((c) => c.type === "init").length, 1);
  assert.equal(providerCalls, 0, "OPFS already holds the DB, so no buffer is needed");
  assert.equal(a.backend, "opfs-sahpool");
  assert.deepEqual(a, b);
  assert.equal(client.isReady(), true);
});

test("init() asks bufferProvider for the DB only when the worker reports needsBuffer", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: true, meta: null };
    if (msg.type === "import") {
      assert.equal(msg.payload.buffer!.byteLength, 4);
      return { backend: "memory", needsBuffer: false, meta: { excel_sha256: "xyz" } };
    }
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  const out = await client.init(async () => new ArrayBuffer(4));
  assert.equal(out.backend, "memory");
  assert.equal(out.meta!.excel_sha256, "xyz");
  assert.equal(client.isReady(), true);
});

test("a failed init() can be retried and does not leave a stuck promise", async () => {
  let attempt = 0;
  const client = createDbClient({
    workerFactory: () =>
      makeMockWorker(async (msg) => {
        if (msg.type === "init") {
          attempt += 1;
          if (attempt === 1) throw new Error("boom");
          return { backend: "memory", needsBuffer: false, meta: {} };
        }
        throw new Error(`unexpected ${msg.type}`);
      }),
  });
  await assert.rejects(client.init(), /boom/);
  assert.equal(client.isReady(), false);
  await client.init();
  assert.equal(client.isReady(), true);
});

test("search() rejects empty terms without touching the worker", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();
  const before = worker.calls.length;

  await assert.rejects(client.search("   "), /kosong/i);
  assert.equal(worker.calls.length, before);
});

test("search() before init() rejects instead of spawning a worker", async () => {
  let factoryCalls = 0;
  const client = createDbClient({
    workerFactory: () => {
      factoryCalls += 1;
      return makeMockWorker(async () => ({}));
    },
  });
  await assert.rejects(client.search("beras"), /belum siap/i);
  assert.equal(factoryCalls, 0);
});

test("searchCandidates() before init() rejects instead of spawning a worker", async () => {
  let factoryCalls = 0;
  const client = createDbClient({
    workerFactory: () => {
      factoryCalls += 1;
      return makeMockWorker(async () => ({}));
    },
  });
  await assert.rejects(client.searchCandidates("tempe"), /belum siap/i);
  assert.equal(factoryCalls, 0);
});

test("searchCandidates() runs the kualitas and komoditas queries and returns both row sets as-is", async () => {
  const kualRows = [{ komoditas_id: 1, kode_kom: "0117171", kualitas_id: 10, kode_kual: "28", nama_kual: "TEMPE MURNI" }];
  const komRows = [{ id: 1, kode_kom: "0117171", nama: "TEMPE" }];
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    if (msg.type === "query") return /kualitas q/.test(msg.payload.sql) ? kualRows : komRows;
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  const found = await client.searchCandidates("tempe", 25);
  assert.deepEqual(found, { kualitas: kualRows, komoditas: komRows });
  const queries = worker.calls.filter((c) => c.type === "query");
  assert.equal(queries.length, 2);
  for (const q of queries) assert.equal(q.payload.params.at(-1), 25, "limit diteruskan ke kedua kueri");
});

test("searchCandidates() uses limit 1000 by default", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    return [];
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();
  await client.searchCandidates("tempe");
  const queries = worker.calls.filter((c) => c.type === "query");
  assert.equal(queries.length, 2);
  for (const q of queries) assert.equal(q.payload.params.at(-1), 1000);
});

test("searchCandidates() with a pure-code keyword (>= 3 digits) queries komoditas only", async () => {
  const komRows = [{ id: 1, kode_kom: "0117171", nama: "TEMPE" }];
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    if (msg.type === "query") return komRows;
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  assert.deepEqual(await client.searchCandidates("01.17.171"), { kualitas: [], komoditas: komRows });
  const queries = worker.calls.filter((c) => c.type === "query");
  assert.equal(queries.length, 1);
  assert.doesNotMatch(queries[0].payload.sql, /kualitas q/);
});

test("searchCandidates() with a short digit keyword (< 3 digits) still queries kualitas", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    return [];
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();
  await client.searchCandidates("77");
  const sqls = worker.calls.filter((c) => c.type === "query").map((c) => c.payload.sql);
  assert.equal(sqls.length, 2);
  assert.ok(sqls.some((sql) => /kualitas q/.test(sql)));
});

test("searchCandidates() rejects empty keywords without touching the worker", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();
  const before = worker.calls.length;
  await assert.rejects(client.searchCandidates("   "), /kosong/i);
  assert.equal(worker.calls.length, before);
});

test("search() groups kualitas hits by komoditas_id and keeps komoditas-only hits", async () => {
  const kom = (id: number, kode: string, nama: string) => ({
    id,
    kode_kom: kode,
    nama,
    hal_lk_min: null,
    hal_lk_max: null,
    method_lk: "none",
    hal_s_min: 5,
    hal_s_max: 5,
    method_s: "exact",
  });
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    if (msg.type === "query" && /FROM komoditas/.test(msg.payload.sql) && !/kualitas q/.test(msg.payload.sql)) {
      return [kom(1, "0111001", "BERAS LOKAL"), kom(2, "0111002", "BERAS IMPOR")];
    }
    if (msg.type === "query" && /kualitas q/.test(msg.payload.sql)) {
      return [
        { ...kom(2, "0111002", "BERAS IMPOR"), komoditas_id: 2, kualitas_id: 20, kode_kual: "01", nama_kual: "118 SUPER" },
        { ...kom(2, "0111002", "BERAS IMPOR"), komoditas_id: 2, kualitas_id: 21, kode_kual: "02", nama_kual: "118 BIASA" },
        { ...kom(3, "0111003", "BERAS KETAN"), komoditas_id: 3, kualitas_id: 30, kode_kual: "01", nama_kual: "118 KETAN" },
      ];
    }
    throw new Error(`unexpected ${JSON.stringify(msg)}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  const results = await client.search("beras 118");
  assert.deepEqual(
    results.map((r) => r.kode_kom),
    ["0111001", "0111002", "0111003"],
  );
  assert.deepEqual(results[0].matchedKualitas, []);
  assert.deepEqual(
    results[1].matchedKualitas.map((k) => k.nama_kual),
    ["118 SUPER", "118 BIASA"],
  );
  assert.equal(results[2].nama, "BERAS KETAN");
  assert.deepEqual(
    results[2].matchedKualitas.map((k) => k.id),
    [30],
  );
});

test("listByKelas, getKualitas, getMeta and reload delegate to the worker", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "memory", needsBuffer: false, meta: {} };
    if (msg.type === "query") {
      if (/FROM meta/.test(msg.payload.sql)) {
        return [
          { key: "excel_sha256", value: "abc" },
          { key: "count_komoditas", value: "3" },
        ];
      }
      return [{ id: 1 }];
    }
    if (msg.type === "reload") return { backend: "memory", meta: { excel_sha256: "new" } };
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  assert.deepEqual(await client.listByKelas("0111"), [{ id: 1 }]);
  assert.deepEqual(await client.getKualitas(7), [{ id: 1 }]);
  assert.deepEqual(await client.getMeta(), { excel_sha256: "abc", count_komoditas: "3" });
  const reloaded = await client.reload(new ArrayBuffer(2));
  assert.equal(reloaded.meta!.excel_sha256, "new");

  client.close();
  assert.equal(worker.terminated, true);
  assert.equal(client.isReady(), false);
});

test("query during reload waits instead of failing", async () => {
  let releaseReload;
  const reloadGate = new Promise((resolve) => {
    releaseReload = resolve;
  });
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "opfs-sahpool", needsBuffer: false, meta: {} };
    if (msg.type === "reload") {
      await reloadGate;
      return { backend: "opfs-sahpool", meta: { excel_sha256: "new" } };
    }
    if (msg.type === "query") return [];
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  const reloading = client.reload(new ArrayBuffer(2));
  const searching = client.search("beras");
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(
    worker.calls.map((c) => c.type),
    ["init", "reload"],
    "no query may reach the worker while reload is in flight",
  );

  releaseReload!();
  await Promise.all([reloading, searching]);
  const types = worker.calls.map((c) => c.type);
  assert.equal(types[1], "reload");
  assert.equal(types.filter((t) => t === "query").length, 2);
  assert.ok(types.lastIndexOf("reload") < types.indexOf("query"));
});

test("failed reload keeps client ready and rejects with worker error", async () => {
  const worker = makeMockWorker(async (msg) => {
    if (msg.type === "init") return { backend: "opfs-sahpool", needsBuffer: false, meta: {} };
    if (msg.type === "reload") throw new Error("buffer korup");
    if (msg.type === "query") return [{ key: "excel_sha256", value: "old" }];
    throw new Error(`unexpected ${msg.type}`);
  });
  const client = createDbClient({ workerFactory: () => worker });
  await client.init();

  await assert.rejects(client.reload(new ArrayBuffer(2)), /buffer korup/);
  assert.equal(client.isReady(), true);
  assert.deepEqual(await client.getMeta(), { excel_sha256: "old" });
});
