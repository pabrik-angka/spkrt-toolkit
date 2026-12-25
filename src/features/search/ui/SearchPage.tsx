import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { showAppToast } from "@/components/ui/sonner"
import { cn } from "@/lib/utils"
import { createDbClient } from "@/services/db/db"
import { createSyncManager } from "@/services/sync/sync"
import { createSearchController } from "../domain/controller"
import type { ControllerDeps, SearchSnapshot } from "../domain/types"
import { getRecognition, startVoice, type RecognitionCtor } from "../domain/voice"
import { HierarchyList } from "./HierarchyList"
import { KualitasSheet } from "./KualitasSheet"
import { KomoditasRow, ResultList, type PickChoice } from "./ResultList"
import { VoiceDialog } from "./VoiceDialog"

const DEBOUNCE_MS = 200
const BYTES_PER_MB = 1024 * 1024
const SCAN_ICON_URL = "./assets/icons/camera.png"
const MIC_ICON_URL = "./assets/icons/mic.png"
const MIC_LABEL = "Cari dengan suara"
const VOICE_INFO_KEY = "spkrt-voice-info"
const VOICE_OFFLINE_TEXT = "Pencarian suara butuh internet. Gunakan ketik."
const VOICE_UNSUPPORTED_TEXT = "Peramban ini tidak mendukung pencarian suara."
const SCAN_LABEL = "Scan Kamera (segera hadir)"
const SCAN_ACTIVE_LABEL = "Scan Dokumen"
const SCAN_HINT_TEXT = "Scan Kamera segera hadir"
const SCAN_HINT_MS = 2500

export interface SearchPageProps {
  syncManager?: ControllerDeps["syncManager"]
  dbClient?: ControllerDeps["dbClient"]
  onScan?: () => void
  onPick?: (choice: PickChoice) => void
}

const formatMb = (bytes: number | null | undefined) => (Number(bytes ?? 0) / BYTES_PER_MB).toFixed(1)

function readVoiceInfoSeen(): boolean {
  try {
    return localStorage.getItem(VOICE_INFO_KEY) === "1"
  } catch {
    return false
  }
}

function saveVoiceInfoSeen(): void {
  try {
    localStorage.setItem(VOICE_INFO_KEY, "1")
  } catch {
    // Abaikan bila localStorage diblokir.
  }
}

function LoadingSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2 py-2">
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-3/4" />
    </div>
  )
}

function SyncBanner({ sync, dbReady }: { sync: SearchSnapshot["sync"]; dbReady: boolean }) {
  const state = sync?.state ?? "idle"
  if (state === "opening" && !dbReady) {
    return (
      <Alert data-role="sync-banner" aria-live="polite" className="my-2 flex flex-col items-stretch gap-2">
        <AlertDescription className="text-foreground">Menyiapkan database…</AlertDescription>
        <Progress value={null} />
      </Alert>
    )
  }
  if (state === "downloading") {
    const loaded = sync?.progress?.loaded ?? 0
    const total = sync?.progress?.total ?? null
    const label =
      total !== null
        ? `Mengunduh database… ${formatMb(loaded)} MB dari ${formatMb(total)} MB`
        : `Mengunduh database… ${formatMb(loaded)} MB`
    return (
      <Alert data-role="sync-banner" aria-live="polite" className="my-2 flex flex-col items-stretch gap-2">
        <AlertDescription className="text-foreground">{label}</AlertDescription>
        <Progress value={total !== null ? loaded : null} max={total ?? 100} />
      </Alert>
    )
  }
  if (state === "offline-fallback") {
    return (
      <Alert data-role="sync-banner" variant="warning" className="my-2">
        <AlertDescription>Offline: memakai database di perangkat.</AlertDescription>
      </Alert>
    )
  }
  if (state === "error" && dbReady) {
    return (
      <Alert data-role="sync-banner" variant="warning" className="my-2">
        <AlertDescription>
          {`Pembaruan database gagal: ${sync?.error ?? "galat"}. Memakai database di perangkat.`}
        </AlertDescription>
      </Alert>
    )
  }
  if (state === "version-mismatch") {
    return (
      <Alert data-role="sync-banner" variant="warning" className="my-2">
        <AlertDescription>Versi database belum cocok dengan daftar kategori; muat ulang nanti.</AlertDescription>
      </Alert>
    )
  }
  return null
}

export function SearchPage({ syncManager: syncProp, dbClient: dbProp, onScan, onPick }: SearchPageProps) {
  const fallbackDb = useMemo(() => (dbProp ? null : createDbClient()), [dbProp])
  const fallbackSync = useMemo(() => (syncProp ? null : createSyncManager()), [syncProp])
  const syncManager = syncProp ?? fallbackSync!
  const dbClient = dbProp ?? fallbackDb!

  const scanEnabled = typeof onScan === "function"
  const pickEnabled = typeof onPick === "function"
  const showScan = !pickEnabled

  const controller = useMemo(
    () => createSearchController({ syncManager, dbClient }),
    [syncManager, dbClient],
  )

  const [snapshot, setSnapshot] = useState<SearchSnapshot>(() => controller.getState())
  const [inputValue, setInputValue] = useState("")
  const [filterText, setFilterText] = useState("")
  const [scanHintVisible, setScanHintVisible] = useState(false)
  const [voiceInfoOpen, setVoiceInfoOpen] = useState(false)
  const [voiceDialogOpen, setVoiceDialogOpen] = useState(false)
  const [voiceTranscript, setVoiceTranscript] = useState("")

  const destroyedRef = useRef(false)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scanHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const voiceSessionRef = useRef<ReturnType<typeof startVoice> | null>(null)
  const voiceRunIdRef = useRef(0)
  const voiceDialogOpenRef = useRef(false)
  const prevDetailIdRef = useRef<unknown>(null)

  const abortVoiceSession = useCallback(() => {
    voiceRunIdRef.current += 1
    const session = voiceSessionRef.current
    if (!session) return
    voiceSessionRef.current = null
    session.abort()
  }, [])

  const hideScanHint = useCallback(() => {
    if (scanHintTimerRef.current !== null) {
      clearTimeout(scanHintTimerRef.current)
      scanHintTimerRef.current = null
    }
    setScanHintVisible(false)
  }, [])

  const showScanHint = useCallback(() => {
    if (scanHintTimerRef.current !== null) {
      clearTimeout(scanHintTimerRef.current)
    }
    flushSync(() => {
      setScanHintVisible(true)
    })
    scanHintTimerRef.current = setTimeout(() => {
      scanHintTimerRef.current = null
      setScanHintVisible(false)
    }, SCAN_HINT_MS)
  }, [])

  const flushSearch = useCallback(
    (value: string) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      void controller.searchQuery(value)
    },
    [controller],
  )

  useEffect(() => {
    destroyedRef.current = false
    setSnapshot(controller.getState())
    const unsubscribe = controller.subscribe((next) => {
      if (destroyedRef.current) return
      const nextDetailId = next.detail?.item.id ?? null
      if (nextDetailId !== prevDetailIdRef.current) {
        prevDetailIdRef.current = nextDetailId
        setFilterText("")
      }
      setSnapshot(next)
    })
    void controller.bootstrap()

    return () => {
      destroyedRef.current = true
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current)
        debounceTimerRef.current = null
      }
      if (scanHintTimerRef.current !== null) {
        clearTimeout(scanHintTimerRef.current)
        scanHintTimerRef.current = null
      }
      abortVoiceSession()
      unsubscribe()
      controller.destroy()
      fallbackDb?.close()
    }
  }, [controller, abortVoiceSession, fallbackDb])

  function checkVoiceReady(): RecognitionCtor | null {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showAppToast({ text: VOICE_OFFLINE_TEXT, variant: "warning" })
      return null
    }
    const Recognition = getRecognition(window)
    if (!Recognition) {
      showAppToast({ text: VOICE_UNSUPPORTED_TEXT, variant: "warning" })
      return null
    }
    return Recognition
  }

  function beginVoiceRecording(Recognition: RecognitionCtor) {
    if (destroyedRef.current) return
    abortVoiceSession()
    const runId = voiceRunIdRef.current
    setVoiceTranscript("")
    voiceDialogOpenRef.current = true
    setVoiceDialogOpen(true)

    const session = startVoice(Recognition, {
      onText(text, isFinal) {
        if (destroyedRef.current || runId !== voiceRunIdRef.current || !voiceDialogOpenRef.current) return
        if (!isFinal) {
          setVoiceTranscript(text)
          return
        }
        abortVoiceSession()
        voiceDialogOpenRef.current = false
        setVoiceDialogOpen(false)
        setVoiceTranscript("")
        if (text) {
          setInputValue(text)
          flushSearch(text)
        }
      },
      onError(message) {
        if (destroyedRef.current || runId !== voiceRunIdRef.current) return
        abortVoiceSession()
        voiceDialogOpenRef.current = false
        setVoiceDialogOpen(false)
        setVoiceTranscript("")
        showAppToast({ text: message, variant: "warning" })
      },
      onEnd() {
        if (destroyedRef.current || runId !== voiceRunIdRef.current) return
        voiceSessionRef.current = null
        voiceDialogOpenRef.current = false
        setVoiceDialogOpen(false)
        setVoiceTranscript("")
      },
    })

    if (destroyedRef.current || runId !== voiceRunIdRef.current) {
      session.abort()
      return
    }
    voiceSessionRef.current = session
  }

  function handleMicClick() {
    hideScanHint()
    const Recognition = checkVoiceReady()
    if (!Recognition) return
    if (!readVoiceInfoSeen()) {
      setVoiceInfoOpen(true)
      return
    }
    beginVoiceRecording(Recognition)
  }

  function handleVoiceInfoStart() {
    saveVoiceInfoSeen()
    setVoiceInfoOpen(false)
    const Recognition = checkVoiceReady()
    if (Recognition) beginVoiceRecording(Recognition)
  }

  function handleVoiceRecordingCancel() {
    abortVoiceSession()
    voiceDialogOpenRef.current = false
    setVoiceDialogOpen(false)
    setVoiceTranscript("")
  }

  function handleInputChange(next: string) {
    setInputValue(next)
    hideScanHint()
    if (debounceTimerRef.current !== null) clearTimeout(debounceTimerRef.current)
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      void controller.searchQuery(next)
    }, DEBOUNCE_MS)
  }

  function handleResetSearch() {
    setInputValue("")
    hideScanHint()
    flushSearch("")
  }

  const scanLabel = scanEnabled ? SCAN_ACTIVE_LABEL : SCAN_LABEL

  return (
    <div className="flex flex-col gap-2 text-foreground">
      <div className="sticky top-0 z-10 border-b border-border bg-background py-2">
        <div className="relative min-w-0">
          <Input
            data-role="search-input"
            type="search"
            autoComplete="off"
            aria-label="Cari kode atau nama komoditas"
            placeholder="Cari nama, merek, atau kode"
            value={inputValue}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                flushSearch(inputValue)
              }
            }}
            className={cn("font-mono tabular-nums", showScan ? "pe-24" : "pe-11")}
          />

          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-role="mic-button"
            title={MIC_LABEL}
            aria-label={MIC_LABEL}
            onClick={handleMicClick}
            className={cn("absolute top-0", showScan ? "end-11" : "end-0")}
          >
            <img src={MIC_ICON_URL} alt="" width={24} height={24} className="size-6 pointer-events-none" />
          </Button>

          {showScan ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-role="scan-button"
              aria-disabled={scanEnabled ? undefined : "true"}
              title={scanLabel}
              aria-label={scanLabel}
              onClick={scanEnabled ? onScan : showScanHint}
              className="pointer-events-auto absolute end-0 top-0"
            >
              <img src={SCAN_ICON_URL} alt="" width={24} height={24} className="size-6 pointer-events-none" />
            </Button>
          ) : null}
        </div>

        {showScan ? (
          <div
            data-role="scan-hint"
            aria-live="polite"
            className={cn(
              "pointer-events-none absolute end-0 top-full mt-1 max-w-full text-sm",
              scanHintVisible && "rounded-lg border border-border bg-popover px-3 py-1.5 text-popover-foreground shadow-sm",
            )}
          >
            {scanHintVisible ? SCAN_HINT_TEXT : ""}
          </div>
        ) : null}
      </div>

      <SyncBanner sync={snapshot.sync} dbReady={snapshot.dbReady} />

      <div className="flex flex-col gap-2">
        {snapshot.dbError ? (
          <Alert data-role="db-error" variant="destructive" className="flex flex-wrap items-center justify-between gap-2">
            <AlertDescription>{`Database belum bisa dibuka: ${snapshot.dbError}`}</AlertDescription>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-role="retry-db"
              onClick={() => void controller.retryDatabase()}
            >
              Coba lagi
            </Button>
          </Alert>
        ) : null}

        {snapshot.hierarchyState === "error" ? (
          <Alert data-role="hierarchy-error" variant="warning" className="flex flex-wrap items-center justify-between gap-2">
            <AlertDescription>{`Daftar kategori belum bisa dimuat: ${snapshot.hierarchyError}`}</AlertDescription>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-role="retry-hierarchy"
              onClick={() => void controller.retryHierarchy()}
            >
              Coba lagi
            </Button>
          </Alert>
        ) : null}

        {snapshot.query !== "" ? (
          <>
            {snapshot.searchState === "loading" ? <LoadingSkeleton label="Mencari…" /> : null}
            {snapshot.searchState === "error" ? (
              <Alert variant="destructive">
                <AlertDescription>{`Pencarian gagal: ${snapshot.searchError}`}</AlertDescription>
              </Alert>
            ) : null}
            {snapshot.searchState === "ready" && snapshot.results.length === 0 ? (
              <Empty data-role="empty" className="py-6">
                <EmptyHeader>
                  <EmptyTitle>{`Tidak ada hasil untuk "${snapshot.query}".`}</EmptyTitle>
                </EmptyHeader>
                <EmptyContent>
                  <Button type="button" variant="outline" onClick={handleResetSearch}>
                    Reset pencarian
                  </Button>
                </EmptyContent>
              </Empty>
            ) : null}
            {snapshot.searchState === "ready" && snapshot.results.length > 0 ? (
              <>
                {snapshot.resultsTruncated ? (
                  <p data-role="truncated-note" className="py-1 text-xs text-muted-foreground">
                    {`Menampilkan ${snapshot.results.length} hasil pertama. Persempit kata kunci untuk hasil lebih tepat.`}
                  </p>
                ) : null}
                <ResultList
                  items={snapshot.results}
                  query={snapshot.query}
                  onOpenDetail={(card) => void controller.openKualitas(card)}
                  onPick={onPick}
                />
              </>
            ) : null}
          </>
        ) : (
          <>
            {snapshot.currentKode !== null ? (
              <Breadcrumb data-role="breadcrumbs" aria-label="Jejak kategori" className="py-1">
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      data-role="crumb-root"
                      onClick={() => void controller.selectHierarchy(null)}
                    >
                      Semua kelompok
                    </Button>
                  </BreadcrumbItem>
                  {snapshot.breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === snapshot.breadcrumbs.length - 1
                    const label = `${crumb.kode} ${String(crumb.nama ?? "")}`
                    return (
                      <Fragment key={crumb.kode}>
                        <BreadcrumbSeparator />
                        <BreadcrumbItem>
                          {isLast ? (
                            <BreadcrumbPage className="px-1 font-medium text-foreground">{label}</BreadcrumbPage>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="text-left"
                              onClick={() => void controller.selectHierarchy(crumb.kode)}
                            >
                              {label}
                            </Button>
                          )}
                        </BreadcrumbItem>
                      </Fragment>
                    )
                  })}
                </BreadcrumbList>
              </Breadcrumb>
            ) : null}

            {snapshot.hierarchyState === "loading" ? <LoadingSkeleton label="Memuat kategori…" /> : null}
            {snapshot.hierarchyState !== "loading" && snapshot.nodes.length > 0 ? (
              <HierarchyList
                nodes={snapshot.nodes}
                onSelect={(kode) => void controller.selectHierarchy(kode)}
              />
            ) : null}

            {snapshot.komoditasState === "loading" ? <LoadingSkeleton label="Memuat daftar komoditas…" /> : null}
            {snapshot.komoditasState === "error" ? (
              <Alert variant="destructive">
                <AlertDescription>{`Daftar komoditas gagal dimuat: ${snapshot.komoditasError}`}</AlertDescription>
              </Alert>
            ) : null}
            {snapshot.komoditasState === "ready" && snapshot.komoditasItems.length === 0 ? (
              <Empty className="py-6">
                <EmptyHeader>
                  <EmptyTitle>Tidak ada komoditas di kelas ini.</EmptyTitle>
                </EmptyHeader>
              </Empty>
            ) : null}
            {snapshot.komoditasState === "ready" && snapshot.komoditasItems.length > 0 ? (
              <ul className="divide-y divide-border">
                {snapshot.komoditasItems.map((card) => (
                  <KomoditasRow
                    key={String(card.id ?? card.kode_kom)}
                    card={card}
                    query=""
                    onOpenDetail={(item) => void controller.openKualitas(item)}
                  />
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>

      <KualitasSheet
        detail={snapshot.detail}
        query={snapshot.query}
        filterText={filterText}
        onFilterChange={setFilterText}
        onPick={onPick}
        onClose={() => controller.closeKualitas()}
      />

      <VoiceDialog
        infoOpen={voiceInfoOpen}
        recordingOpen={voiceDialogOpen}
        transcript={voiceTranscript}
        onInfoStart={handleVoiceInfoStart}
        onInfoCancel={() => setVoiceInfoOpen(false)}
        onRecordingCancel={handleVoiceRecordingCancel}
      />
    </div>
  )
}
