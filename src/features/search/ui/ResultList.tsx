import { Fragment } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { badgeView } from "@/lib/badge"
import { formatKodeKual } from "@/lib/format"
import { cn } from "@/lib/utils"
import { highlightMatch } from "../domain/highlight"
import type { CommodityCard, KualitasResult, KomoditasResult, ResultItem } from "../domain/types"

export type PageBadge = CommodityCard["lk"]

export interface PickChoice {
  kode: string
  nama: string
  namaKual: string
  lk: PageBadge
  s: PageBadge
}

export function HighlightedText({ text, query }: { text: string; query: string }) {
  const segments = highlightMatch(text, query)
  return (
    <>
      {segments.map((seg, idx) =>
        seg.match ? (
          <strong key={idx} data-role="match" className="font-bold text-foreground">
            {seg.text}
          </strong>
        ) : (
          <Fragment key={idx}>{seg.text}</Fragment>
        ),
      )}
    </>
  )
}

function PageLine({ sideLabel, pageBadge }: { sideLabel: string; pageBadge: PageBadge }) {
  const view = badgeView(pageBadge)
  return (
    <div data-role="page-line" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span className="w-5 shrink-0 font-mono font-semibold text-foreground">{sideLabel}</span>
      <Badge data-role="badge" variant={view.variant}>
        {view.text}
      </Badge>
      {view.detail ? <span className="font-mono tabular-nums">{view.detail}</span> : null}
    </div>
  )
}

export function PageLines({ lk, s }: { lk: PageBadge; s: PageBadge }) {
  return (
    <div className="mt-0.5 flex flex-col gap-1">
      <PageLine sideLabel="LK" pageBadge={lk} />
      <PageLine sideLabel="S" pageBadge={s} />
    </div>
  )
}

export function KomoditasRow({
  card,
  query,
  showTypeLabel = false,
  onOpenDetail,
}: {
  card: CommodityCard | KomoditasResult
  query: string
  showTypeLabel?: boolean
  onOpenDetail: (card: CommodityCard) => void
}) {
  const kodeKom = String(card.kode_kom ?? "")
  const nama = String(card.nama ?? "")
  const matchedKualitas = "matchedKualitas" in card ? card.matchedKualitas : undefined
  const firstKual = matchedKualitas?.[0]
  const firstKualText = firstKual ? firstKual.nama_kual || formatKodeKual(firstKual.kode_kual) : ""

  return (
    <li>
      <button
        type="button"
        data-role="komoditas-row"
        data-kode-kom={kodeKom}
        onClick={() => onOpenDetail(card)}
        className="flex min-h-11 w-full cursor-pointer flex-col gap-1 px-2 py-2.5 text-left transition-colors hover:bg-muted/60 active:bg-muted"
      >
        {showTypeLabel ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-role="komoditas-code"
              className="font-mono text-base font-semibold tracking-wide tabular-nums text-primary"
            >
              <HighlightedText text={kodeKom} query={query} />
            </span>
            <Badge data-role="tipe-label" data-variant="warning" variant="warning">
              Komoditas
            </Badge>
          </div>
        ) : (
          <span
            data-role="komoditas-code"
            className="font-mono text-base font-semibold tracking-wide tabular-nums text-primary"
          >
            <HighlightedText text={kodeKom} query={query} />
          </span>
        )}

        <span className="text-sm font-medium text-foreground break-words">
          <HighlightedText text={nama} query={query} />
        </span>

        {matchedKualitas && matchedKualitas.length > 0 ? (
          <div data-role="kualitas-note" className="text-xs text-muted-foreground">
            Cocok di kualitas: <HighlightedText text={firstKualText} query={query} />
            {matchedKualitas.length > 1 ? ` (+${matchedKualitas.length - 1} lainnya)` : ""}
          </div>
        ) : null}

        <PageLines lk={card.lk} s={card.s} />
      </button>
    </li>
  )
}

function KualitasResultRow({
  item,
  query,
  onOpenDetail,
  onPick,
}: {
  item: KualitasResult
  query: string
  onOpenDetail: (card: CommodityCard) => void
  onPick?: (choice: PickChoice) => void
}) {
  const canPick = Boolean(onPick) && Boolean(item.kodeLengkap)
  const nama = String(item.nama ?? "") || "-"
  const namaKual = item.nama_kual || "-"

  return (
    <li className={cn(canPick && "flex items-center gap-2 pe-2")}>
      <button
        type="button"
        data-role="hasil-kualitas"
        data-kode={item.kodeLengkap ?? item.kodeTampil}
        onClick={() => onOpenDetail(item)}
        className={cn(
          "flex min-h-11 cursor-pointer flex-col gap-1 px-2 py-2.5 text-left transition-colors hover:bg-muted/60 active:bg-muted",
          canPick ? "min-w-0 flex-1" : "w-full",
        )}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-role="hasil-kode"
            className="font-mono text-base font-semibold tracking-wide tabular-nums text-primary"
          >
            <HighlightedText text={item.kodeTampil} query={query} />
          </span>
          <Badge data-role="tipe-label" data-variant="success" variant="success">
            Kualitas
          </Badge>
        </div>

        <span className="text-sm font-medium text-foreground break-words">
          <HighlightedText text={`${nama} | ${namaKual}`} query={query} />
        </span>

        <PageLines lk={item.lk} s={item.s} />
      </button>

      {canPick ? (
        <Button
          type="button"
          data-role="pick-hasil"
          className="shrink-0 px-4"
          onClick={() =>
            onPick!({
              kode: item.kodeLengkap!,
              nama: String(item.nama ?? ""),
              namaKual: item.nama_kual ?? "",
              lk: item.lk,
              s: item.s,
            })
          }
        >
          Pilih
        </Button>
      ) : null}
    </li>
  )
}

export function ResultList({
  items,
  query,
  onOpenDetail,
  onPick,
}: {
  items: ResultItem[]
  query: string
  onOpenDetail: (card: CommodityCard) => void
  onPick?: (choice: PickChoice) => void
}) {
  return (
    <ul className="divide-y divide-border">
      {items.map((item) =>
        item.type === "kualitas" ? (
          <KualitasResultRow
            key={`q-${item.kualitas_id}`}
            item={item}
            query={query}
            onOpenDetail={onOpenDetail}
            onPick={onPick}
          />
        ) : (
          <KomoditasRow
            key={`k-${String(item.id ?? item.kode_kom)}`}
            card={item}
            query={query}
            showTypeLabel
            onOpenDetail={onOpenDetail}
          />
        ),
      )}
    </ul>
  )
}
