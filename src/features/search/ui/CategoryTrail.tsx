import { Fragment, useEffect, useRef, useState } from "react"
import { SearchIcon } from "lucide-react"
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface CategoryTrailProps {
  trail: { kode: string; nama?: unknown }[]
  onSelect: (kode: string | null) => void
}

const ROOT_LABEL = "Semua kelompok"

/** Jejak kategori satu baris (D-085). Pasang dengan `key` kode aktif agar bentang dan gulir ter-reset. */
export function CategoryTrail({ trail, onSelect }: CategoryTrailProps) {
  const [expanded, setExpanded] = useState(false)
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    // Dipanggil sekali saat diamati, lalu tiap lebar daftar berubah (mis. layar diputar).
    const observer = new ResizeObserver(() => {
      list.scrollLeft = list.scrollWidth
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [])

  return (
    <Breadcrumb data-role="breadcrumbs" aria-label="Jejak kategori" className="py-1">
      <BreadcrumbList ref={listRef} className="flex-nowrap gap-0.5 overflow-x-auto">
        <BreadcrumbItem className="shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-role="crumb-root"
            aria-label={ROOT_LABEL}
            title={ROOT_LABEL}
            onClick={() => onSelect(null)}
          >
            <SearchIcon aria-hidden="true" />
          </Button>
        </BreadcrumbItem>
        {trail.map((crumb, idx) => {
          const label = `${crumb.kode} ${String(crumb.nama ?? "")}`
          return (
            <Fragment key={crumb.kode}>
              <BreadcrumbSeparator />
              {idx < trail.length - 1 ? (
                <BreadcrumbItem className="shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    data-role="crumb"
                    aria-label={label}
                    title={label}
                    className="min-w-11 font-mono tabular-nums"
                    onClick={() => onSelect(crumb.kode)}
                  >
                    {crumb.kode}
                  </Button>
                </BreadcrumbItem>
              ) : (
                // Saat dibentangkan item mengikuti lebar teks agar nama utuh bisa digulir.
                <BreadcrumbItem className={cn("min-w-36", expanded ? "shrink-0" : "flex-1")}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    data-role="crumb-current"
                    aria-current="page"
                    aria-expanded={expanded}
                    className="w-full min-w-0 justify-start font-mono tabular-nums"
                    onClick={() => setExpanded((v) => !v)}
                  >
                    <span className={cn("text-foreground", expanded ? "whitespace-nowrap" : "truncate")}>
                      {label}
                    </span>
                  </Button>
                </BreadcrumbItem>
              )}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
