import { useRef, useState } from "react"
import { Notice } from "@/components/common/Notice"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { canSwitchToHr, evaluateSaveGuard, nonEmptyRows } from "../domain/save-guard"
import type { SaveScanContext, SaveScanInput, ScanRow, ScanSource } from "../domain/types"

export type SaveSelection = { source: ScanSource | null; nomorRt: number; hari: number; bulan: number }

const NAMA: Record<ScanSource, string> = { hr: "HR", bl: "BL" }
const HARI = [1, 2, 3, 4, 5, 6, 7]
const BULAN = [1, 2]
const RUTA = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const pad = (n: number) => String(n).padStart(2, "0")

const messages = (texts: string[]) =>
  texts.length > 1 ? (
    <ul className="list-disc pl-4">
      {texts.map((text) => <li key={text}>{text}</li>)}
    </ul>
  ) : (
    texts[0]
  )

export interface SaveScanSheetProps {
  open: boolean
  rows: ScanRow[]
  detectedSource: ScanSource | null
  saveContext: SaveScanContext
  lastSelection: SaveSelection | null
  onSelectionChange: (selection: SaveSelection) => void
  onSaved: (keepOpenForNext: boolean) => void
  onClose: () => void
}

function Choice({ role, active, onClick, label, note }: {
  role: string
  active: boolean
  onClick: () => void
  label: string
  note?: string
}) {
  return (
    <Button
      type="button"
      variant={active ? "default" : "outline"}
      data-role={role}
      aria-pressed={active}
      className="h-auto min-h-11 flex-col gap-0 py-1"
      onClick={onClick}
    >
      <span>{label}</span>
      {note ? <span className="text-xs font-normal">{note}</span> : null}
    </Button>
  )
}

/** Panel bawah untuk menyimpan hasil scan ke Dokumen HR atau BL (spec scan simpan 5.3). */
export function SaveScanSheet({
  open,
  rows,
  detectedSource,
  saveContext,
  lastSelection,
  onSelectionChange,
  onSaved,
  onClose,
}: SaveScanSheetProps) {
  const [selection, setSelection] = useState<SaveSelection>(() => ({
    source: detectedSource ?? lastSelection?.source ?? null,
    nomorRt: lastSelection?.nomorRt ?? 1,
    hari: lastSelection?.hari ?? 1,
    bulan: lastSelection?.bulan ?? 1,
  }))
  const [mode, setMode] = useState<"append" | "replace">("append")
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const savingRef = useRef(false)

  const { source, nomorRt, hari, bulan } = selection
  const rt = saveContext.rts.find((item) => item.nomorRt === nomorRt)
  const existing = source === "hr" ? (rt?.hariRows[hari] ?? 0) : source === "bl" ? (rt?.bulanLembar[bulan] ?? 0) : 0
  const saveRows = nonEmptyRows(rows)
  const { blockers, warnings, canSave } = evaluateSaveGuard({
    rows,
    source,
    detectedSource,
    targetBlocked: Boolean(rt?.blocked),
    nomorRt,
  })

  function choose(patch: Partial<SaveSelection>) {
    const next = { ...selection, ...patch }
    setSelection(next)
    onSelectionChange(next)
    // "Timpa" tidak boleh terbawa ke sasaran lain.
    setMode("append")
    setSaveError("")
  }

  async function submit(keepOpenForNext: boolean) {
    if (savingRef.current || !canSave || !source) return
    savingRef.current = true
    setSaving(true)
    setSaveError("")
    const input: SaveScanInput = {
      nomorRt,
      source,
      ...(source === "hr" ? { hari } : { bulan }),
      mode: existing ? mode : "append",
      rows: saveRows,
    }
    try {
      const result = await saveContext.save(input)
      if (result.ok) {
        onSelectionChange(selection)
        onSaved(keepOpenForNext)
        return
      }
      setSaveError(result.reason)
    } catch (error) {
      setSaveError(`Gagal menyimpan: ${error instanceof Error ? error.message : String(error)}`)
    }
    savingRef.current = false
    setSaving(false)
  }

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next && !savingRef.current) onClose() }}>
      <SheetContent side="bottom" data-role="save-scan-sheet" className="mx-auto max-h-[90dvh] max-w-xl gap-0 rounded-t-xl">
        <SheetHeader className="pr-16">
          <SheetTitle>Simpan Hasil Scan</SheetTitle>
          <SheetDescription data-role="save-periode">
            {`${saveRows.length} baris · Periode aktif: 2027 · Triwulan ${saveContext.triwulan}`}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-2">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Sumber data scan</span>
            <div className="grid grid-cols-2 gap-2">
              <Choice role="save-source-hr" label="Dokumen HR" active={source === "hr"} onClick={() => choose({ source: "hr" })} />
              <Choice role="save-source-bl" label="Dokumen BL" active={source === "bl"} onClick={() => choose({ source: "bl" })} />
            </div>
            {detectedSource ? (
              <Badge variant="secondary" className="w-fit">{`Terdeteksi: Dokumen ${NAMA[detectedSource]}`}</Badge>
            ) : null}
          </div>

          {blockers.length || warnings.length ? (
            <div data-role="save-guard" className="flex flex-col gap-2">
              {blockers.length ? (
                <Notice
                  level="error"
                  title="Belum bisa disimpan"
                  action={canSwitchToHr(rows, source)
                    ? { label: "Ganti ke Dokumen HR", dataRole: "save-switch-hr", onClick: () => choose({ source: "hr" }) }
                    : undefined}
                >
                  {messages(blockers)}
                </Notice>
              ) : null}
              {warnings.length ? (
                <Notice level="warning" title="Periksa sebelum menyimpan">
                  {messages(warnings)}
                </Notice>
              ) : null}
            </div>
          ) : null}

          <label className="flex flex-col gap-2 text-sm font-medium">
            Nomor RUTA
            <NativeSelect
              data-role="save-ruta"
              className="w-full"
              value={String(nomorRt)}
              onChange={(e) => choose({ nomorRt: Number(e.target.value) })}
            >
              {RUTA.map((n) => (
                <NativeSelectOption key={n} value={String(n)}>
                  {`RUTA ${pad(n)} · ${saveContext.rts.some((item) => item.nomorRt === n) ? "sudah ada" : "baru"}`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>

          {source === "hr" ? (
            <div className="grid grid-cols-4 gap-2">
              {HARI.map((n) => (
                <Choice
                  key={n}
                  role={`save-hari-${n}`}
                  label={`Hari ${n}`}
                  note={rt?.hariRows[n] ? `${rt.hariRows[n]} baris` : undefined}
                  active={hari === n}
                  onClick={() => choose({ hari: n })}
                />
              ))}
            </div>
          ) : null}

          {source === "bl" ? (
            <div className="grid grid-cols-2 gap-2">
              {BULAN.map((n) => (
                <Choice
                  key={n}
                  role={`save-bulan-${n}`}
                  label={`Bulan ${n}`}
                  note={rt?.bulanLembar[n] ? `${rt.bulanLembar[n]} lembar` : undefined}
                  active={bulan === n}
                  onClick={() => choose({ bulan: n })}
                />
              ))}
            </div>
          ) : null}

          {existing ? (
            <div className="grid grid-cols-1 gap-2">
              <Choice
                role="save-mode-append"
                label="Tambah sebagai lembar lanjutan"
                active={mode === "append"}
                onClick={() => setMode("append")}
              />
              <Choice
                role="save-mode-replace"
                label="Timpa data sebelumnya"
                active={mode === "replace"}
                onClick={() => setMode("replace")}
              />
            </div>
          ) : null}
        </div>

        <SheetFooter className="pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {saveError ? (
            <Notice level="error" title="Penyimpanan gagal" data-role="save-error">
              {saveError}
            </Notice>
          ) : null}
          <Button
            type="button"
            variant="outline"
            data-role="save-and-rescan"
            className="min-h-11"
            disabled={!canSave || saving}
            onClick={() => void submit(true)}
          >
            Simpan & Scan Lagi
          </Button>
          <Button
            type="button"
            data-role="save-and-close"
            className="min-h-11"
            disabled={!canSave || saving}
            onClick={() => void submit(false)}
          >
            Simpan & Selesai
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
