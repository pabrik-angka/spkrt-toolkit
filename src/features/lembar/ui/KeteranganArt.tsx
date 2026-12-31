import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { cn } from "@/lib/utils"
import { createKeyStore } from "@/services/gemini/key-store"
import { addArtRow, buildExport, removeArtRow, setCell } from "../data/rt-store"
import { downloadText } from "../data/transfer"
import { ART_COLUMNS, UNREADABLE } from "../domain/art-model"
import { readArt as readArtDefault } from "../domain/art-reader"
import { computeRekap, summarize } from "../domain/rules"
import { TAHUN } from "../domain/ruta"
import type { ArtCell, ArtColumn, ArtRow, ArtTarget, RtDoc } from "../domain/types"
import { ArtScan } from "./ArtScan"
import { ArtTable } from "./ArtTable"
import { useLembarInternal } from "./LembarProvider"
import { FindingText } from "./Ringkasan"
import { RtConflict } from "./RtConflict"
import { SaveStatus } from "./SaveStatus"

const LEVEL_LABEL: Record<string, string> = { error: "Error", warning: "Peringatan" }

/** Judul halaman yang menempel di bawah header aplikasi (tinggi header 4rem). */
export function PageTitle({ className, children }: { className?: string; children: string }) {
  return (
    <h2
      data-role="page-title"
      className={cn(
        "sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 bg-background px-3 py-2 font-heading text-base font-semibold",
        className,
      )}
    >
      {children}
    </h2>
  )
}

export interface KeteranganArtProps {
  readArt?: typeof readArtDefault
  keyStore?: ReturnType<typeof createKeyStore>
  /** Sel yang diminta dari halaman lain (Ringkasan); dipakai sekali lalu dilaporkan lewat onTargetDone. */
  target?: ArtTarget | null
  onTargetDone?: () => void
}

/** Fokus ke satu sel tabel ART dan gulir ke tengah layar agar lolos dari header dan judul sticky. */
function focusArtCell(root: HTMLElement | null, row: number, col: ArtColumn) {
  const cell = root?.querySelector<HTMLElement>(
    `[data-role="s-art-row"][data-row="${row}"] [data-role="s-cell-${col}"]`,
  )
  if (!cell) return
  cell.focus({ preventScroll: true })
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  cell.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" })
}

/** Hasil scan yang belum dikonfirmasi: hanya di memori layar (D-054), tidak pernah ditulis sebelum disimpan. */
type Draft = { id: string; art: ArtRow[]; failed: boolean }

export function KeteranganArt({
  readArt = readArtDefault,
  keyStore: keyStoreProp,
  target,
  onTargetDone,
}: KeteranganArtProps) {
  const lembar = useLembarInternal()
  const rootRef = useRef<HTMLDivElement>(null)
  const {
    triwulan,
    rts,
    currentId,
    conflicts,
    lockedIds,
    importing,
    ruleSet,
    rulesError,
    listError,
    conflictError,
    nomorBentrok,
    setDraftGuard,
    setFailedDraft,
  } = lembar
  // Handler tabel tetap stabil: selalu membaca antarmuka provider terbaru lewat ref.
  const lembarRef = useRef(lembar)
  lembarRef.current = lembar

  const keyStore = useMemo(() => keyStoreProp ?? createKeyStore(lembar.storage), [keyStoreProp, lembar.storage])
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef<Draft | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const updateDraft = useCallback(
    (next: Draft | null) => {
      draftRef.current = next
      setDraft(next)
      setDraftGuard(Boolean(next), () => updateDraft(null))
      setFailedDraft(next?.failed ? { id: next.id, art: next.art } : null)
    },
    [setDraftGuard, setFailedDraft],
  )

  useEffect(
    () => () => {
      setDraftGuard(false)
      setFailedDraft(null)
    },
    [setDraftGuard, setFailedDraft],
  )

  const analyze = useCallback(
    (rt: RtDoc) => {
      if (!ruleSet) return null
      const findings = lembarRef.current.findings(rt)
      return { findings, total: summarize(findings), rekap: computeRekap(ruleSet, rt) }
    },
    [ruleSet],
  )

  function saveDraft() {
    setConfirmOpen(false)
    const held = draftRef.current
    if (!held || lembar.isBlocked(held.id)) return
    const rt = lembar.getRt(held.id)
    if (!rt) return
    void lembar.saveRtWith(
      { ...rt, art: held.art, dicek: [] },
      {
        onSaved: () => {
          if (draftRef.current?.id === held.id) updateDraft(null)
        },
        onFail: () => {
          if (draftRef.current?.id === held.id) updateDraft({ ...held, failed: true })
        },
      },
    )
  }

  async function handleRetrySave() {
    if (draftRef.current?.failed) saveDraft()
    await lembar.retrySave()
  }

  const mutateCurrent = useCallback((fn: (rt: RtDoc) => RtDoc) => {
    const api = lembarRef.current
    const id = api.getCurrentId()
    if (id) api.updateRt(id, fn)
  }, [])

  // Selama ada draf, suntingan tabel hanya mengubah draf.
  const mutateShown = useCallback(
    (fn: (rt: RtDoc) => RtDoc) => {
      const api = lembarRef.current
      const held = draftRef.current
      if (!held || held.id !== api.getCurrentId()) {
        mutateCurrent(fn)
        return
      }
      const rt = api.getRt(held.id)
      if (!rt || api.isLocked(held.id)) return
      updateDraft({ ...held, art: fn({ ...rt, art: held.art, dicek: [] }).art })
    },
    [mutateCurrent, updateDraft],
  )

  useEffect(() => {
    if (draftRef.current && draftRef.current.id !== currentId) updateDraft(null)
  }, [currentId, updateDraft])

  const handleCellChange = useCallback(
    (rowIndex: number, col: ArtColumn, nextValue: ArtCell) => {
      mutateShown((rt) => setCell(rt, rowIndex, col, nextValue))
    },
    [mutateShown],
  )

  const handleRemoveRow = useCallback(
    (rowIndex: number) => {
      mutateShown((rt) => removeArtRow(rt, rowIndex))
    },
    [mutateShown],
  )

  // Berjalan sesudah tabel ada di DOM, juga saat halaman ini baru pertama kali dipasang.
  useEffect(() => {
    if (!target) return
    if (target.rtId === currentId) focusArtCell(rootRef.current, target.row, target.col)
    onTargetDone?.()
  }, [target, currentId, onTargetDone])

  function handleDownloadConflict(rt: RtDoc) {
    downloadText(`lembar-bantu-cadangan-${rt.id}.json`, buildExport([rt], lembar.now))
  }

  const currentRt = currentId ? (rts.find((rt) => rt.id === currentId) ?? null) : null
  const visibleConflicts = conflicts.filter(({ utama }) => utama.tahun === TAHUN && utama.triwulan === triwulan)
  const isDraft = Boolean(currentRt && draft?.id === currentRt.id)
  const shownRt = currentRt && draft && isDraft ? { ...currentRt, art: draft.art, dicek: [] } : currentRt
  const scanBlocked = currentRt
    ? importing ||
      lockedIds.has(currentRt.id) ||
      lembar.isUnsaved(currentRt.id) ||
      conflicts.some((item) => item.id === currentRt.id)
    : true
  const currentAnalysis = shownRt ? analyze(shownRt) : null
  const unreadableCount = shownRt
    ? shownRt.art.reduce((sum, row) => sum + ART_COLUMNS.filter((col) => row[col] === UNREADABLE).length, 0)
    : 0
  const openFindings = currentAnalysis ? currentAnalysis.findings.filter((f) => !f.dicek) : []
  const orderedFindings = [
    ...openFindings.filter((f) => f.level === "error"),
    ...openFindings.filter((f) => f.level !== "error"),
  ]

  return (
    <div ref={rootRef} className="flex flex-col gap-4 py-2 text-foreground">
      <PageTitle className="-mx-3">Keterangan ART (Blok IV.1)</PageTitle>

      <SaveStatus
        state={draft?.failed ? "gagal" : lembar.storageState}
        failNote={lembar.failNote}
        retrying={lembar.retrying}
        onDownload={lembar.downloadFail}
        onCopy={() => void lembar.copyFail()}
        onRetry={() => void handleRetrySave()}
      />

      {lembar.exportReminder ? (
        <Alert data-role="s-export-reminder" role="status" variant="warning">
          <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
            <Badge variant="warning">{LEVEL_LABEL.warning}</Badge>
            <span>Ekspor cadangan agar data tidak hilang (tombol Cadangan di menu).</span>
          </AlertDescription>
        </Alert>
      ) : null}

      {nomorBentrok.length > 0 ? (
        <Alert data-role="s-nomor-bentrok" role="status" variant="warning">
          <AlertDescription>
            {`Nomor RT bentrok pada dokumen: ${nomorBentrok.join(", ")}. Semua dokumen tetap disimpan dan tidak digabung atau dihapus otomatis. Periksa daftar RT pada triwulan terkait.`}
          </AlertDescription>
        </Alert>
      ) : null}

      <Alert
        data-role="s-list-error"
        role="alert"
        variant="destructive"
        className={cn(!listError && "hidden")}
        hidden={!listError}
      >
        <AlertDescription>{listError}</AlertDescription>
      </Alert>

      {conflictError ? (
        <Alert data-role="s-conflict-error" role="alert" variant="destructive">
          <AlertDescription>{conflictError}</AlertDescription>
        </Alert>
      ) : null}

      {visibleConflicts.map((conflict) => (
        <RtConflict
          key={conflict.id}
          conflict={conflict}
          disabled={importing || lembar.isUnsaved(conflict.id) || lockedIds.has(conflict.id)}
          onDownload={handleDownloadConflict}
          onResolve={lembar.resolve}
        />
      ))}

      {!currentRt && listError === "" ? (
        <Empty data-role="s-rt-empty" className="border py-6">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-normal">Pilih atau tambah RUTA lewat menu.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}

      <section data-role="s-detail" className={cn("flex flex-col gap-3", !currentRt && "hidden")} hidden={!currentRt}>
        {currentRt ? (
          <>
            <h3 data-role="s-rt-title" className="font-heading text-base font-semibold">
              {`RUTA ${currentRt.nomorRt} - Triwulan ${currentRt.triwulan} ${currentRt.tahun}`}
            </h3>

            <p data-role="s-summary" className="text-sm font-semibold">
              {currentAnalysis
                ? `${currentAnalysis.total.error} error, ${currentAnalysis.total.warning} peringatan`
                : rulesError
                  ? "Temuan tidak tersedia"
                  : "Memuat aturan..."}
            </p>

            <Alert
              data-role="s-rules-error"
              role="alert"
              variant="destructive"
              className={cn(!(rulesError && !ruleSet) && "hidden")}
              hidden={!(rulesError && !ruleSet)}
            >
              <AlertDescription>
                {rulesError
                  ? `Aturan pemeriksaan gagal dimuat (${rulesError}). Tabel tetap bisa diisi dan tersimpan, tetapi temuan dan rekap belum tersedia. Muat ulang halaman untuk mencoba lagi.`
                  : ""}
              </AlertDescription>
            </Alert>

            <ArtScan
              key={currentRt.id}
              rowCount={shownRt?.art.length ?? 0}
              disabled={scanBlocked}
              readArt={readArt}
              keyStore={keyStore}
              onDraft={(rows) => {
                const api = lembarRef.current
                if (api.isImporting()) return
                if (api.getCurrentId() === currentRt.id) updateDraft({ id: currentRt.id, art: rows, failed: false })
              }}
            />

            <fieldset disabled={importing || lockedIds.has(currentRt.id)} className="flex min-w-0 flex-col gap-3">
              <ArtTable
                rtId={isDraft ? `${currentRt.id}-draft` : currentRt.id}
                rows={shownRt?.art ?? []}
                onCellChange={handleCellChange}
                onRemoveRow={handleRemoveRow}
              />

              <Button
                type="button"
                data-role="s-art-add"
                className="min-w-11 self-start"
                onClick={() => mutateShown(addArtRow)}
              >
                Tambah ART
              </Button>
            </fieldset>

            {isDraft ? (
              <Alert
                data-role="s-scan-draft"
                role="status"
                variant="warning"
                className="flex flex-col gap-2 border-l-4 border-l-warning bg-card"
              >
                <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
                  <Badge variant="warning">{LEVEL_LABEL.warning}</Badge>
                  <span>Hasil scan belum disimpan. Periksa terhadap dokumen, lalu simpan.</span>
                </AlertDescription>
                <Button
                  type="button"
                  data-role="s-scan-save"
                  disabled={scanBlocked}
                  className="self-start"
                  onClick={() => setConfirmOpen(true)}
                >
                  Simpan hasil scan
                </Button>
              </Alert>
            ) : null}

            {currentAnalysis ? (
              <>
                <section className="flex flex-col gap-2">
                  <h4 className="font-heading text-sm font-semibold">Rekap keterangan RT</h4>
                  <ul data-role="s-rekap" className="flex flex-col gap-1.5 text-sm">
                    {currentAnalysis.rekap.map((item) => (
                      <li
                        key={item.id}
                        data-role="s-rekap-item"
                        data-id={item.id}
                        className="rounded-lg border border-border bg-muted px-3 py-2 text-foreground"
                      >
                        {`${item.label}: ${item.jumlah}${item.tidakPasti > 0 ? ` (+${item.tidakPasti} belum pasti)` : ""}`}
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="flex flex-col gap-2">
                  <h4 className="font-heading text-sm font-semibold">Temuan</h4>
                  <div data-role="s-findings" className="flex flex-col gap-2">
                    {orderedFindings.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Tidak ada temuan.</p>
                    ) : (
                      orderedFindings.map((finding) => {
                        const isError = finding.level === "error"
                        const { col } = finding
                        return (
                          <Alert
                            key={finding.key}
                            data-role="s-finding"
                            data-level={finding.level}
                            data-key={finding.key}
                            variant={isError ? "destructive" : "warning"}
                            className={cn(
                              "flex flex-col gap-2 border-l-4 bg-card",
                              isError ? "border-l-destructive" : "border-l-warning",
                            )}
                          >
                            <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
                              <FindingText
                                finding={finding}
                                goRole="s-finding-go"
                                onGo={
                                  col && (shownRt?.art.length ?? 0) > 0
                                    ? () => focusArtCell(rootRef.current, finding.row ?? 0, col)
                                    : undefined
                                }
                              />
                            </AlertDescription>
                            {!isError ? (
                              <Button
                                type="button"
                                variant="outline"
                                data-role="s-finding-dismiss"
                                disabled={isDraft || importing || lockedIds.has(currentRt.id)}
                                className="min-w-11 self-start"
                                onClick={() =>
                                  mutateCurrent((value) => ({
                                    ...value,
                                    dicek: value.dicek.includes(finding.key)
                                      ? value.dicek
                                      : [...value.dicek, finding.key],
                                  }))
                                }
                              >
                                Sudah dicek
                              </Button>
                            ) : null}
                          </Alert>
                        )
                      })
                    )}
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : null}
      </section>

      <Dialog open={confirmOpen && isDraft} onOpenChange={setConfirmOpen}>
        <DialogContent data-role="s-scan-confirm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Simpan hasil scan?</DialogTitle>
            <DialogDescription data-role="s-scan-confirm-summary">
              {`${shownRt?.art.length ?? 0} baris, ${unreadableCount} sel belum terbaca, `}
              {currentAnalysis
                ? `${currentAnalysis.total.error} error, ${currentAnalysis.total.warning} peringatan.`
                : "temuan belum tersedia."}
              {" Semua baris lama RT ini akan diganti."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" data-role="s-scan-confirm-back" onClick={() => setConfirmOpen(false)}>
              Kembali periksa
            </Button>
            <Button type="button" data-role="s-scan-confirm-ok" disabled={scanBlocked} onClick={saveDraft}>
              Sudah sesuai, simpan
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
