import assert from "node:assert/strict";
import test from "node:test";
import { DARK_THEME, LIGHT_THEME, STORAGE_KEY, applyTheme, initThemeController } from "../js/theme.js";
import { resolveTheme } from "../src/lib/theme.ts";

test("resolveTheme mengikuti tersimpan bila sah dan jatuh ke preferensi perangkat bila rusak/kosong", () => {
  assert.equal(resolveTheme({ stored: "corporate", prefersDark: true }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "sunset", prefersDark: false }), DARK_THEME);
  assert.equal(resolveTheme({ stored: "synthwave", prefersDark: true }), DARK_THEME);
  assert.equal(resolveTheme({ stored: null, prefersDark: false }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "", prefersDark: true }), DARK_THEME);
});

test("applyTheme memperbarui data-theme, meta color-scheme, dan meta theme-color", () => {
  const attrs = new Map();
  const makeMeta = (init) => ({
    attrs: new Map(Object.entries(init)),
    getAttribute(k) { return this.attrs.get(k); },
    setAttribute(k, v) { this.attrs.set(k, v); },
  });
  const scheme = makeMeta({ content: "light" });
  const themeColor = makeMeta({ content: "#ffffff" });
  const doc = {
    documentElement: { dataset: {}, setAttribute: (k, v) => attrs.set(k, v) },
    querySelector: (sel) => (sel.includes("color-scheme") ? scheme : sel.includes("theme-color") ? themeColor : null),
  };
  applyTheme(doc, DARK_THEME);
  assert.equal(doc.documentElement.dataset.theme, "sunset");
  assert.equal(scheme.getAttribute("content"), "dark");
  assert.notEqual(themeColor.getAttribute("content"), "#ffffff");
  applyTheme(doc, LIGHT_THEME);
  assert.equal(doc.documentElement.dataset.theme, "corporate");
  assert.equal(scheme.getAttribute("content"), "light");
  assert.equal(themeColor.getAttribute("content"), "#ffffff");
});

test("initThemeController menangani storage terblokir dan toggle checkbox", () => {
  const listeners = new Map();
  const checkbox = {
    checked: false,
    addEventListener: (ev, fn) => listeners.set(ev, fn),
    removeEventListener: (ev) => listeners.delete(ev),
  };
  const scheme = { setAttribute() {} };
  const doc = { documentElement: { dataset: {} }, querySelector: () => scheme };
  const brokenStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  const ctrl = initThemeController({
    doc,
    win: { matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) },
    storage: brokenStorage,
    checkbox,
  });
  assert.equal(ctrl.getTheme(), DARK_THEME);
  assert.equal(checkbox.checked, true);
  checkbox.checked = false;
  listeners.get("change")();
  assert.equal(ctrl.getTheme(), LIGHT_THEME);
  ctrl.destroy();
  assert.equal(STORAGE_KEY, "spkrt-theme");
});
