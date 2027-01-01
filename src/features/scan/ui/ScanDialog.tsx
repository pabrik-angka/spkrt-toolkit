import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react"
import { AlertTriangleIcon } from "lucide-react"
import { Cropper } from "@/components/common/Cropper"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { createDbClient } from "@/services/db/db"
import { readTable as readTableDefault, SCAN_DOC_SPEC, type ReadTableOptions, type TableRow } from "@/services/gemini/gemini"
import { createSyncManager } from "@/services/sync/sync"
import { createStore, type KeyValueStorage } from "../data/store"
import { findCandidates, pickAuto, verifyScannedCode } from "../domain/match"
import { chooseCode, createAddedRow, createRow, editField } from "../domain/rows"
import { detectBatchSource, nonEmptyRows } from "../domain/save-guard"
import type { Candidate, CodeChoice, SaveScanContext, ScanRow, TextField } from "../domain/types"
import { CodeSheet } from "./CodeSheet"
import { ResultTable } from "./ResultTable"
import { SaveScanSheet, type SaveSelection } from "./SaveScanSheet"

const UNSAVED = "Draf tidak tersimpan di perangkat."
const CLEAR_TEXT = "Hapus semua"
const PRIVACY_TEXT =
  "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu."

function createFallbackStorage(): KeyValueStorage {
  return {
    getItem(name) {
      try {
        return localStorage.getItem(name)
      } catch {
        return null
      }
    },
    setItem(name, value) {
      localStorage.setItem(name, value)
    },
    removeItem(name) {
      localStorage.removeItem(name)
    },
  }
}

export interface ScanDialogProps {
  open: boolean
  onClose: () => void
  openPicker: (row: ScanRow) => Promise<CodeChoice | null>
  dbClient?: ReturnType<typeof createDbClient>
  ensureDb?: () => Promise<unknown>
  storage?: KeyValueStorage
  readTable?: (options: ReadTableOptions) => Promise<TableRow[]>
  /** Tanpa ini tombol Simpan ke RUTA tidak tampil. */
  saveContext?: SaveScanContext
  children?: ReactNode
}

/** Dialog layar penuh untuk Scan Dokumen: foto, crop, Gemini, pencocokan kode, koreksi, dan draf lokal. */
export function ScanDialog({
  open,
  onClose,
  openPicker,
  dbClient: dbProp,
  ensureDb: ensureDbProp,
  storage: storageProp,
  readTable = readTableDefault,
  saveContext,
  children,
}: ScanDialogProps) {
  const fallbackDb = useMemo(() => (dbProp ? null : createDbClient()), [dbProp])
  const fallbackSync = useMemo(() => (ensureDbProp ? null : createSyncManager()), [ensureDbProp])
  const dbClient = dbProp ?? fallbackDb!
  const ensureDb = useMemo(
    () => ensureDbProp ?? (() => (dbClient.isReady() ? Promise.resolve() : fallbackSync!.openDatabase(dbClient))),
    [ensureDbProp, dbClient, fallbackSync],
  )
  const fallbackStorage = useMemo(() => (storageProp ? null : createFallbackStorage()), [storageProp])
  const store = useMemo(() => createStore(storageProp ?? fallbackStorage!), [storageProp, fallbackStorage])

  const [rows, setRows] = useState<ScanRow[]>(() => store.loadDraft())
  const [matching, setMatching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [statusText, setStatusText] = useState("")
  const [errorMsg, setErrorMsg] = useState("")
  const [canRetry, setCanRetry] = useState(false)
  const [needKey, setNeedKey] = useState(false)
  const [keyInput, setKeyInput] = useState("")
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [cropKey, setCropKey] = useState(0)
  const [clearArmed, setClearArmed] = useState(false)
  const [sheetIndex, setSheetIndex] = useState<number | null>(null)
  const [sheetCandidates, setSheetCandidates] = useState<Candidate[] | null>(null)
  const [sheetError, setSheetError] = useState("")
  const [saveOpen, setSaveOpen] = useState(false)
  const [lastSelection, setLastSelection] = useState<SaveSelection | null>(null)

  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const roundRef = useRef(0)
  const lastImageRef = useRef<string | null>(null)
  const memoryKeyRef = useRef("")
  const busyRef = useRef(false)
  const destroyedRef = useRef(false)
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sheetSessionRef = useRef(0)

  useEffect(() => {
    destroyedRef.current = false
    return () => {
      destroyedRef.current = true
      if (clearTimerRef.current !== null) {
        clearTimeout(clearTimerRef.current)
        clearTimerRef.current = null
      }
      fallbackDb?.close()
    }
  }, [fallbackDb])

  const persist = useCallback(
    (nextRows: ScanRow[]) => {
      if (!store.saveDraft(nextRows)) setStatusText(UNSAVED)
    },
    [store],
  )

  const matchRows = useCallback(
    async (initialRows: ScanRow[]) => {
      const current = ++roundRef.current
      const stale = () => destroyedRef.current || current !== roundRef.current
      setMatching(true)
      try {
        await ensureDb()
        for (let i = 0; i < initialRows.length && !stale(); i += 1) {
          const { jenis, kualitas, kodeTerbaca } = rowsRef.current[i] ?? initialRows[i]
          const verified = await verifyScannedCode(dbClient, kodeTerbaca, jenis)
          const found = await findCandidates(dbClient, { jenis, kualitas })
          const scanned = verified.auto ? [verified.auto] : verified.extra
          const candidates = [...scanned, ...found.filter((c) => !scanned.some((s) => s.kode === c.kode))]
          const currentRow = rowsRef.current[i]
          if (stale() || !currentRow || currentRow.jenis !== jenis || currentRow.kualitas !== kualitas || currentRow.kode) {
            continue
          }
          const auto = verified.auto ?? pickAuto(found)
          const updatedRow = { ...(auto ? chooseCode(currentRow, auto) : currentRow), candidates }
          const nextRows = rowsRef.current.map((r, idx) => (idx === i ? updatedRow : r))
          rowsRef.current = nextRows
          setRows(nextRows)
          persist(nextRows)
        }
      } catch (error) {
        if (!stale()) {
          const msg = error instanceof Error ? error.message : String(error)
          setErrorMsg(`Gagal mencocokkan kode: ${msg}`)
        }
      }
      if (!stale()) setMatching(false)
    },
    [dbClient, ensureDb, persist],
  )

  const send = useCallback(
    async (explicitImage?: string) => {
      const imageBase64 = explicitImage ?? lastImageRef.current
      if (busyRef.current || !imageBase64) return
      setErrorMsg("")
      setCanRetry(false)
      const apiKey = memoryKeyRef.current || store.getKey()
      setNeedKey(!apiKey)
      if (!apiKey) return

      busyRef.current = true
      setBusy(true)
      setStatusText("")
      try {
        const read = await readTable({ imageBase64, apiKey, spec: SCAN_DOC_SPEC })
        if (destroyedRef.current) return
        const nextRows = read.map(createRow)
        rowsRef.current = nextRows
        setRows(nextRows)
        busyRef.current = false
        setBusy(false)
        persist(nextRows)
        void matchRows(nextRows)
      } catch (error) {
        if (destroyedRef.current) return
        busyRef.current = false
        setBusy(false)
        const err = error as { message?: string; kind?: string } | null
        setErrorMsg(err?.message ?? String(error))
        setCanRetry(true)
        setNeedKey(err?.kind === "key")
      }
    },
    [matchRows, persist, readTable, store],
  )

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    // Foto lama tidak boleh terkirim lewat Simpan selagi foto baru di-crop.
    lastImageRef.current = null
    setErrorMsg("")
    setCanRetry(false)
    setCropKey((k) => k + 1)
    setCropFile(file)
  }

  function handleSaveKey() {
    const trimmed = keyInput.trim()
    if (!trimmed) return
    memoryKeyRef.current = trimmed
    store.setKey(trimmed)
    setKeyInput("")
    void send()
  }

  function disarmClear() {
    if (clearTimerRef.current !== null) {
      clearTimeout(clearTimerRef.current)
      clearTimerRef.current = null
    }
    setClearArmed(false)
  }

  function handleClear() {
    if (!clearArmed) {
      setClearArmed(true)
      clearTimerRef.current = setTimeout(() => {
        clearTimerRef.current = null
        setClearArmed(false)
      }, 3000)
      return
    }
    disarmClear()
    roundRef.current += 1
    setMatching(false)
    setSheetIndex(null)
    rowsRef.current = []
    setRows([])
    persist([])
  }

  function clearDraftAfterSave() {
    disarmClear()
    roundRef.current += 1
    lastImageRef.current = null
    setMatching(false)
    setSheetIndex(null)
    setStatusText("")
    setErrorMsg("")
    setCanRetry(false)
    rowsRef.current = []
    setRows([])
    persist([])
  }

  function handleAddRow() {
    const nextRows = [...rowsRef.current, createAddedRow(nonEmptyRows(rowsRef.current))]
    rowsRef.current = nextRows
    setRows(nextRows)
    persist(nextRows)
  }

  function handleEditField(index: number, field: TextField, value: string) {
    const nextRows = rowsRef.current.map((r, idx) => (idx === index ? editField(r, field, value) : r))
    rowsRef.current = nextRows
    setRows(nextRows)
    persist(nextRows)
  }

  const applyChoice = useCallback(
    (index: number, expectedRound: number, jenis: string, kualitas: string, choice: CodeChoice | null) => {
      if (
        !choice ||
        destroyedRef.current ||
        expectedRound !== roundRef.current ||
        rowsRef.current[index]?.jenis !== jenis ||
        rowsRef.current[index]?.kualitas !== kualitas
      ) {
        return
      }
      const nextRows = rowsRef.current.map((r, idx) => (idx === index ? chooseCode(r, choice) : r))
      rowsRef.current = nextRows
      setRows(nextRows)
      persist(nextRows)
    },
    [persist],
  )

  async function handleOpenCodeSheet(index: number) {
    const row = rowsRef.current[index]
    if (!row) return
    const currentRound = roundRef.current
    const { jenis, kualitas } = row
    const sessionId = ++sheetSessionRef.current

    setSheetIndex(index)
    setSheetError("")
    if (row.candidates.length > 0) {
      setSheetCandidates(row.candidates)
      return
    }

    setSheetCandidates(null)
    try {
      await ensureDb()
      const candidates = await findCandidates(dbClient, { jenis, kualitas })
      if (
        destroyedRef.current ||
        sheetSessionRef.current !== sessionId ||
        currentRound !== roundRef.current ||
        rowsRef.current[index]?.jenis !== jenis ||
        rowsRef.current[index]?.kualitas !== kualitas
      ) {
        return
      }
      const nextRows = rowsRef.current.map((r, idx) => (idx === index ? { ...r, candidates } : r))
      rowsRef.current = nextRows
      setRows(nextRows)
      persist(nextRows)
      setSheetCandidates(candidates)
    } catch (error) {
      if (!destroyedRef.current && sheetSessionRef.current === sessionId) {
        const msg = error instanceof Error ? error.message : String(error)
        setSheetError(`Gagal mencocokkan kode: ${msg}`)
      }
    }
  }

  async function handleManualPick() {
    if (sheetIndex === null) return
    const index = sheetIndex
    const row = rowsRef.current[index]
    if (!row) return
    const currentRound = roundRef.current
    const { jenis, kualitas } = row
    sheetSessionRef.current += 1
    setSheetIndex(null)
    const choice = await openPicker(row)
    applyChoice(index, currentRound, jenis, kualitas, choice)
  }

  const activeSheetRow = sheetIndex !== null ? rows[sheetIndex] : undefined
  const sheetTitle = activeSheetRow
    ? [activeSheetRow.jenis, activeSheetRow.kualitas].filter(Boolean).join(" / ") || "Pilih kode"
    : "Pilih kode"

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
        <DialogContent
          data-role="scan-dialog"
          showCloseButton={false}
          className="inset-0 top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto rounded-none p-4 ring-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:ring-1"
        >
          <DialogHeader className="flex-row items-center justify-between gap-2">
            <DialogTitle className="font-heading text-base font-semibold">Scan Dokumen</DialogTitle>
            <Button type="button" variant="outline" data-role="scan-close" onClick={onClose}>
              Tutup
            </Button>
          </DialogHeader>

          <div className="flex flex-wrap gap-2">
            <label
              className={cn(
                buttonVariants({ variant: "default" }),
                "cursor-pointer",
                busy && "pointer-events-none opacity-50",
              )}
            >
              Ambil foto
              <input
                type="file"
                accept="image/*"
                capture="environment"
                data-role="scan-camera"
                className="sr-only"
                disabled={busy}
                onChange={handleFileChange}
              />
            </label>
            <label
              className={cn(
                buttonVariants({ variant: "default" }),
                "cursor-pointer",
                busy && "pointer-events-none opacity-50",
              )}
            >
              Pilih dari galeri
              <input
                type="file"
                accept="image/*"
                data-role="scan-file"
                className="sr-only"
                disabled={busy}
                onChange={handleFileChange}
              />
            </label>
          </div>

          <Alert data-role="scan-privacy" data-variant="warning" variant="warning">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertDescription>{PRIVACY_TEXT}</AlertDescription>
          </Alert>

          {needKey ? (
            <div className="flex flex-wrap gap-2">
              <Input
                type="password"
                autoComplete="off"
                placeholder="API key Gemini"
                aria-label="API key Gemini"
                data-role="scan-key-input"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                className="flex-1"
              />
              <Button type="button" variant="default" data-role="scan-key-save" disabled={busy} onClick={handleSaveKey}>
                Simpan
              </Button>
            </div>
          ) : null}

          {busy ? (
            <div
              data-role="scan-skeleton"
              aria-live="polite"
              aria-busy="true"
              className="flex w-full flex-col gap-2 rounded-lg border border-border bg-muted/40 p-4"
            >
              <span className="text-sm font-medium text-foreground">Membaca tabel… bisa sampai 2 menit</span>
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ) : null}

          <p
            data-role="scan-status"
            aria-live="polite"
            className={cn("text-sm text-muted-foreground", !statusText && "hidden")}
          >
            {statusText}
          </p>

          {errorMsg ? (
            <Alert data-role="scan-error" variant="destructive">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          ) : null}

          {canRetry ? (
            <Button type="button" variant="outline" data-role="scan-retry" className="self-start" onClick={() => void send()}>
              Kirim ulang
            </Button>
          ) : null}

          {cropFile ? (
            <div className="flex flex-col gap-3 px-2 sm:px-6">
              {rows.length > 0 ? (
                <Alert variant="warning">
                  <AlertDescription>Baris lama akan diganti</AlertDescription>
                </Alert>
              ) : null}
              <Cropper
                key={cropKey}
                file={cropFile}
                sendLabel={rows.length > 0 ? `Kirim dan ganti ${rows.length} baris` : "Kirim"}
                onDone={(imageBase64) => {
                  lastImageRef.current = imageBase64
                  setCropFile(null)
                  void send(imageBase64)
                }}
                onCancel={() => setCropFile(null)}
                onError={(message) => {
                  setCropFile(null)
                  setErrorMsg(message)
                }}
              />
            </div>
          ) : null}

          <ResultTable
            rows={rows}
            matching={matching}
            onEditField={handleEditField}
            onOpenCodeSheet={(index) => void handleOpenCodeSheet(index)}
            onAddRow={handleAddRow}
          />

          {rows.length > 0 ? (
            <div className="sticky -bottom-4 z-10 -mb-4 flex flex-wrap justify-between gap-2 border-t border-border bg-background pt-2 pb-4">
              <Button type="button" variant="outline" data-role="scan-clear" onClick={handleClear}>
                {clearArmed ? "Yakin hapus?" : CLEAR_TEXT}
              </Button>
              {saveContext ? (
                <Button type="button" data-role="scan-save-open" className="min-h-11" onClick={() => setSaveOpen(true)}>
                  Simpan ke RUTA
                </Button>
              ) : null}
            </div>
          ) : null}

          {saveOpen && saveContext ? (
            <SaveScanSheet
              open
              rows={rows}
              detectedSource={detectBatchSource(rows)}
              saveContext={saveContext}
              lastSelection={lastSelection}
              onSelectionChange={setLastSelection}
              onSaved={(keepOpenForNext) => {
                setSaveOpen(false)
                clearDraftAfterSave()
                if (!keepOpenForNext) onClose()
              }}
              onClose={() => setSaveOpen(false)}
            />
          ) : null}

          <CodeSheet
            open={sheetIndex !== null && Boolean(activeSheetRow)}
            title={sheetTitle}
            candidates={sheetCandidates}
            error={sheetError}
            onSelect={(choice) => {
              if (sheetIndex === null || !activeSheetRow) return
              const index = sheetIndex
              const { jenis, kualitas } = activeSheetRow
              sheetSessionRef.current += 1
              setSheetIndex(null)
              applyChoice(index, roundRef.current, jenis, kualitas, choice)
            }}
            onManual={() => void handleManualPick()}
            onClose={() => {
              sheetSessionRef.current += 1
              setSheetIndex(null)
            }}
          />

          {children}
        </DialogContent>
      </Dialog>
    </>
  )
}
