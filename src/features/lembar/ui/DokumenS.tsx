import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { cn } from "@/lib/utils"
import { createKeyStore } from "@/services/gemini/key-store"
import {
  addArtRow,
  buildExport,
  type Conflict,
  type ConflictChoice,
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  ImportError,
  openIdbBackend,
  removeArtRow,
  requestPersistence,
  setCell,
} from "../data/rt-store"
import { copyText, downloadText } from "../data/transfer"
import { ART_COLUMNS, UNREADABLE } from "../domain/art-model"
import { readArt as readArtDefault } from "../domain/art-reader"
import { applyDismissed, computeRekap, evaluate, loadRuleSet, summarize } from "../domain/rules"
import type { ArtCell, ArtColumn, ArtRow, RtDoc, RuleSet } from "../domain/types"
import { ArtScan } from "./ArtScan"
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
  readArt?: typeof readArtDefault
  keyStore?: ReturnType<typeof createKeyStore>
}

/** Hasil scan yang belum dikonfirmasi: hanya di memori layar (D-054), tidak pernah ditulis sebelum disimpan. */
type Draft = { id: string; art: ArtRow[]; failed: boolean }

export function DokumenS({
  openIdb = openIdbBackend,
  storage: storageProp,
  loadRules = loadRuleSet,
  now = defaultNow,
  readArt = readArtDefault,
  keyStore: keyStoreProp,
}: DokumenSProps) {
  const storage = useMemo(() => storageProp ?? defaultStorage(), [storageProp])
  const keyStore = useMemo(() => keyStoreProp ?? createKeyStore(storage), [keyStoreProp, storage])
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef<Draft | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // Aksi pindah RT atau periode yang menunggu jawaban "buang draf".
  const [pending, setPending] = useState<{ run: () => void } | null>(null)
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
  // Impor cadangan (T-040): ref menolak edit selama berlangsung, state menonaktifkan kontrol.
  const [importing, setImporting] = useState(false)
  const importingRef = useRef(false)
  const [importResult, setImportResult] = useState<{ text: string; failed: boolean } | null>(null)
  const [exportError, setExportError] = useState("")
  const [exportReminder, setExportReminder] = useState(false)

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
    const need = (unsavedRef.current.size > 0 || Boolean(draftRef.current?.failed)) && !destroyedRef.current
    if (need === guardOnRef.current) return
    guardOnRef.current = need
    if (need) window.addEventListener("beforeunload", unloadGuard)
    else window.removeEventListener("beforeunload", unloadGuard)
  }, [unloadGuard])

  const updateDraft = useCallback(
    (next: Draft | null) => {
      draftRef.current = next
      setDraft(next)
      syncUnloadGuard()
    },
    [syncUnloadGuard],
  )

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
        setExportReminder(true)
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
    const held = draftRef.current
    const stamp = nowRef.current().toISOString()
    return [...ids]
      .map((id) => rtMapRef.current.get(id))
      .filter((rt): rt is RtDoc => Boolean(rt))
      .map((rt) => {
        // diubah = waktu cadangan, agar impor tidak melewatinya sebagai "sama lama" (D-082).
        if (held?.failed && held.id === rt.id) return { ...rt, art: held.art, dicek: [], diubah: stamp }
        return unsavedRef.current.has(rt.id) ? { ...rt, diubah: stamp } : rt
      })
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
    if (draftRef.current?.failed) saveDraft()
    setRetrying(true)
    await enqueue(async () => {
      for (const id of [...unsavedRef.current]) {
        await runSave(id)
      }
    })
    if (destroyedRef.current) return
    setRetrying(false)
    // Draf yang gagal disimpan tidak tercatat di failedRef: periksa juga statusnya.
    const stillFailed = failedRef.current.size > 0 || Boolean(draftRef.current?.failed)
    setFailNote(stillFailed ? "Simpan ulang masih gagal. Unduh atau salin cadangannya." : "")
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
    // Draf baru ditanyakan sesudah nomor lolos validasi, agar tidak terbuang tanpa hasil.
    guardDraft(() => {
      // RT kosong yang dibuat di tengah impor bisa menimpa RT bernomor sama yang baru masuk.
      if (importingRef.current) return
      const rt = createRt({ tahun, triwulan, nomorRt: nomor, now })
      rtMapRef.current.set(rt.id, rt)
      setNomorInput("")
      setRtMsg("")
      currentIdRef.current = rt.id
      setCurrentId(rt.id)
      syncRtsFromRef()
      touch(rt.id)
    })
  }

  const mutateCurrent = useCallback(
    (fn: (rt: RtDoc) => RtDoc) => {
      const id = currentIdRef.current
      if (!id || importingRef.current || lockedRef.current.has(id)) return
      const rt = rtMapRef.current.get(id)
      if (!rt) return
      const next = fn(rt)
      rtMapRef.current.set(id, next)
      syncRtsFromRef()
      touch(id)
    },
    [syncRtsFromRef, touch],
  )

  // Selama ada draf, suntingan tabel hanya mengubah draf.
  const mutateShown = useCallback(
    (fn: (rt: RtDoc) => RtDoc) => {
      const id = currentIdRef.current
      const held = draftRef.current
      if (!held || held.id !== id) {
        mutateCurrent(fn)
        return
      }
      const rt = rtMapRef.current.get(held.id)
      if (!rt || lockedRef.current.has(held.id)) return
      updateDraft({ ...held, art: fn({ ...rt, art: held.art, dicek: [] }).art })
    },
    [mutateCurrent, updateDraft],
  )

  // RT yang terkunci, bentrok cadangan, atau belum tersimpan tidak boleh disentuh scan (D-058, D-078, D-079).
  const isBlocked = (id: string) =>
    lockedRef.current.has(id) || unsavedRef.current.has(id) || conflictsRef.current.some((item) => item.id === id)

  function saveDraft() {
    setConfirmOpen(false)
    const held = draftRef.current
    if (!held || isBlocked(held.id)) return
    const { id } = held
    setLocked(id, true)
    void enqueue(async () => {
      try {
        const rt = rtMapRef.current.get(id)
        const store = storeRef.current
        if (!rt || !store || destroyedRef.current) return
        const next = { ...rt, art: held.art, dicek: [] }
        const saved = await store.save(next)
        if (destroyedRef.current) return
        setExportReminder(true)
        rtMapRef.current.set(id, { ...next, dibuat: saved.dibuat, diubah: saved.diubah })
        if (draftRef.current?.id === id) updateDraft(null)
        syncRtsFromRef()
        toast.success("Tersimpan")
        const shown = backendRef.current?.status() === "cadangan" && (await showHeldConflict(id))
        if (!shown && conflictsRef.current.some((item) => item.id === id)) await loadConflicts()
        refreshStatus()
      } catch {
        // Draf tetap ada; RT tersimpan tidak disentuh.
        if (draftRef.current?.id === id) updateDraft({ ...held, failed: true })
      } finally {
        setLocked(id, false)
      }
    })
  }

  function guardDraft(run: () => void) {
    if (draftRef.current) setPending({ run })
    else run()
  }

  function handleDiscard() {
    const action = pending
    setPending(null)
    updateDraft(null)
    action?.run()
  }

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

  async function handleExport() {
    setExportError("")
    await readyRef.current
    const store = storeRef.current
    if (!store || destroyedRef.current) return
    try {
      const all = new Map((await store.list()).map((rt) => [rt.id, rt]))
      const date = now()
      // RT yang belum tersimpan ikut dengan isi layar terbaru; draf scan tidak ada di rtMapRef.
      // diubah = waktu ekspor, agar impor tidak melewatinya sebagai "sama lama" dengan simpanan lama.
      for (const id of unsavedRef.current) {
        const rt = rtMapRef.current.get(id)
        if (rt) all.set(id, { ...rt, diubah: date.toISOString() })
      }
      const pad = (value: number) => String(value).padStart(2, "0")
      const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      downloadText(`spkrt-lembar-${stamp}.json`, buildExport([...all.values()], now))
    } catch (caught) {
      setExportError(`Ekspor gagal: ${(caught as Error | undefined)?.message ?? caught}`)
    }
  }

  function runImport(file: File) {
    importingRef.current = true
    setImporting(true)
    setImportResult(null)
    void enqueue(async () => {
      try {
        const store = storeRef.current
        if (!store || destroyedRef.current) return
        // Keadaan bisa berubah sejak berkas dipilih: periksa lagi sesudah giliran antrean tiba.
        if (unsavedRef.current.size > 0 || lockedRef.current.size > 0 || conflictsRef.current.length > 0) {
          setImportResult({ text: "Impor dibatalkan: ada RT belum tersimpan, terkunci, atau bentrok.", failed: true })
          return
        }
        let result: { text: string; failed: boolean }
        try {
          const n = await store.importAll(await file.text())
          result = {
            text: `Impor selesai: ${n.ditambah} ditambah, ${n.diganti} diganti, ${n.dilewati} dilewati, ${n.ditolak} ditolak.`,
            failed: false,
          }
        } catch (caught) {
          const message = (caught as Error | undefined)?.message ?? String(caught)
          result = {
            text:
              caught instanceof ImportError
                ? message
                : `Impor berhenti karena galat simpan: ${message}. Sebagian RT mungkin sudah masuk.`,
            failed: true,
          }
        }
        if (destroyedRef.current) return
        await reloadPeriod()
        refreshStatus()
        setImportResult(result)
      } finally {
        importingRef.current = false
        setImporting(false)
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
  const isDraft = Boolean(currentRt && draft?.id === currentRt.id)
  const shownRt = currentRt && draft && isDraft ? { ...currentRt, art: draft.art, dicek: [] } : currentRt
  const scanBlocked = currentRt
    ? importing ||
      lockedIds.has(currentRt.id) ||
      unsavedRef.current.has(currentRt.id) ||
      conflicts.some((item) => item.id === currentRt.id)
    : true
  const importBlockReason =
    conflicts.length > 0
      ? `Impor nonaktif: selesaikan dulu RT yang bentrok (${conflicts.map((item) => item.id).join(", ")}).`
      : importing
        ? "Sedang mengimpor..."
        : lockedIds.size > 0
          ? "Impor nonaktif: ada RT yang sedang diproses."
          : unsavedRef.current.size > 0
            ? "Impor nonaktif: ada RT yang belum tersimpan."
            : ""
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
    <div className="flex flex-col gap-4 py-2 text-foreground">
      <h2 className="font-heading text-base font-semibold">Dokumen S: Keterangan ART (Blok IV.1)</h2>

      <SaveStatus
        state={draft?.failed ? "gagal" : storageState}
        failNote={failNote}
        retrying={retrying}
        onDownload={handleDownloadFail}
        onCopy={() => void handleCopyFail()}
        onRetry={() => void handleRetrySave()}
      />

      {exportReminder ? (
        <p data-role="s-export-reminder" role="status" className="text-sm text-muted-foreground">
          Ekspor cadangan agar data tidak hilang (tombol di bagian bawah).
        </p>
      ) : null}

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
            onChange={(event) => {
              const value = event.target.value
              guardDraft(() => handlePeriodChange(value, triwulan))
            }}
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
            onChange={(event) => {
              const value = Number(event.target.value)
              guardDraft(() => handlePeriodChange(tahunText, value))
            }}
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
          disabled={importing || unsavedRef.current.has(conflict.id) || lockedIds.has(conflict.id)}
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
                  if (rt.id === currentIdRef.current) return
                  guardDraft(() => {
                    currentIdRef.current = rt.id
                    setCurrentId(rt.id)
                  })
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

            <ArtScan
              key={currentRt.id}
              rowCount={shownRt?.art.length ?? 0}
              disabled={scanBlocked}
              readArt={readArt}
              keyStore={keyStore}
              onDraft={(rows) => {
                if (importingRef.current) return
                if (currentIdRef.current === currentRt.id) updateDraft({ id: currentRt.id, art: rows, failed: false })
              }}
            />

            {isDraft ? (
              <Alert data-role="s-scan-draft" role="status" variant="warning">
                <AlertDescription className="flex flex-col gap-2">
                  <span>Hasil scan belum disimpan. Periksa terhadap dokumen, lalu simpan.</span>
                  <Button
                    type="button"
                    data-role="s-scan-save"
                    disabled={scanBlocked}
                    className="self-start"
                    onClick={() => setConfirmOpen(true)}
                  >
                    Simpan hasil scan
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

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

      <section className="flex flex-col gap-2">
        <h3 className="font-heading text-sm font-semibold">Cadangan</h3>
        <Button
          type="button"
          variant="outline"
          data-role="s-export"
          className="min-w-11 self-start"
          onClick={() => void handleExport()}
        >
          Ekspor cadangan
        </Button>
        {exportError ? (
          <Alert data-role="s-export-error" role="alert" variant="destructive">
            <AlertDescription>{exportError}</AlertDescription>
          </Alert>
        ) : null}
        <label htmlFor="s-import-input" className="text-sm font-medium">
          Impor cadangan (berkas .json)
        </label>
        <Input
          id="s-import-input"
          data-role="s-import"
          type="file"
          accept="application/json,.json"
          disabled={importBlockReason !== ""}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Dikosongkan agar berkas yang sama bisa dipilih lagi.
            event.target.value = ""
            if (file) guardDraft(() => runImport(file))
          }}
        />
        {importBlockReason ? (
          <p data-role="s-import-reason" className="text-sm text-muted-foreground">
            {importBlockReason}
          </p>
        ) : null}
        {importResult ? (
          <Alert
            data-role="s-import-result"
            role={importResult.failed ? "alert" : "status"}
            variant={importResult.failed ? "destructive" : "default"}
          >
            <AlertDescription>{importResult.text}</AlertDescription>
          </Alert>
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

      <Dialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null) }}>
        <DialogContent data-role="s-discard-dialog" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Buang hasil scan?</DialogTitle>
            <DialogDescription>Hasil scan belum disimpan. Baris yang sudah tersimpan tidak berubah.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" data-role="s-discard-back" onClick={() => setPending(null)}>
              Kembali
            </Button>
            <Button type="button" variant="destructive" data-role="s-discard-ok" onClick={handleDiscard}>
              Buang draf
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
