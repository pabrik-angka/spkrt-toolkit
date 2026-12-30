import { Badge } from "@/components/ui/badge"

/** Jumlah temuan berlabel teks; nol tidak ditampilkan. */
export function FindingBadges({ error, warning }: { error: number; warning: number }) {
  if (error === 0 && warning === 0) return null
  return (
    <span data-role="finding-badges" className="flex flex-wrap items-center gap-1">
      {error > 0 ? <Badge variant="destructive">{`${error} error`}</Badge> : null}
      {warning > 0 ? <Badge variant="warning">{`${warning} peringatan`}</Badge> : null}
    </span>
  )
}
