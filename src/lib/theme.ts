export const LIGHT_THEME = "corporate";
export const DARK_THEME = "sunset";

/** Memilih tema valid dari nilai tersimpan atau preferensi gelap perangkat. */
export function resolveTheme({ stored = null, prefersDark = false }: { stored?: string | null; prefersDark?: boolean } = {}) {
  if (stored === LIGHT_THEME || stored === DARK_THEME) return stored;
  return prefersDark ? DARK_THEME : LIGHT_THEME;
}