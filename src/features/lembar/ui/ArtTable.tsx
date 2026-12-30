import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { ART_COLUMN_LABELS, ART_COLUMNS, parseCell } from "../domain/art-model"
import type { ArtCell, ArtColumn, ArtRow } from "../domain/types"

const ARM_MS = 5000

const cellText = (value: ArtCell | undefined) => (value === null || value === undefined ? "" : String(value))

interface ArtCellInputProps {
  id: string
  rtId: string
  index: number
  col: ArtColumn
  value: ArtCell
  onCellChange: (rowIndex: number, col: ArtColumn, nextValue: ArtCell) => void
}

function ArtCellInput({ id, rtId, index, col, value, onCellChange }: ArtCellInputProps) {
  const [text, setText] = useState(() => cellText(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      setText(cellText(value))
    }
  }, [value, focused, rtId, index])

  // Tooltip mengikuti fokus (Base UI tidak membukanya lewat ketukan); Escape menutupnya sampai fokus berikutnya.
  const [dismissed, setDismissed] = useState(false)
  // Batas atas tooltip: bawah judul sticky, agar header dan judul tidak menutupinya.
  const [topLimit, setTopLimit] = useState(0)
  const labelId = `${id}-label`
  const label = ART_COLUMN_LABELS[col]

  return (
    <>
      <Tooltip
        open={focused && !dismissed}
        onOpenChange={(open, details) => {
          if (!open && details.reason === "escape-key") setDismissed(true)
        }}
      >
        <TooltipTrigger
          id={id}
          render={
            <Input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              data-role={`s-cell-${col}`}
              aria-label={`ART ${index + 1} kolom (${col.slice(1)})`}
              aria-describedby={labelId}
              value={text}
              onFocus={(event) => {
                const title = event.currentTarget.closest('[data-role="panel-art"]')?.querySelector('[data-role="page-title"]')
                setTopLimit(title?.getBoundingClientRect().bottom ?? 0)
                setDismissed(false)
                setFocused(true)
              }}
              onChange={(event) => {
                const raw = event.target.value
                setText(raw)
                onCellChange(index, col, parseCell(raw))
              }}
              onBlur={() => {
                setFocused(false)
                setText(cellText(value))
              }}
              className="px-1 text-center font-mono tabular-nums"
            />
          }
        />
        <TooltipContent collisionPadding={{ top: topLimit, right: 8, bottom: 8, left: 8 }}>{label}</TooltipContent>
      </Tooltip>
      <span id={labelId} hidden>
        {label}
      </span>
    </>
  )
}

interface ArtRowCardProps {
  rtId: string
  index: number
  rowCount: number
  row: ArtRow
  onCellChange: (rowIndex: number, col: ArtColumn, nextValue: ArtCell) => void
  onRemoveRow: (rowIndex: number) => void
}

function ArtRowCard({ rtId, index, rowCount, row, onCellChange, onRemoveRow }: ArtRowCardProps) {
  const [armed, setArmed] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearArmTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    clearArmTimer()
    setArmed(false)
    return clearArmTimer
  }, [rtId, rowCount])

  function handleRemoveClick() {
    if (!armed) {
      clearArmTimer()
      setArmed(true)
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        setArmed(false)
      }, ARM_MS)
      return
    }
    clearArmTimer()
    setArmed(false)
    onRemoveRow(index)
  }

  return (
    <div
      data-role="s-art-row"
      data-row={index}
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2 text-card-foreground"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{`ART ${index + 1}`}</span>
        <Button
          type="button"
          variant={armed ? "destructive" : "outline"}
          data-role="s-art-remove"
          data-armed={armed ? "true" : undefined}
          onClick={handleRemoveClick}
          className="min-w-11"
        >
          {armed ? "Ketuk lagi untuk menghapus" : "Hapus"}
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {ART_COLUMNS.map((col) => {
          const inputId = `${rtId}-r${index}-${col}`
          return (
            <div key={col} className="flex min-w-0 flex-col gap-1">
              <label htmlFor={inputId} className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                {`(${col.slice(1)})`}
              </label>
              <ArtCellInput
                id={inputId}
                rtId={rtId}
                index={index}
                col={col}
                value={row[col]}
                onCellChange={onCellChange}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

export interface ArtTableProps {
  rtId: string
  rows: ArtRow[]
  onCellChange: (rowIndex: number, col: ArtColumn, nextValue: ArtCell) => void
  onRemoveRow: (rowIndex: number) => void
}

export function ArtTable({ rtId, rows, onCellChange, onRemoveRow }: ArtTableProps) {
  return (
    <div data-role="s-art-list" className="flex flex-col gap-3">
      {rows.length === 0 ? (
        <Empty data-role="s-art-empty" className="border py-6">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-normal">Belum ada baris ART. Ketuk Tambah ART.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        rows.map((row, index) => (
          <ArtRowCard
            key={`${rtId}-${index}`}
            rtId={rtId}
            index={index}
            rowCount={rows.length}
            row={row}
            onCellChange={onCellChange}
            onRemoveRow={onRemoveRow}
          />
        ))
      )}
    </div>
  )
}
