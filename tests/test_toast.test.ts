import assert from "node:assert/strict";
import test from "node:test";
import { showToast } from "../js/toast.js";
import { toastSpec } from "../src/lib/toast-spec.ts";

type FakeNode = {
  tagName: string;
  className: string;
  dataset: Record<string, string>;
  textContent: string;
  parentNode: FakeNode | null;
  children: FakeNode[];
  setAttribute(k: string, v: unknown): void;
  getAttribute(k: string): string | null;
  append(...nodes: FakeNode[]): void;
  replaceChildren(...nodes: FakeNode[]): void;
  remove(): void;
};

function makeFakeDoc() {
  function makeNode(tag: string): FakeNode {
    const attrs = new Map<string, string>();
    const children: FakeNode[] = [];
    const node: FakeNode = {
      tagName: tag.toUpperCase(),
      className: "",
      dataset: {},
      textContent: "",
      parentNode: null,
      children,
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.get(k) ?? null;
      },
      append(...nodes) {
        for (const child of nodes) {
          child.parentNode = node;
          children.push(child);
        }
      },
      replaceChildren(...nodes) {
        for (const old of children) old.parentNode = null;
        children.length = 0;
        node.append(...nodes);
      },
      remove() {
        if (!node.parentNode) return;
        const idx = node.parentNode.children.indexOf(node);
        if (idx >= 0) node.parentNode.children.splice(idx, 1);
        node.parentNode = null;
      },
    };
    return node;
  }

  const body = makeNode("body");
  const findByRole = (root: FakeNode, role: string) => {
    const out: FakeNode[] = [];
    const walk = (n: FakeNode) => {
      if (n.dataset?.role === role) out.push(n);
      for (const c of n.children) walk(c);
    };
    walk(root);
    return out;
  };
  const doc = {
    body,
    createElement: (tag: string) => makeNode(tag),
    querySelector: (sel: string) => {
      const m = /^\[data-role="([^"]+)"\]$/.exec(sel);
      return m ? findByRole(body, m[1])[0] ?? null : null;
    },
    querySelectorAll: (sel: string) => {
      const m = /^\[data-role="([^"]+)"\]$/.exec(sel);
      return m ? findByRole(body, m[1]) : [];
    },
  };
  return { doc, body, findByRole };
}

test("toastSpec memetakan hasil cek database ke teks dan varian alert DaisyUI", () => {
  assert.deepEqual(toastSpec({ state: "ready", updated: false }), {
    text: "Database sudah terbaru.",
    variant: "alert-success",
  });
  assert.deepEqual(toastSpec({ state: "ready", updated: true }), {
    text: "Database diperbarui.",
    variant: "alert-success",
  });
  assert.equal(toastSpec({ state: "offline-fallback" }).variant, "alert-warning");
  assert.equal(toastSpec({ state: "offline-fallback" }).text, "Offline: tidak bisa memeriksa pembaruan.");
  assert.equal(toastSpec({ state: "version-mismatch" }).variant, "alert-warning");
  assert.equal(toastSpec({ state: "version-mismatch" }).text, "Versi database belum cocok; muat ulang nanti.");
  assert.deepEqual(toastSpec({ state: "error", error: "x" }), {
    text: "Pembaruan gagal: x",
    variant: "alert-error",
  });
});

test("showToast menampilkan satu toast atas-tengah dengan data-role app-toast dan hilang setelah jeda", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { doc, body } = makeFakeDoc();

  showToast(doc as unknown as Document, { text: "Pertama", variant: "alert-warning" });
  const toasts1 = doc.querySelectorAll('[data-role="app-toast"]');
  assert.equal(toasts1.length, 1);
  assert.equal(toasts1[0].getAttribute("role"), "status");
  assert.equal(toasts1[0].textContent, "Pertama");
  assert.match(toasts1[0].className, /\balert\b/);
  assert.match(toasts1[0].className, /\balert-warning\b/);
  assert.match(toasts1[0].parentNode!.className, /\btoast\b/);
  assert.match(toasts1[0].parentNode!.className, /\btoast-top\b/);
  assert.match(toasts1[0].parentNode!.className, /\btoast-center\b/);
  assert.match(toasts1[0].parentNode!.className, /\bz-50\b/);

  // Toast baru menggantikan toast lama dan timer lama tidak menghapus toast baru lebih awal.
  t.mock.timers.tick(1500);
  showToast(doc as unknown as Document, { text: "Kedua", variant: "alert-success" });
  const toasts2 = doc.querySelectorAll('[data-role="app-toast"]');
  assert.equal(toasts2.length, 1);
  assert.equal(toasts2[0].textContent, "Kedua");

  t.mock.timers.tick(600);
  assert.equal(doc.querySelectorAll('[data-role="app-toast"]').length, 1);

  t.mock.timers.tick(1400);
  assert.equal(doc.querySelectorAll('[data-role="app-toast"]').length, 0);
  assert.equal(body.children.length, 0);
});
