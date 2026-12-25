import assert from "node:assert/strict";
import test from "node:test";
import {
  DARK_THEME,
  LIGHT_THEME,
  STORAGE_KEY,
  THEME_COLORS,
  applyTheme,
  hasExplicitTheme,
  readStoredTheme,
  resolveTheme,
  writeStoredTheme,
} from "../src/lib/theme.ts";

test("resolveTheme membaca nilai baru dan simpanan lama corporate/sunset serta jatuh ke preferensi perangkat", () => {
  assert.equal(resolveTheme({ stored: "light", prefersDark: true }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "dark", prefersDark: false }), DARK_THEME);
  assert.equal(resolveTheme({ stored: "corporate", prefersDark: true }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "sunset", prefersDark: false }), DARK_THEME);
  assert.equal(resolveTheme({ stored: "synthwave", prefersDark: true }), DARK_THEME);
  assert.equal(resolveTheme({ stored: null, prefersDark: false }), LIGHT_THEME);
  assert.equal(resolveTheme({ stored: "", prefersDark: true }), DARK_THEME);
});

test("hasExplicitTheme hanya true untuk nilai tema baru atau lama yang sah", () => {
  assert.equal(hasExplicitTheme("light"), true);
  assert.equal(hasExplicitTheme("dark"), true);
  assert.equal(hasExplicitTheme("corporate"), true);
  assert.equal(hasExplicitTheme("sunset"), true);
  assert.equal(hasExplicitTheme("synthwave"), false);
  assert.equal(hasExplicitTheme(null), false);
});

test("applyTheme memasang class dark dan memperbarui meta color-scheme serta meta theme-color", () => {
  const classes = new Set<string>();
  const makeMeta = (init: Record<string, string>) => ({
    attrs: new Map(Object.entries(init)),
    getAttribute(k: string) {
      return this.attrs.get(k);
    },
    setAttribute(k: string, v: string) {
      this.attrs.set(k, v);
    },
  });
  const scheme = makeMeta({ content: "light" });
  const themeColor = makeMeta({ content: "#ffffff" });
  const doc = {
    documentElement: {
      classList: {
        toggle(token: string, force?: boolean) {
          if (force === undefined) {
            if (classes.has(token)) classes.delete(token);
            else classes.add(token);
          } else if (force) {
            classes.add(token);
          } else {
            classes.delete(token);
          }
          return classes.has(token);
        },
      },
    },
    querySelector: (sel: string) =>
      sel.includes("color-scheme") ? scheme : sel.includes("theme-color") ? themeColor : null,
  };

  applyTheme(doc, DARK_THEME);
  assert.equal(classes.has("dark"), true);
  assert.equal(scheme.getAttribute("content"), "dark");
  assert.equal(themeColor.getAttribute("content"), THEME_COLORS.dark);

  applyTheme(doc, LIGHT_THEME);
  assert.equal(classes.has("dark"), false);
  assert.equal(scheme.getAttribute("content"), "light");
  assert.equal(themeColor.getAttribute("content"), THEME_COLORS.light);
});

test("readStoredTheme dan writeStoredTheme aman saat storage terblokir", () => {
  const brokenStorage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(readStoredTheme(brokenStorage), null);
  assert.doesNotThrow(() => writeStoredTheme(brokenStorage, DARK_THEME));
  assert.equal(STORAGE_KEY, "spkrt-theme");
});
