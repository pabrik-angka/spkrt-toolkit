import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { cn } from "@/lib/utils"
import {
  addArtRow,
  buildExport,
  type Conflict,
  type ConflictChoice,
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  openIdbBackend,
  removeArtRow,
  requestPersistence,
  setCell,
} from "../data/rt-store"
import { copyText, downloadText } from "../data/transfer"
import { applyDismissed, computeRekap, evaluate, loadRuleSet, summarize } from "../domain/rules"
import type { ArtCell, ArtColumn, RtDoc, RuleSet } from "../domain/types"
import { ArtTable } from "./ArtTable"
import { RtConflict } from "./RtConflict"
import { SaveStatus, type StorageState } from "./SaveStatus"

const LEVEL_LABEL: Record<string, string> = { error: "Error", warning: "Peringatan" }
const defaultNow = () => new Date()

const byNomor = (a: RtDoc, b: RtDoc) =>
  Number(a.nomorRt) - Number(b.nomorRt) || (a.nomorRt < b.nomorRt ? -1 : a.nomorRt > b.nomorRt ? 1 : 0)

function defaultStorage(): Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem"> {
  try {
    return globalThis.localStorage
  } catch (error) {
    const fail = () => {
      throw error
    }
    return {
      get length() {
        return fail()
      },
      key: fail,
      getItem: fail,
      setItem: fail,
      removeItem: fail,
    }
  }
}

export interface DokumenSProps {
  openIdb?: typeof openIdbBackend
  storage?: Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">
  loadRules?: typeof loadRuleSet
  now?: () => Date
}

export function DokumenS({
  openIdb = openIdbBackend,
  storage: storageProp,
  loadRules = loadRuleSet,
  now = defaultNow,
}: DokumenSProps) {
  const storage = useMemo(() => storageProp ?? defaultStorage(), [storageProp])
  const initialDate = useMemo(() => now(), []) // hanya untuk periode awal saat mount

  const [tahunText, setTahunText] = useState(() => String(initialDate.getFullYear()))
  const [tahun, setTahun] = useState(() => initialDate.getFullYear())
  const [triwulan, setTriwulan] = useState(() => Math.floor(initialDate.getMonth() / 3) + 1)
  const [periodOk, setPeriodOk] = useState(true)
  const [nomorInput, setNomorInput] = useState("")
  const [rtMsg, setRtMsg] = useState("")
  const [listError, setListError] = useState("")
  const [rulesError, setRulesError] = useState("")
  const [ruleSet, setRuleSet] = useState<RuleSet | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [rtSnapshot, setRtSnapshot] = useState<RtDoc[]>([])
  const [storageState, setStorageState] = useState<StorageState | null>(null)
  const [failNote, setFailNote] = useState("")
  const [retrying, setRetrying] = useState(false)
  const [conflicts, setConflicts] = useState<Conflict<RtDoc>[]>([])
  const [conflictError, setConflictError] = useState("")
  // RT yang pilihan versinya sedang diproses (D-078): ref menolak edit, state menonaktifkan kontrol.
  const [lockedIds, setLockedIds] = useState<ReadonlySet<string>>(() => new Set())
  const lockedRef = useRef(new Set<string>())
  const conflictsRef = useRef<Conflict<RtDoc>[]>([])
  const conflictTokenRef = useRef(0)

  const openIdbRef = useRef(openIdb)
  const loadRulesRef = useRef(loadRules)
  const nowRef = useRef(now)
  const storageRef = useRef(storage)
  openIdbRef.current = openIdb
  loadRulesRef.current = loadRules
  nowRef.current = now
  storageRef.current = storage

  const rtMapRef = useRef(new Map<string, RtDoc>())
  const revRef = useRef(new Map<string, number>())
  const unsavedRef = useRef(new Set<string>())
  const failedRef = useRef(new Set<string>())
  const backendRef = useRef<ReturnType<typeof createFallbackBackend> | null>(null)
  const storeRef = useRef<ReturnType<typeof createRtStore> | null>(null)
  const readyRef = useRef<Promise<void>>(Promise.resolve())
  const queueRef = useRef<Promise<void>>(Promise.resolve())
  const refreshPromiseRef = useRef<Promise<void>>(Promise.resolve())
  const listTokenRef = useRef(0)
  const destroyedRef = useRef(false)
  const persistAskedRef = useRef(false)
  const guardOnRef = useRef(false)
  const currentIdRef = useRef<string | null>(null)
  const periodRef = useRef({ tahun, triwulan, periodOk })

  currentIdRef.current = currentId
  periodRef.current = { tahun, triwulan, periodOk }

  const unloadGuard = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ""
  }, [])

  const syncUnloadGuard = useCallback(() => {
    const need = unsavedRef.current.size > 0 && !destroyedRef.current
    if (need === guardOnRef.current) return
    guardOnRef.current = need
    if (need) window.addEventListener("beforeunload", unloadGuard)
    else window.removeEventListener("beforeunload", unloadGuard)
  }, [unloadGuard])

  const computeStorageState = useCallback((): StorageState | null => {
    if (failedRef.current.size > 0) return "gagal"
    const backend = backendRef.current
    if (!backend) return null
    const s = backend.status()
    return s === "utama" || s === "cadangan" || s === "gagal" ? s : "utama"
  }, [])

  const syncRtsFromRef = useCallback(() => {
    setRtSnapshot([...rtMapRef.current.values()])
    if (currentIdRef.current && !rtMapRef.current.has(currentIdRef.current)) {
      currentIdRef.current = null
      setCurrentId(null)
    }
  }, [])

  const refreshStatus = useCallback(() => {
    if (destroyedRef.current) return
    setStorageState(computeStorageState())
  }, [computeStorageState])

  const loadConflicts = useCallback(async () => {
    const store = storeRef.current
    if (!store) return []
    const token = ++conflictTokenRef.current
    try {
      const found = await store.conflicts()
      if (token !== conflictTokenRef.current || destroyedRef.current) return []
      conflictsRef.current = found
      setConflicts(found)
      return found
    } catch (caught) {
      if (token !== conflictTokenRef.current || destroyedRef.current) return []
      setConflictError(`Salinan cadangan tidak bisa diperiksa: ${(caught as Error | undefined)?.message ?? caught}`)
      return []
    }
  }, [])

  const refreshList = useCallback(
    (nextTahun: number, nextTriwulan: number, nextOk: boolean) => {
      const token = ++listTokenRef.current
      const promise = (async () => {
        await readyRef.current
        if (token !== listTokenRef.current || destroyedRef.current) return
        const store = storeRef.current
        let items: RtDoc[] = []
        let error = ""
        if (nextOk && store) {
          try {
            items = await store.list({ tahun: nextTahun, triwulan: nextTriwulan })
          } catch (caught) {
            error = `Daftar RT tidak bisa dibaca dari penyimpanan: ${(caught as Error | undefined)?.message ?? caught}`
          }
        }
        if (token !== listTokenRef.current || destroyedRef.current) return
        setListError(error)
        const fromStore = new Set(items.map((rt) => rt.id))
        for (const rt of items) {
          if (!unsavedRef.current.has(rt.id)) rtMapRef.current.set(rt.id, rt)
        }
        for (const [id, rt] of [...rtMapRef.current]) {
          if (unsavedRef.current.has(id)) continue
          const samePeriod = rt.tahun === nextTahun && rt.triwulan === nextTriwulan
          if (!samePeriod || (!error && nextOk && !fromStore.has(id))) {
            rtMapRef.current.delete(id)
          }
        }
        syncRtsFromRef()
        const found = await loadConflicts()
        if (token !== listTokenRef.current || destroyedRef.current || !nextOk || !store) return
        // Id diakui hanya bila versi utama memang tampil bersama kotak bentrok (D-079).
        for (const { id, utama } of found) {
          const shown = rtMapRef.current.get(id)
          if (!shown || unsavedRef.current.has(id)) continue
          if (utama.tahun !== nextTahun || utama.triwulan !== nextTriwulan) continue
          if (JSON.stringify([shown.art, shown.dicek]) === JSON.stringify([utama.art, utama.dicek])) {
            store.acknowledge(id)
          }
        }
      })()
      refreshPromiseRef.current = promise
      return promise
    },
    [loadConflicts, syncRtsFromRef],
  )

  const reloadPeriod = useCallback(async () => {
    const period = periodRef.current
    void refreshList(period.tahun, period.triwulan, period.periodOk)
    // Ganti periode di tengah jalan membuat muat ulang baru: tunggu yang terakhir.
    let pending: Promise<void>
    do {
      pending = refreshPromiseRef.current
      await pending
    } while (pending !== refreshPromiseRef.current)
  }, [refreshList])

  const setLocked = useCallback((id: string, locked: boolean) => {
    if (locked) lockedRef.current.add(id)
    else lockedRef.current.delete(id)
    setLockedIds(new Set(lockedRef.current))
  }, [])

  // Simpan yang berakhir di cadangan bisa berarti IndexedDB sudah pulih dengan isi berbeda (D-079):
  // tampilkan versi utama dan kotak bentrok tanpa muat ulang halaman.
  const showHeldConflict = useCallback(
    async (id: string) => {
      const found = await storeRef.current?.conflicts().catch(() => [])
      if (destroyedRef.current || unsavedRef.current.has(id) || !found?.some((item) => item.id === id)) return false
      setLocked(id, true)
      try {
        setConflictError("")
        await reloadPeriod()
      } finally {
        setLocked(id, false)
      }
      return true
    },
    [reloadPeriod, setLocked],
  )

  const runSave = useCallback(
    async (id: string) => {
      const rt = rtMapRef.current.get(id)
      const store = storeRef.current
      if (!rt || !store || destroyedRef.current) return
      const startRev = revRef.current.get(id) ?? 0
      if (!persistAskedRef.current) {
        persistAskedRef.current = true
        void requestPersistence()
      }
      try {
        const saved = await store.save(rt)
        const latest = rtMapRef.current.get(id)
        if (latest) {
          rtMapRef.current.set(id, { ...latest, dibuat: saved.dibuat, diubah: saved.diubah })
          syncRtsFromRef()
        }
        failedRef.current.delete(id)
        if ((revRef.current.get(id) ?? 0) === startRev) {
          unsavedRef.current.delete(id)
        }
        const shown = backendRef.current?.status() === "cadangan" && (await showHeldConflict(id))
        // Kotak bentrok menampilkan jumlah baris dan waktu versi utama: segarkan sesudah disimpan.
        if (!shown && conflictsRef.current.some((item) => item.id === id)) await loadConflicts()
      } catch {
        failedRef.current.add(id)
      }
      syncUnloadGuard()
      refreshStatus()
    },
    [loadConflicts, refreshStatus, showHeldConflict, syncRtsFromRef, syncUnloadGuard],
  )

  const enqueue = useCallback((task: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(task, task)
    return queueRef.current
  }, [])

  const touch = useCallback(
    (id: string) => {
      revRef.current.set(id, (revRef.current.get(id) ?? 0) + 1)
      unsavedRef.current.add(id)
      syncUnloadGuard()
      void enqueue(() => runSave(id))
    },
    [enqueue, runSave, syncUnloadGuard],
  )

  useEffect(() => {
    destroyedRef.current = false

    const init = async () => {
      let primary = null
      try {
        primary = await openIdbRef.current()
      } catch {
        primary = null
      }
      if (destroyedRef.current) return
      const backend = createFallbackBackend(primary, createLocalStorageBackend(storageRef.current))
      backendRef.current = backend
      storeRef.current = createRtStore(backend, { now: () => nowRef.current() })
      try {
        await backend.heal()
      } catch {
        // heal hanya memulihkan salinan cadangan
      }
      refreshStatus()
    }

    readyRef.current = init()
    queueRef.current = readyRef.current

    void (async () => {
      try {
        const loaded = await loadRulesRef.current()
        if (!destroyedRef.current) setRuleSet(loaded)
      } catch (error) {
        if (!destroyedRef.current) {
          setRulesError(String((error as Error | undefined)?.message ?? error))
        }
      }
    })()

    const { tahun: y, triwulan: q, periodOk: ok } = periodRef.current
    void refreshList(y, q, ok)

    return () => {
      destroyedRef.current = true
      if (guardOnRef.current) {
        window.removeEventListener("beforeunload", unloadGuard)
        guardOnRef.current = false
      }
    }
  }, [refreshList, refreshStatus, unloadGuard])

  const analyze = useCallback(
    (rt: RtDoc) => {
      if (!ruleSet) return null
      const findings = applyDismissed(evaluate(ruleSet, rt), rt.dicek)
      return { findings, total: summarize(findings), rekap: computeRekap(ruleSet, rt) }
    },
    [ruleSet],
  )

  const countText = useCallback(
    (rt: RtDoc) => {
      const result = analyze(rt)
      if (result) return `${result.total.error} error, ${result.total.warning} peringatan`
      return rulesError ? "aturan belum termuat" : "memeriksa..."
    },
    [analyze, rulesError],
  )

  const exportTargets = useCallback(() => {
    const ids = new Set(unsavedRef.current)
    if (currentIdRef.current) ids.add(currentIdRef.current)
    return [...ids].map((id) => rtMapRef.current.get(id)).filter((rt): rt is RtDoc => Boolean(rt))
  }, [])

  function handleDownloadFail() {
    const rts = exportTargets()
    downloadText(rts.length === 1 ? `lembar-bantu-${rts[0].id}.json` : "lembar-bantu-cadangan.json", buildExport(rts, now))
    setFailNote("Berkas diunduh. Simpan di tempat yang aman.")
  }

  async function handleCopyFail() {
    const ok = await copyText(buildExport(exportTargets(), now))
    setFailNote(ok ? "Teks cadangan disalin." : "Tidak bisa menyalin. Pakai tombol unduh.")
  }

  async function handleRetrySave() {
    setRetrying(true)
    await enqueue(async () => {
      for (const id of [...unsavedRef.current]) {
        await runSave(id)
      }
    })
    if (destroyedRef.current) return
    setRetrying(false)
    setFailNote(failedRef.current.size > 0 ? "Simpan ulang masih gagal. Unduh atau salin cadangannya." : "")
  }

  function handlePeriodChange(nextTahunText: string, nextTriwulanValue: number) {
    setConflictError("")
    setTahunText(nextTahunText)
    const trimmed = nextTahunText.trim()
    const year = Number(trimmed)
    const ok = trimmed !== "" && Number.isInteger(year) && year >= 2000 && year <= 2100
    const effectiveTahun = ok ? year : tahun
    setPeriodOk(ok)
    if (ok) setTahun(year)
    setTriwulan(nextTriwulanValue)
    currentIdRef.current = null
    setCurrentId(null)
    setRtMsg(ok ? "" : "Isi tahun antara 2000 dan 2100.")
    void refreshList(effectiveTahun, nextTriwulanValue, ok)
  }

  async function handleAddRt() {
    const nomor = nomorInput.trim()
    if (!periodOk) {
      setRtMsg("Isi tahun antara 2000 dan 2100 lebih dulu.")
      return
    }
    if (!/^\d{1,3}$/.test(nomor)) {
      setRtMsg("Nomor RT harus 1 sampai 3 angka.")
      return
    }
    await readyRef.current
    await refreshPromiseRef.current
    if (destroyedRef.current) return
    const exists = [...rtMapRef.current.values()].some(
      (rt) => rt.tahun === tahun && rt.triwulan === triwulan && Number(rt.nomorRt) === Number(nomor),
    )
    if (exists) {
      setRtMsg(`RT ${nomor} sudah ada untuk triwulan ini.`)
      return
    }
    const rt = createRt({ tahun, triwulan, nomorRt: nomor, now })
    rtMapRef.current.set(rt.id, rt)
    setNomorInput("")
    setRtMsg("")
    currentIdRef.current = rt.id
    setCurrentId(rt.id)
    syncRtsFromRef()
    touch(rt.id)
  }

  const mutateCurrent = useCallback(
    (fn: (rt: RtDoc) => RtDoc) => {
      const id = currentIdRef.current
      if (!id || lockedRef.current.has(id)) return
      const rt = rtMapRef.current.get(id)
      if (!rt) return
      const next = fn(rt)
      rtMapRef.current.set(id, next)
      syncRtsFromRef()
      touch(id)
    },
    [syncRtsFromRef, touch],
  )

  const handleCellChange = useCallback(
    (rowIndex: number, col: ArtColumn, nextValue: ArtCell) => {
      mutateCurrent((rt) => setCell(rt, rowIndex, col, nextValue))
    },
    [mutateCurrent],
  )

  const handleRemoveRow = useCallback(
    (rowIndex: number) => {
      mutateCurrent((rt) => removeArtRow(rt, rowIndex))
    },
    [mutateCurrent],
  )

  function handleDownloadConflict(rt: RtDoc) {
    downloadText(`lembar-bantu-cadangan-${rt.id}.json`, buildExport([rt], now))
  }

  function handleResolve(id: string, pilihan: ConflictChoice) {
    setLocked(id, true)
    void enqueue(async () => {
      try {
        const store = storeRef.current
        if (!store || destroyedRef.current || unsavedRef.current.has(id)) return
        let error = ""
        try {
          await store.resolve(id, pilihan)
        } catch (caught) {
          error = `Pilihan versi gagal disimpan: ${(caught as Error | undefined)?.message ?? caught}`
        }
        if (destroyedRef.current) return
        setConflictError(error)
        await reloadPeriod()
        refreshStatus()
      } finally {
        setLocked(id, false)
      }
    })
  }

  const visibleRts = useMemo(
    () =>
      periodOk
        ? rtSnapshot.filter((rt) => rt.tahun === tahun && rt.triwulan === triwulan).sort(byNomor)
        : [],
    [periodOk, rtSnapshot, tahun, triwulan],
  )

  const currentRt = currentId ? (rtSnapshot.find((rt) => rt.id === currentId) ?? null) : null
  const visibleConflicts = periodOk
    ? conflicts.filter(({ utama }) => utama.tahun === tahun && utama.triwulan === triwulan)
    : []
  const currentAnalysis = currentRt ? analyze(currentRt) : null
  const openFindings = currentAnalysis ? currentAnalysis.findings.filter((f) => !f.dicek) : []
  const orderedFindings = [
    ...openFindings.filter((f) => f.level === "error"),
    ...openFindings.filter((f) => f.level !== "error"),
  ]

  return (
    <div className="flex flex-col gap-4 py-2 text-foreground">
      <h2 className="font-heading text-base font-semibold">Dokumen S: Keterangan ART (Blok IV.1)</h2>

      <SaveStatus
        state={storageState}
        failNote={failNote}
        retrying={retrying}
        onDownload={handleDownloadFail}
        onCopy={() => void handleCopyFail()}
        onRetry={() => void handleRetrySave()}
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="s-tahun-input" className="text-sm font-medium">
            Tahun
          </label>
          <Input
            id="s-tahun-input"
            data-role="s-tahun"
            type="number"
            min={2000}
            max={2100}
            step={1}
            inputMode="numeric"
            aria-label="Tahun"
            value={tahunText}
            onChange={(event) => handlePeriodChange(event.target.value, triwulan)}
            className="w-28 font-mono tabular-nums"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="s-triwulan-select" className="text-sm font-medium">
            Triwulan
          </label>
          <NativeSelect
            id="s-triwulan-select"
            data-role="s-triwulan"
            aria-label="Triwulan"
            value={String(triwulan)}
            onChange={(event) => handlePeriodChange(tahunText, Number(event.target.value))}
            className="w-36"
          >
            {[1, 2, 3, 4].map((q) => (
              <NativeSelectOption key={q} value={String(q)}>
                {`Triwulan ${q}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="s-rt-nomor-input" className="text-sm font-medium">
            Nomor RT
          </label>
          <Input
            id="s-rt-nomor-input"
            data-role="s-rt-nomor"
            type="text"
            maxLength={3}
            placeholder="mis. 03"
            inputMode="numeric"
            autoComplete="off"
            value={nomorInput}
            onChange={(event) => setNomorInput(event.target.value)}
            className="w-28 font-mono tabular-nums"
          />
        </div>
        <Button type="button" data-role="s-rt-add" className="min-w-11" onClick={() => void handleAddRt()}>
          Tambah RT
        </Button>
      </div>

      <Alert data-role="s-rt-msg" role="status" variant="warning" className={cn(!rtMsg && "hidden")} hidden={!rtMsg}>
        <AlertDescription>{rtMsg}</AlertDescription>
      </Alert>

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
          disabled={unsavedRef.current.has(conflict.id) || lockedIds.has(conflict.id)}
          onDownload={handleDownloadConflict}
          onResolve={handleResolve}
        />
      ))}

      <ul data-role="s-rt-list" className="flex flex-col gap-2">
        {visibleRts.map((rt) => {
          const active = rt.id === currentId
          return (
            <li key={rt.id}>
              <Button
                type="button"
                variant={active ? "secondary" : "outline"}
                data-role="s-rt-open"
                data-id={rt.id}
                aria-current={active ? "true" : undefined}
                onClick={() => {
                  currentIdRef.current = rt.id
                  setCurrentId(rt.id)
                }}
                className={cn(
                  "h-auto w-full justify-between gap-2 py-2.5 text-left whitespace-normal",
                  active && "border-primary",
                )}
              >
                <span className="font-semibold">{`RT ${rt.nomorRt}`}</span>
                <span className="text-sm font-normal text-muted-foreground">{countText(rt)}</span>
              </Button>
            </li>
          )
        })}
      </ul>

      {visibleRts.length === 0 && periodOk && listError === "" ? (
        <Empty data-role="s-rt-empty" className="border py-6">
          <EmptyHeader>
            <EmptyTitle className="text-sm font-normal">Belum ada RT untuk triwulan ini.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : null}

      <section data-role="s-detail" className={cn("flex flex-col gap-3", !currentRt && "hidden")} hidden={!currentRt}>
        {currentRt ? (
          <>
            <h3 data-role="s-rt-title" className="font-heading text-base font-semibold">
              {`RT ${currentRt.nomorRt} - Triwulan ${currentRt.triwulan} ${currentRt.tahun}`}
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

            <fieldset disabled={lockedIds.has(currentRt.id)} className="flex min-w-0 flex-col gap-3">
              <ArtTable
                rtId={currentRt.id}
                rows={currentRt.art}
                onCellChange={handleCellChange}
                onRemoveRow={handleRemoveRow}
              />

              <Button
                type="button"
                data-role="s-art-add"
                className="min-w-11 self-start"
                onClick={() => mutateCurrent(addArtRow)}
              >
                Tambah ART
              </Button>
            </fieldset>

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
                              <Badge variant={isError ? "destructive" : "warning"}>
                                {LEVEL_LABEL[finding.level] ?? finding.level}
                              </Badge>
                              <span>{finding.message}</span>
                            </AlertDescription>
                            {!isError ? (
                              <Button
                                type="button"
                                variant="outline"
                                data-role="s-finding-dismiss"
                                disabled={lockedIds.has(currentRt.id)}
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
    </div>
  )
}
