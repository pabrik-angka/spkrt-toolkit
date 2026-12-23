const BADGE_VIEW = Object.freeze({
  exact: { className: "badge-success", text: "Pasti" },
  fallback_kelas: { className: "badge-warning", text: "Rentang Kelas" },
  derived: { className: "badge-ghost", text: "Rentang Kategori" },
  none: { className: "badge-ghost", text: "Tidak tercetak" },
});

/**
 * Memetakan PageBadge (dari formatPageBadge) ke kelas DaisyUI dan teks terlihat (D-020 butir 7).
 * Untuk `none`, detail dikosongkan agar tidak menduplikasi teks badge "Tidak tercetak".
 */
export function badgeView(pageBadge: { badge?: string; label?: string } | null | undefined) {
  const key = pageBadge?.badge;
  const spec = Object.hasOwn(BADGE_VIEW, key as PropertyKey) ? BADGE_VIEW[key as keyof typeof BADGE_VIEW] : BADGE_VIEW.none;
  return {
    className: spec.className,
    text: spec.text,
    detail: key === "none" ? "" : String(pageBadge?.label ?? ""),
  };
}