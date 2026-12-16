// Pengelola tema aplikasi (T-025, D-041): corporate (terang) dan sunset (gelap).
export const STORAGE_KEY = "spkrt-theme";
export const LIGHT_THEME = "corporate";
export const DARK_THEME = "sunset";

const THEME_COLORS = {
  [LIGHT_THEME]: "#ffffff",
  [DARK_THEME]: "#121c22",
};

/** Memilih tema valid dari nilai tersimpan atau preferensi gelap perangkat. */
export function resolveTheme({ stored = null, prefersDark = false } = {}) {
  if (stored === LIGHT_THEME || stored === DARK_THEME) return stored;
  return prefersDark ? DARK_THEME : LIGHT_THEME;
}

/** Menerapkan tema aktif ke elemen root dan metadata warna dokumen. */
export function applyTheme(doc, theme) {
  const active = theme === DARK_THEME ? DARK_THEME : LIGHT_THEME;
  if (doc?.documentElement?.dataset) {
    doc.documentElement.dataset.theme = active;
  }
  const scheme = doc?.querySelector?.('meta[name="color-scheme"]');
  scheme?.setAttribute?.("content", active === DARK_THEME ? "dark" : "light");
  const themeColor = doc?.querySelector?.('meta[name="theme-color"]');
  themeColor?.setAttribute?.("content", THEME_COLORS[active]);
}

function readStored(storage) {
  try {
    return storage?.getItem?.(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStored(storage, value) {
  try {
    storage?.setItem?.(STORAGE_KEY, value);
  } catch {
    // Abaikan bila localStorage diblokir atau penuh.
  }
}

/** Menginisialisasi kontrol tema di header serta menyinkronkan preferensi dan storage. */
export function initThemeController({
  doc = typeof document !== "undefined" ? document : null,
  win = typeof window !== "undefined" ? window : null,
  storage = null,
  checkbox = null,
} = {}) {
  const media = win?.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  const stored = readStored(storage);
  let hasExplicitChoice = stored === LIGHT_THEME || stored === DARK_THEME;
  let current = resolveTheme({ stored, prefersDark: Boolean(media?.matches) });

  const sync = (theme) => {
    current = theme;
    applyTheme(doc, theme);
    if (checkbox) checkbox.checked = theme === DARK_THEME;
  };

  sync(current);

  const onCheckboxChange = () => {
    const next = checkbox?.checked ? DARK_THEME : LIGHT_THEME;
    hasExplicitChoice = true;
    sync(next);
    writeStored(storage, next);
  };

  const onMediaChange = (event) => {
    if (hasExplicitChoice) return;
    sync(resolveTheme({ stored: null, prefersDark: Boolean(event?.matches) }));
  };

  checkbox?.addEventListener?.("change", onCheckboxChange);
  media?.addEventListener?.("change", onMediaChange);

  return {
    getTheme: () => current,
    destroy() {
      checkbox?.removeEventListener?.("change", onCheckboxChange);
      media?.removeEventListener?.("change", onMediaChange);
    },
  };
}
