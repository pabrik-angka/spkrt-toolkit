import { cn } from "@/lib/utils"
import type { CommodityCard } from "../domain/types"
import { PageLines } from "./ResultList"

export function HierarchyList({
  nodes,
  onSelect,
}: {
  nodes: CommodityCard[]
  onSelect: (kode: string) => void
}) {
  return (
    <ul className="divide-y divide-border">
      {nodes.map((card) => {
        const kode = String(card.kode ?? "")
        const nama = String(card.nama ?? "")
        const isGroup = card.level === "KELOMPOK"
        return (
          <li key={kode}>
            <button
              type="button"
              data-role="hierarchy-row"
              data-kode={kode}
              onClick={() => onSelect(kode)}
              className="flex min-h-11 w-full cursor-pointer items-start gap-3 px-2 py-2.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
            >
              <span
                data-role="row-code"
                className={cn(
                  "shrink-0 font-mono tabular-nums text-primary",
                  isGroup ? "w-10 pt-0.5 text-2xl font-light leading-none" : "w-12 text-base font-medium leading-snug",
                )}
              >
                {kode}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-sm font-medium text-foreground break-words">{nama}</span>
                <PageLines lk={card.lk} s={card.s} />
              </div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
