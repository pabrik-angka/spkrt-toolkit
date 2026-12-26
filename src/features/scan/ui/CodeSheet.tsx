import { useEffect, useMemo, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { badgeView } from "@/lib/badge"
import { filterCandidates } from "../domain/match"
import type { Candidate } from "../domain/types"

export interface CodeSheetProps {
  open: boolean
  title: string
  candidates: Candidate[] | null
  error: string
  onSelect: (candidate: Candidate) => void
  onManual: () => void
  onClose: () => void
}

function CandidateBadges({ candidate }: { candidate: Candidate }) {
  const sides: readonly ["lk" | "s", string][] = [["lk", "LK"], ["s", "S"]]
  return (
    <>
      {sides.map(([side, label]) => {
        const view = badgeView(candidate[side])
        return (
          <span key={side} className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono font-semibold text-foreground">{label}</span>
            <Badge variant={view.variant}>{view.text}</Badge>
            {view.detail ? <span className="font-mono tabular-nums break-words">{view.detail}</span> : null}
          </span>
        )
      })}
    </>
  )
}

/** Sheet bawah daftar calon kode hasil pencocokan beserta filter (> 5 calon) dan tombol Pilih manual. */
export function CodeSheet({ open, title, candidates, error, onSelect, onManual, onClose }: CodeSheetProps) {
  const [filterText, setFilterText] = useState("")

  useEffect(() => {
    if (open) setFilterText("")
  }, [open, title])

  const filtered = useMemo(
    () => (candidates ? filterCandidates(candidates, filterText) : []),
    [candidates, filterText],
  )

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        data-role="cand-sheet"
        className="mx-auto flex max-h-[85vh] max-w-xl flex-col gap-2 rounded-t-2xl p-4"
      >
        <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-border sm:hidden" aria-hidden="true" />

        <SheetHeader className="shrink-0 gap-1 p-0">
          <SheetTitle className="font-heading text-sm font-semibold text-foreground break-words">
            {title}
          </SheetTitle>
        </SheetHeader>

        {candidates && candidates.length > 5 ? (
          <Input
            data-role="cand-filter"
            type="search"
            autoComplete="off"
            aria-label="Cari di daftar calon"
            placeholder="Cari di daftar calon"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            className="shrink-0 font-mono tabular-nums"
          />
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : candidates === null ? (
            <p className="py-2 text-sm text-muted-foreground">Mencocokkan…</p>
          ) : candidates.length === 0 ? (
            <Empty className="py-4">
              <EmptyHeader>
                <EmptyTitle>Tidak ada calon kode.</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : filtered.length === 0 ? (
            <Empty className="py-4">
              <EmptyHeader>
                <EmptyTitle>Tidak ada calon yang cocok.</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            filtered.map((candidate) => (
              <Button
                key={candidate.kode}
                type="button"
                variant="outline"
                data-role="cand-option"
                onClick={() => onSelect(candidate)}
                className="h-auto min-h-11 w-full shrink-0 flex-col items-start gap-1 py-2 text-left font-normal whitespace-normal"
              >
                <span data-role="cand-kode" className="font-mono text-lg font-semibold tabular-nums text-primary">
                  {candidate.kode}
                </span>
                <span className="text-sm font-medium break-words text-foreground">{candidate.nama}</span>
                <span className="text-sm break-words text-foreground">{candidate.namaKual}</span>
                <CandidateBadges candidate={candidate} />
              </Button>
            ))
          )}
        </div>

        <Button type="button" variant="default" data-role="cand-manual" className="shrink-0" onClick={onManual}>
          Pilih manual
        </Button>
      </SheetContent>
    </Sheet>
  )
}
