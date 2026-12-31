// Tes src/features/lembar/data/transfer.ts (T-038): salin teks dan unduh teks untuk jalur gagal simpan (D-055 butir 4).
// downloadText di browser dibuktikan lewat cek U8b di tests/browser/lembar_scenario.mjs; di sini hanya
// perilaku yang bisa diuji tanpa DOM nyata (dokumen tiruan).
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyText, downloadText } from "../src/features/lembar/data/transfer.ts";
import { createBlRow } from "../src/features/lembar/domain/bl-model.ts";
import {
  buildExport,
  createMemoryBackend,
  createRt,
  createRtStore,
  ImportError,
} from "../src/features/lembar/data/rt-store.ts";

test("teks cadangan yang disalin pulang-pergi mempertahankan lk dan bl; versi 3 ditolak", async () => {
  const now = () => new Date("2027-01-15T08:00:00.000Z");
  const rt = {
    ...createRt({ tahun: 2027, triwulan: 1, nomorRt: "1", now }),
    bl: { "1-1": { bulan: 1 as const, lembar: 1, diubah: "", rows: [{ ...createBlRow(), harga: 3000 }] } },
    lk: {
      hari: {
        3: [
          { kode: "0111001001", nama: "Beras", namaKual: "Medium", jumlah: 0.5, satuan: "kg", nilai: 8000, cara: 2 as const, pasar: null },
        ],
      },
      konversi: { "0111001001|kg": 1 },
      pasar: {},
    },
  };
  const written: string[] = [];
  const nav = { clipboard: { writeText: async (text: string) => written.push(text) } };
  assert.equal(await copyText(buildExport([rt], now), nav), true);
  assert.equal(JSON.parse(written[0]).versi, 2);

  const store = createRtStore(createMemoryBackend(), { now });
  await store.importAll(written[0]);
  const stored = (await store.get("2027-T1-01"))!;
  assert.deepEqual(stored.lk, rt.lk);
  assert.deepEqual(stored.bl, rt.bl);

  const v3 = JSON.stringify({ ...JSON.parse(written[0]), versi: 3 });
  await assert.rejects(store.importAll(v3), ImportError);
});

test("copyText: clipboard menerima menghasilkan true dan menulis teks persis", async () => {
  const written: string[] = [];
  const nav = { clipboard: { writeText: async (text: string) => written.push(text) } };
  assert.equal(await copyText("isi {}", nav), true);
  assert.deepEqual(written, ["isi {}"]);
});

test("copyText: clipboard menolak menghasilkan false tanpa melempar", async () => {
  const nav = {
    clipboard: {
      writeText: async () => {
        throw new DOMException("ditolak", "NotAllowedError");
      },
    },
  };
  assert.equal(await copyText("x", nav), false);
});

test("copyText: navigator tanpa clipboard (atau tanpa navigator) menghasilkan false", async () => {
  assert.equal(await copyText("x", {}), false);
  assert.equal(await copyText("x", { clipboard: {} }), false);
  assert.equal(await copyText("x", undefined), await copyText("x", globalThis.navigator));
  assert.equal(await copyText("x", null), false);
});

test("downloadText: membuat tautan unduh sementara bernama berkas, mengkliknya, lalu membuangnya", () => {
  const events: unknown[][] = [];
  const link = {
    hidden: false,
    download: "",
    href: "",
    click() {
      events.push(["click", this.download, typeof this.href]);
    },
    remove() {
      events.push(["remove"]);
    },
  };
  const doc = {
    createElement: (tag: string) => {
      events.push(["create", tag]);
      return link;
    },
    body: { append: (node: unknown) => events.push(["append", node === link]) },
  };
  downloadText("rt.json", '{"a":1}', doc as unknown as Document);
  assert.deepEqual(events.map((e) => e[0]), ["create", "append", "click", "remove"]);
  assert.equal(events[0][1], "a");
  assert.equal(events[1][1], true);
  assert.deepEqual(events[2].slice(1), ["rt.json", "string"]);
  assert.match(link.href, /^blob:/);
});
