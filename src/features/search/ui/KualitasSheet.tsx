import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { showAppToast } from "@/components/ui/sonner"
import { formatKodeKual } from "@/lib/format"
import { buildKode } from "@/lib/kode"
import { cn } from "@/lib/utils"
import type { KualitasDetail } from "../domain/types"
import { HighlightedText, PageLines, type PickChoice } from "./ResultList"

const SEARCH_ICON_URL = "./assets/icons/search.png"

export function KualitasSheet({
  detail,
  query,
  filterText,
  onFilterChange,
  onPick,
  onClose,
}: {
  detail: KualitasDetail | null
  query: string
  filterText: string
  onFilterChange: (value: string) => void
  onPick?: (choice: PickChoice) => void
  onClose: () => void
}) {
  const pickEnabled = typeof onPick === "function"
  const kodeKom = detail ? String(detail.item.kode_kom ?? "") : ""
  const namaKom = detail ? String(detail.item.nama ?? "") : ""

  async function handleCopy() {
    if (!kodeKom) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard tidak tersedia")
      await navigator.clipboard.writeText(kodeKom)
      showAppToast({ text: `Kode ${kodeKom} disalin`, variant: "success" })
    } catch {
      showAppToast({ text: "Gagal menyalin kode", variant: "error" })
    }
  }

  function renderBody() {
    if (!detail) return null
    if (detail.state === "loading") {
      return (
        <div role="status" aria-label="Memuat variasi kualitas…" className="flex flex-col gap-2 py-2">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-3/4" />
        </div>
      )
    }
    if (detail.state === "error") {
      return (
        <Alert variant="destructive">
          <AlertDescription>{`Gagal memuat variasi kualitas: ${detail.error}`}</AlertDescription>
        </Alert>
      )
    }
    if (detail.kualitas.length === 0) {
      return (
        <Empty data-role="kualitas-empty" className="py-4">
          <EmptyHeader>
            <EmptyTitle>Komoditas ini tidak punya variasi kualitas.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )
    }

    const needle = filterText.trim().toLowerCase()
    const filtered = needle
      ? detail.kualitas.filter((k) => {
          const hay = `${formatKodeKual(k.kode_kual)} ${k.nama_kual ?? ""}`.toLowerCase()
          return hay.includes(needle)
        })
      : detail.kualitas

    if (filtered.length === 0) {
      return (
        <Empty data-role="kualitas-empty" className="py-4">
          <EmptyHeader>
            <EmptyTitle>Tidak ada variasi yang cocok.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )
    }

    const highlightTerm = filterText.trim() || query
    return (
      <ul className="divide-y divide-border">
        {filtered.map((k, idx) => {
          const formattedKode = formatKodeKual(k.kode_kual) || "-"
          const kode = pickEnabled ? buildKode(kodeKom, k.kode_kual) : null
          return (
            <li
              key={`${formattedKode}-${idx}`}
              data-role="kualitas-row"
              className={cn("flex gap-2 px-1 py-2", pickEnabled ? "items-center" : "items-baseline")}
            >
              <span data-role="kualitas-kode" className="shrink-0 font-mono text-xs tabular-nums text-primary">
                {formattedKode}
              </span>
              <span className="flex-1 text-sm text-foreground break-words">
                <HighlightedText text={k.nama_kual ?? "-"} query={highlightTerm} />
              </span>
              {kode ? (
                <Button
                  type="button"
                  data-role="pick-kualitas"
                  className="shrink-0 px-4"
                  onClick={() =>
                    onPick!({
                      kode,
                      nama: namaKom,
                      namaKual: k.nama_kual ?? "",
                      lk: detail.item.lk,
                      s: detail.item.s,
                    })
                  }
                >
                  Pilih
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <Sheet open={Boolean(detail)} onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        data-role="kualitas-modal"
        className="mx-auto flex max-h-[85vh] max-w-xl flex-col gap-3 rounded-t-2xl p-4"
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />

        <SheetHeader className="gap-1 border-b border-border p-0 pb-2">
          <span data-role="komoditas-code" className="font-mono text-lg font-semibold tabular-nums text-primary">
            {kodeKom}
          </span>
          <SheetTitle className="font-heading text-base font-semibold text-foreground break-words">
            {namaKom}
          </SheetTitle>
          {detail ? <PageLines lk={detail.item.lk} s={detail.item.s} /> : null}
        </SheetHeader>

        <div className="relative min-w-0 shrink-0">
          <span
            data-role="kualitas-filter-icon"
            className="pointer-events-none absolute inset-y-0 start-0 z-10 flex size-11 items-center justify-center"
          >
            <img src={SEARCH_ICON_URL} alt="" width={24} height={24} className="size-6" />
          </span>
          <Input
            data-role="kualitas-filter"
            type="search"
            autoComplete="off"
            aria-label="Filter variasi kualitas"
            placeholder="Filter variasi kualitas…"
            value={filterText}
            onChange={(e) => onFilterChange(e.target.value)}
            className="ps-11 font-mono tabular-nums"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{renderBody()}</div>

        <SheetFooter className="mt-1 flex-row justify-end gap-2 p-0">
          {!pickEnabled ? (
            <Button type="button" data-role="copy-code" onClick={handleCopy}>
              Salin kode
            </Button>
          ) : null}
          <Button type="button" variant="outline" data-role="close-modal" onClick={onClose}>
            Tutup
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
