// Tes src/features/lembar/data/transfer.ts (T-038): salin teks dan unduh teks untuk jalur gagal simpan (D-055 butir 4).
// downloadText di browser dibuktikan lewat cek U8b di tests/browser/lembar_scenario.mjs; di sini hanya
// perilaku yang bisa diuji tanpa DOM nyata (dokumen tiruan).
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyText, downloadText } from "../src/features/lembar/data/transfer.ts";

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
