export type BadgeVariant = "success" | "warning" | "secondary" | "outline";

const BADGE_VIEW = Object.freeze({
  exact: { variant: "success" as const, text: "Pasti" },
  fallback_kelas: { variant: "warning" as const, text: "Rentang Kelas" },
  derived: { variant: "secondary" as const, text: "Rentang Kategori" },
  none: { variant: "outline" as const, text: "Tidak tercetak" },
});

/**
 * Memetakan PageBadge (dari formatPageBadge) ke varian shadcn/ui Badge dan teks terlihat (D-020 butir 7).
 * Untuk `none`, detail dikosongkan agar tidak menduplikasi teks badge "Tidak tercetak".
 */
export function badgeView(pageBadge: { badge?: string; label?: string } | null | undefined): {
  variant: BadgeVariant;
  text: string;
  detail: string;
} {
  const key = pageBadge?.badge;
  const spec = Object.hasOwn(BADGE_VIEW, key as PropertyKey)
    ? BADGE_VIEW[key as keyof typeof BADGE_VIEW]
    : BADGE_VIEW.none;
  return {
    variant: spec.variant,
    text: spec.text,
    detail: key === "none" ? "" : String(pageBadge?.label ?? ""),
  };
}