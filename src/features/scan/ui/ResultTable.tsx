import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { badgeView } from "@/lib/badge"
import { cn } from "@/lib/utils"
import { FIELDS } from "@/services/gemini/gemini"
import { MAX_ROWS, needsAttention } from "../domain/rows"
import type { ScanRow, TextField } from "../domain/types"

const COLS =
  "grid-cols-[2.75rem_1fr_auto] md:grid-cols-[2.75rem_2rem_1fr_1fr_8rem_1fr_1fr] gap-x-2 gap-y-1 items-center"
const GRID = `grid ${COLS}`
const DETAIL_FIELDS: Exclude<TextField, "no">[] = [
  ...FIELDS.filter((f): f is Exclude<TextField, "no"> => f !== "no"),
  "tgl",
  "harga",
  "kodeTerbaca",
]
const LABELS: Record<Exclude<TextField, "no">, string> = {
  jenis: "Jenis",
  kualitas: "Kualitas",
  jumlah: "Jumlah dan satuan",
  nilai: "Nilai (Rp)",
  cara: "Cara perolehan",
  pasar: "Jenis pasar",
  tgl: "Tanggal",
  harga: "Harga per satuan (Rp)",
  kodeTerbaca: "Kode terbaca",
}
const HEADERS = ["", "No", "Jenis", "Kualitas", "Kode", "Hal LK", "Hal S"]

function PageCell({ row, side, label }: { row: ScanRow; side: "lk" | "s"; label: string }) {
  const page = row[side]
  const view = row.kode && page ? badgeView(page) : null
  return (
    <div data-role={`row-${side}`} className="flex flex-wrap items-center gap-1 text-xs">
      <span className="font-semibold md:hidden">{label}</span>
      {!view ? (
        <span className="text-muted-foreground">-</span>
      ) : (
        <>
          <Badge variant={view.variant}>{view.text}</Badge>
          {view.detail ? <span className="font-mono tabular-nums break-words">{view.detail}</span> : null}
        </>
      )}
    </div>
  )
}

export interface ResultTableProps {
  rows: ScanRow[]
  matching: boolean
  onEditField: (index: number, field: TextField, value: string) => void
  onOpenCodeSheet: (index: number) => void
  onAddRow: () => void
}

/** Tabel hasil pembacaan tabel komoditas beserta tombol (+) detail dan pemilihan kode 10 digit. */
export function ResultTable({ rows, matching, onEditField, onOpenCodeSheet, onAddRow }: ResultTableProps) {
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})

  // Detail yang terbuka tidak boleh terbawa ke kumpulan baris berikutnya.
  useEffect(() => {
    if (rows.length === 0) setExpanded({})
  }, [rows.length])

  if (rows.length === 0) return null

  return (
    <div className="flex flex-col gap-1">
      {/* -top-4 membatalkan p-4 DialogContent (container scroll), agar header menempel di tepi dialog. */}
      <div className="sticky -top-4 z-10 border-b border-border bg-background py-1.5 text-xs font-semibold text-muted-foreground">
        <div data-role="result-head" className={cn("grid md:hidden", COLS)}>
          <span />
          <span>Komoditas</span>
          <span className="text-right">Kode</span>
        </div>
        <div data-role="result-head" className={cn("hidden md:grid", COLS)}>
          {HEADERS.map((title, idx) => (
            <span key={idx}>{title}</span>
          ))}
        </div>
      </div>

      <ul className="divide-y divide-border">
        {rows.map((row, i) => {
          const isOpen = Boolean(expanded[i])
          const codeVariant = row.kode ? "success" : matching ? "secondary" : "default"
          const codeLabel = row.kode ?? (matching ? "Mencocokkan…" : "Pilih kode")

          return (
            <li key={i} data-role="scan-row" className="flex flex-col gap-2 py-2">
              <div className={GRID}>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-role="row-toggle"
                  aria-label="Detail baris"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded((prev) => ({ ...prev, [i]: !prev[i] }))}
                >
                  {isOpen ? "−" : "+"}
                </Button>

                <div className="flex min-w-0 flex-col text-sm md:contents">
                  <span className="hidden md:block font-mono tabular-nums">{row.no}</span>
                  <span className="font-medium break-words text-foreground">{row.jenis}</span>
                  <span className="break-words text-muted-foreground md:text-foreground">
                    {row.kualitas}
                    {row.tgl || row.harga ? (
                      <span className="block text-xs text-muted-foreground">
                        {[row.tgl && `Tgl ${row.tgl}`, row.harga && `Harga ${row.harga}`].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                </div>

                <Button
                  type="button"
                  variant={codeVariant}
                  size="sm"
                  data-role="row-kode"
                  className="font-mono tabular-nums"
                  onClick={() => onOpenCodeSheet(i)}
                >
                  {codeLabel}
                </Button>

                <div className="col-start-2 col-span-2 flex flex-wrap gap-x-4 gap-y-1 md:contents">
                  <PageCell row={row} side="lk" label="LK" />
                  <PageCell row={row} side="s" label="S" />
                </div>

                {needsAttention(row) ? (
                  <Badge variant="warning" data-role="row-warn" className="col-start-2 col-span-2 w-fit">
                    ⚠ Perlu dicek
                  </Badge>
                ) : null}
              </div>

              <div
                data-role="row-detail"
                hidden={!isOpen}
                className={cn("grid grid-cols-2 gap-2", !isOpen && "hidden")}
              >
                {DETAIL_FIELDS.map((field) => (
                  <label key={field} className="flex flex-col gap-1 text-xs text-muted-foreground">
                    <span>{LABELS[field]}</span>
                    <Input
                      data-role={`detail-${field}`}
                      value={row[field]}
                      onChange={(e) => onEditField(i, field, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </li>
          )
        })}
      </ul>

      <Button
        type="button"
        variant="outline"
        data-role="scan-row-add"
        className="min-h-11 self-start"
        disabled={rows.length >= MAX_ROWS}
        onClick={() => {
          setExpanded((prev) => ({ ...prev, [rows.length]: true }))
          onAddRow()
        }}
      >
        Tambah baris
      </Button>
    </div>
  )
}
