export const STORAGE_KEY = "spkrt-theme";
export const LIGHT_THEME = "light" as const;
export const DARK_THEME = "dark" as const;

export type ThemeMode = typeof LIGHT_THEME | typeof DARK_THEME;

export const THEME_COLORS: Record<ThemeMode, string> = {
  light: "#ffffff",
  dark: "#070a0e",
};

export interface ThemeDocLike {
  documentElement?: {
    classList?: { toggle(token: string, force?: boolean): boolean | void };
    removeAttribute?: (name: string) => void;
  } | null;
  querySelector?: (selector: string) => { setAttribute(name: string, value: string): void } | null;
}

export interface ThemeStorageLike {
  getItem?(key: string): string | null;
  setItem?(key: string, value: string): void;
}

/** Memilih mode terang/gelap dari simpanan (termasuk nilai lama corporate/sunset) atau preferensi perangkat. */
export function resolveTheme(
  { stored = null, prefersDark = false }: { stored?: string | null; prefersDark?: boolean } = {},
): ThemeMode {
  if (stored === DARK_THEME || stored === "sunset") return DARK_THEME;
  if (stored === LIGHT_THEME || stored === "corporate") return LIGHT_THEME;
  return prefersDark ? DARK_THEME : LIGHT_THEME;
}

/** Menentukan apakah simpanan memuat pilihan tema eksplisit yang sah. */
export function hasExplicitTheme(stored: string | null | undefined): boolean {
  return stored === LIGHT_THEME || stored === DARK_THEME || stored === "corporate" || stored === "sunset";
}

/** Membaca tema tersimpan secara aman saat storage diblokir. */
export function readStoredTheme(storage: ThemeStorageLike | null | undefined): string | null {
  try {
    return storage?.getItem?.(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Menyimpan pilihan tema secara aman saat storage diblokir atau penuh. */
export function writeStoredTheme(storage: ThemeStorageLike | null | undefined, theme: ThemeMode): void {
  try {
    storage?.setItem?.(STORAGE_KEY, theme);
  } catch {
    // Abaikan bila localStorage diblokir atau penuh.
  }
}

/** Menerapkan class `.dark` pada `<html>` serta memperbarui meta `color-scheme` dan `theme-color`. */
export function applyTheme(doc: ThemeDocLike | null | undefined, theme: ThemeMode): ThemeMode {
  const active: ThemeMode = theme === DARK_THEME ? DARK_THEME : LIGHT_THEME;
  doc?.documentElement?.classList?.toggle?.("dark", active === DARK_THEME);
  const scheme = doc?.querySelector?.('meta[name="color-scheme"]');
  scheme?.setAttribute?.("content", active === DARK_THEME ? "dark" : "light");
  const themeColor = doc?.querySelector?.('meta[name="theme-color"]');
  themeColor?.setAttribute?.("content", THEME_COLORS[active]);
  return active;
}
