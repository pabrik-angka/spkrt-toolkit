import assert from "node:assert/strict";
import test from "node:test";
import { buildKode } from "../src/lib/kode.ts";
import { buildResultItems, rankKomoditas, rankKualitas } from "../src/features/search/domain/rank.ts";

type Item = ReturnType<typeof buildResultItems>["items"][number];
type KualItem = Extract<Item, { type: "kualitas" }>;
type KomItem = Extract<Item, { type: "komoditas" }>;

const PAGES = {
  hal_lk_min: null,
  hal_lk_max: null,
  method_lk: "none",
  hal_s_min: null,
  hal_s_max: null,
  method_s: "none",
};

const kual = (komoditasId: number, kodeKom: string, nama: string, kualitasId: number, kodeKual: string, namaKual: string) => ({
  komoditas_id: komoditasId,
  kode_kom: kodeKom,
  nama,
  ...PAGES,
  kualitas_id: kualitasId,
  kode_kual: kodeKual,
  nama_kual: namaKual,
});
const kom = (id: number, kodeKom: string, nama: string) => ({ id, kode_kom: kodeKom, nama, ...PAGES });
const kodes = (rows: ReadonlyArray<{ kode_kom: string; kode_kual: string }>) => rows.map((r) => buildKode(r.kode_kom, r.kode_kual));
const komKodes = (rows: ReadonlyArray<{ kode_kom: string }>) => rows.map((r) => r.kode_kom);
const reversed = <T>(rows: T[]) => [...rows].reverse();

// ---------------------------------------------------------------- rankKualitas

test("rankKualitas: lebih banyak token di nama kualitas lebih dulu", () => {
  const rows = [
    kual(1, "0117171", "TEMPE", 11, "17", "MURNI MALANG"),
    kual(1, "0117171", "TEMPE", 12, "28", "TEMPE MURNI"),
  ];
  assert.deepEqual(kodes(rankKualitas(rows, "tempe murni")), ["0117171028", "0117171017"]);
  assert.deepEqual(kodes(rankKualitas(reversed(rows), "tempe murni")), ["0117171028", "0117171017"]);
});

test("rankKualitas: kata utuh, nama kualitas ringkas, lalu kode (data tetap kata kunci tempe)", () => {
  const rows = [
    kual(1, "0864052", "STEMPEL", 1, "3", "STEMPEL TANGGAL"),
    kual(2, "0321019", "PASIR", 2, "35", "TEMPEL"),
    kual(3, "0117171", "TEMPE", 3, "28", "TEMPE MURNI"),
    kual(4, "0119105", "KERUPUK (SIAP MAKAN)", 4, "14", "TEMPE"),
    kual(5, "0111014", "KERIPIK (MENTAH)", 5, "5", "TEMPE"),
  ];
  const expected = ["0111014005", "0119105014", "0117171028", "0321019035", "0864052003"];
  assert.deepEqual(kodes(rankKualitas(rows, "tempe")), expected);
  assert.deepEqual(kodes(rankKualitas(reversed(rows), "tempe")), expected);
});

test("rankKualitas: huruf besar dan spasi ganda tidak mengubah urutan", () => {
  const rows = [
    kual(1, "0117171", "TEMPE", 11, "17", "MURNI MALANG"),
    kual(1, "0117171", "TEMPE", 12, "28", "TEMPE MURNI"),
    kual(2, "0119105", "KERUPUK", 13, "14", "TEMPE"),
  ];
  assert.deepEqual(
    kodes(rankKualitas(rows, "Tempe  MURNI")),
    kodes(rankKualitas(rows, "tempe murni")),
  );
});

test("rankKualitas: masukan tidak diubah dan hasil adalah larik baru", () => {
  const rows = [
    kual(1, "0117171", "TEMPE", 11, "17", "MURNI MALANG"),
    kual(1, "0117171", "TEMPE", 12, "28", "TEMPE MURNI"),
  ];
  const snapshot = structuredClone(rows);
  const out = rankKualitas(rows, "tempe murni");
  assert.deepEqual(rows, snapshot);
  assert.notEqual(out, rows);
});

test("rankKualitas: seri penuh diputus oleh kualitas_id sehingga stabil terhadap masukan diacak", () => {
  // Kode 10 digit sama, nama berbeda tetapi sama panjang: hanya kualitas_id yang membedakan.
  const a = kual(1, "0117171", "TEMPE", 40, "28", "TEMPE AAA");
  const b = kual(1, "0117171", "TEMPE", 41, "28", "TEMPE BBB");
  const c = kual(1, "0117171", "TEMPE", 42, "28", "TEMPE CCC");
  const ids = (rows: ReadonlyArray<{ kualitas_id: number }>) => rows.map((r) => r.kualitas_id);
  assert.deepEqual(ids(rankKualitas([c, a, b], "tempe")), [40, 41, 42]);
  assert.deepEqual(ids(rankKualitas([b, c, a], "tempe")), [40, 41, 42]);
  assert.deepEqual(ids(rankKualitas([a, b, c], "tempe")), [40, 41, 42]);
});

// ---------------------------------------------------------------- rankKomoditas

test("rankKomoditas: kata utuh, nama ringkas, lalu kode (data tetap kata kunci tempe)", () => {
  const rows = [
    kom(1, "0117185", "TEMPE KORO / BENGUK"),
    kom(2, "0411063", "LAMPU TEMPEL"),
    kom(3, "0117171", "TEMPE"),
    kom(4, "0117181", "TEMPE GEMBUS"),
  ];
  const expected = ["0117171", "0117181", "0117185", "0411063"];
  assert.deepEqual(komKodes(rankKomoditas(rows, "tempe")), expected);
  assert.deepEqual(komKodes(rankKomoditas(reversed(rows), "tempe")), expected);
  assert.deepEqual(komKodes(rankKomoditas(rows, "  TEMPE ")), expected);
});

test("rankKomoditas: masukan tidak diubah dan hasil adalah larik baru", () => {
  const rows = [kom(1, "0117185", "TEMPE KORO"), kom(3, "0117171", "TEMPE")];
  const snapshot = structuredClone(rows);
  const out = rankKomoditas(rows, "tempe");
  assert.deepEqual(rows, snapshot);
  assert.notEqual(out, rows);
});

// ---------------------------------------------------------------- buildResultItems

function sample() {
  return {
    kualitas: [
      kual(1, "0117171", "TEMPE", 10, "28", "TEMPE MURNI"),
      kual(2, "0119105", "KERUPUK (SIAP MAKAN)", 20, "14", "TEMPE"),
      kual(3, "0111014", "KERIPIK (MENTAH)", 30, "5", "TEMPE"),
    ],
    komoditas: [kom(1, "0117171", "TEMPE"), kom(4, "0117181", "TEMPE GEMBUS")],
  };
}

test("buildResultItems: semua kualitas di atas semua komoditas, lalu dipotong resultLimit", () => {
  const cut = buildResultItems(sample(), "tempe", { resultLimit: 4 });
  assert.deepEqual(
    cut.items.map((i) => i.type),
    ["kualitas", "kualitas", "kualitas", "komoditas"],
  );
  assert.equal(cut.truncated, true);
  assert.deepEqual(
    cut.items.slice(0, 3).map((i) => (i as KualItem).kodeLengkap),
    ["0111014005", "0119105014", "0117171028"],
  );
  assert.equal(cut.items[3].kode_kom, "0117171");

  const full = buildResultItems(sample(), "tempe", { resultLimit: 10 });
  assert.equal(full.items.length, 5);
  assert.equal(full.truncated, false);
  assert.deepEqual(
    full.items.map((i) => i.type),
    ["kualitas", "kualitas", "kualitas", "komoditas", "komoditas"],
  );
});

test("buildResultItems: batas bawaan 500 tampil", () => {
  const many = {
    kualitas: [],
    komoditas: Array.from({ length: 600 }, (_, i) => kom(i + 1, String(1000000 + i), `TEMPE ${i}`)),
  };
  const out = buildResultItems(many, "tempe");
  assert.equal(out.items.length, 500);
  assert.equal(out.truncated, true);

  const exactly = {
    kualitas: [],
    komoditas: Array.from({ length: 500 }, (_, i) => kom(i + 1, String(1000000 + i), `TEMPE ${i}`)),
  };
  assert.equal(buildResultItems(exactly, "tempe").truncated, false);
});

test("buildResultItems: fetchLimit tercapai berarti terpotong walau item <= resultLimit", () => {
  const found = {
    kualitas: [
      kual(1, "0117171", "TEMPE", 10, "28", "TEMPE MURNI"),
      kual(2, "0119105", "KERUPUK", 20, "14", "TEMPE"),
      kual(3, "0111014", "KERIPIK", 30, "5", "TEMPE"),
    ],
    komoditas: [],
  };
  const hit = buildResultItems(found, "tempe", { resultLimit: 10, fetchLimit: 3 });
  assert.equal(hit.items.length, 3);
  assert.equal(hit.truncated, true);

  const below = buildResultItems(found, "tempe", { resultLimit: 10, fetchLimit: 4 });
  assert.equal(below.truncated, false);

  const komHit = buildResultItems(
    { kualitas: [], komoditas: [kom(1, "0117171", "TEMPE"), kom(2, "0117181", "TEMPE GEMBUS")] },
    "tempe",
    { resultLimit: 10, fetchLimit: 2 },
  );
  assert.equal(komHit.truncated, true);
});

test("buildResultItems: item komoditas membawa matchedKualitas sesuai urutan peringkat", () => {
  const found = {
    kualitas: [
      kual(1, "0117171", "TEMPE", 11, "17", "TEMPE MALANG"),
      kual(1, "0117171", "TEMPE", 12, "28", "TEMPE MURNI"),
      kual(1, "0117171", "TEMPE", 13, "30", "TEMPE"),
    ],
    komoditas: [kom(1, "0117171", "TEMPE"), kom(4, "0117181", "TEMPE GEMBUS")],
  };
  const { items } = buildResultItems(found, "tempe");
  const komItems = items.filter((i) => i.type === "komoditas");
  assert.deepEqual(komItems[0].matchedKualitas, [
    { id: 13, kode_kual: "30", nama_kual: "TEMPE" },
    { id: 11, kode_kual: "17", nama_kual: "TEMPE MALANG" },
    { id: 12, kode_kual: "28", nama_kual: "TEMPE MURNI" },
  ]);
  assert.deepEqual(komItems[1].matchedKualitas, []);
});

test("buildResultItems: matchedKualitas memakai semua kualitas hasil ambil, bukan hanya yang lolos resultLimit", () => {
  const found = {
    kualitas: [
      kual(1, "0117171", "TEMPE", 12, "28", "TEMPE MURNI"),
      kual(2, "0119105", "KERUPUK", 20, "14", "TEMPE"),
    ],
    komoditas: [kom(1, "0117171", "TEMPE")],
  };
  const cut = buildResultItems(found, "tempe", { resultLimit: 2 });
  assert.deepEqual(
    cut.items.map((i) => i.type),
    ["kualitas", "kualitas"],
  );
  const withKom = buildResultItems(found, "tempe", { resultLimit: 3 });
  assert.deepEqual((withKom.items[2] as KomItem).matchedKualitas, [{ id: 12, kode_kual: "28", nama_kual: "TEMPE MURNI" }]);
});

test("buildResultItems: bentuk item kualitas (kodeLengkap, kodeTampil, field kartu)", () => {
  const found = {
    kualitas: [{ ...kual(7, "0117171", "TEMPE", 10, "28", "TEMPE MURNI"), hal_s_min: 5, hal_s_max: 5, method_s: "exact" }],
    komoditas: [],
  };
  const [item] = buildResultItems(found, "tempe").items;
  assert.equal(item.type, "kualitas");
  assert.equal(item.id, 7, "id kartu = komoditas_id");
  assert.equal(item.kode_kom, "0117171");
  assert.equal(item.nama, "TEMPE");
  assert.equal(item.kualitas_id, 10);
  assert.equal(item.kode_kual, "28");
  assert.equal(item.nama_kual, "TEMPE MURNI");
  assert.equal(item.kodeLengkap, "0117171028");
  assert.equal(item.kodeTampil, "0117171028");
  assert.equal(item.s.label, "Hal. 5");
  assert.equal(item.lk.isEmpty, true);
});

test("buildResultItems: kode kualitas bukan angka tidak membentuk kodeLengkap", () => {
  const found = { kualitas: [kual(1, "0117171", "TEMPE", 10, "x", "TEMPE X")], komoditas: [] };
  const [item] = buildResultItems(found, "tempe").items;
  assert.equal((item as KualItem).kodeLengkap, null);
  assert.equal((item as KualItem).kodeTampil, "0117171 x");

  const [blank] = buildResultItems(
    { kualitas: [kual(1, "0117171", "TEMPE", 11, "", "TEMPE Y")], komoditas: [] },
    "tempe",
  ).items;
  assert.equal((blank as KualItem).kodeLengkap, null);
  assert.equal((blank as KualItem).kodeTampil, "0117171 -");
});

test("buildResultItems: dua baris kualitas berkode sama tetapi nama beda keduanya tampil", () => {
  const found = {
    kualitas: [
      kual(1, "0117171", "TEMPE", 10, "28", "TEMPE MURNI"),
      kual(1, "0117171", "TEMPE", 11, "28", "TEMPE ASLI"),
    ],
    komoditas: [],
  };
  const { items } = buildResultItems(found, "tempe");
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((i) => (i as KualItem).nama_kual).sort(), ["TEMPE ASLI", "TEMPE MURNI"]);
});

test("buildResultItems: item hanya data biasa tanpa DOM, masukan tidak diubah", () => {
  const found = sample();
  const snapshot = structuredClone(found);
  const { items } = buildResultItems(found, "tempe");
  assert.deepEqual(found, snapshot);
  for (const item of items) {
    assert.equal((item as { innerHTML?: unknown }).innerHTML, undefined);
    for (const value of Object.values(item)) {
      assert.ok(!(value && typeof value === "object" && "nodeType" in value));
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(items)), items);
});

test("buildResultItems: hasil kosong menghasilkan daftar kosong dan tidak terpotong", () => {
  assert.deepEqual(buildResultItems({ kualitas: [], komoditas: [] }, "zzz"), { items: [], truncated: false });
});
