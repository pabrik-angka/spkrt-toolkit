import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  buildExport,
  type Conflict,
  type ConflictChoice,
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  ImportError,
  openIdbBackend,
  requestPersistence,
  rtId,
} from "../data/rt-store"
import { copyText, downloadText } from "../data/transfer"
import { applyDismissed, evaluate, loadRuleSet } from "../domain/rules"
import { defaultTriwulan, formatNomorRuta, TAHUN, type Triwulan } from "../domain/ruta"
import { applyScanPayload } from "../domain/scan-apply"
import type { ArtRow, RtDoc, RuleSet, SaveScanPayload, SaveScanResult } from "../domain/types"
import type { StorageState } from "./SaveStatus"

const defaultNow = () => new Date()

const byNomor = (a: RtDoc, b: RtDoc) =>
  Number(a.nomorRt) - Number(b.nomorRt) || (a.nomorRt < b.nomorRt ? -1 : a.nomorRt > b.nomorRt ? 1 : 0)

type LembarStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">
type Findings = ReturnType<typeof applyDismissed>
type ImportResult = { text: string; failed: boolean }
/** Draf scan yang gagal disimpan: ikut menahan unload dan masuk berkas cadangan (D-082). */
type FailedDraft = { id: string; art: ArtRow[] }

function defaultStorage(): LembarStorage {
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

export interface LembarApi {
  ready: Promise<void>
  triwulan: Triwulan
  setTriwulan(q: Triwulan): void
  rts: RtDoc[]
  findings(rt: RtDoc): Findings
  /** "ok" = nomor diterima; bila ada draf scan, RT baru dibuat sesudah draf dibuang. */
  addRt(nomor: number, onCreated?: () => void): Promise<"ok" | "ada">
  currentId: string | null
  selectRt(id: string): void
  updateRt(id: string, fn: (rt: RtDoc) => RtDoc): void
  saveRt(next: RtDoc): Promise<boolean>
  /** Menyimpan hasil scan ke RUTA triwulan aktif; RUTA dibuat bila belum ada (D-089, D-110). */
  saveScanToRt(payload: SaveScanPayload): Promise<SaveScanResult>
  isBlocked(id: string): boolean
  guard(run: () => void): void
  setDraftGuard(active: boolean, discard?: () => void): void
  storageState: StorageState | null
  conflicts: Conflict<RtDoc>[]
  resolve(id: string, pilihan: ConflictChoice): void
  exportAll(): Promise<void>
  importFile(file: File): Promise<ImportResult>
  importBlockReason: string
}

/** Tambahan khusus layar Dokumen S; tidak diekspor lewat index fitur. */
interface LembarInternal extends LembarApi {
  storage: LembarStorage
  now: () => Date
  ruleSet: RuleSet | null
  rulesError: string
  listError: string
  conflictError: string
  nomorBentrok: string[]
  getCurrentId(): string | null
  getRt(id: string): RtDoc | undefined
  addRtWith(nomor: number, onCreated?: () => void): Promise<"ok" | "ada">
  saveRtWith(next: RtDoc, hooks?: { onSaved?: () => void; onFail?: () => void }): Promise<boolean>
  setFailedDraft(draft: FailedDraft | null): void
  lockedIds: ReadonlySet<string>
  isLocked(id: string): boolean
  isUnsaved(id: string): boolean
  importing: boolean
  isImporting(): boolean
  exportError: string
  /** true sesudah daftar RUTA triwulan aktif selesai dimuat. */
  listLoaded: boolean
  exportReminder: boolean
  failNote: string
  retrying: boolean
  downloadFail(): void
  copyFail(): Promise<void>
  retrySave(): Promise<void>
}

const LembarContext = createContext<{ api: LembarInternal; activate: () => void } | null>(null)

export interface LembarProviderProps {
  children: ReactNode
  openIdb?: typeof openIdbBackend
  storage?: LembarStorage
  loadRules?: typeof loadRuleSet
  now?: () => Date
}

export function LembarProvider({
  children,
  openIdb = openIdbBackend,
  storage: storageProp,
  loadRules = loadRuleSet,
  now: nowProp = defaultNow,
}: LembarProviderProps) {
  const [storage] = useState(() => storageProp ?? defaultStorage())
  // IndexedDB dan aturan baru dibuka saat ada pemakai pertama, seperti lazy-mount Dokumen S.
  const [active, setActive] = useState(false)
  const activate = useCallback(() => setActive(true), [])
  // Aksi pindah RT atau periode yang menunggu jawaban "buang draf".
  const [pending, setPending] = useState<{ run: () => void } | null>(null)
  const draftGuardRef = useRef<{ discard?: () => void } | null>(null)
  const failedDraftRef = useRef<FailedDraft | null>(null)

  const [triwulan, setTriwulanState] = useState<Triwulan>(() => defaultTriwulan(nowProp()))
  const [listError, setListError] = useState("")
  const [loadedTriwulan, setLoadedTriwulan] = useState<Triwulan | null>(null)
  const [rulesError, setRulesError] = useState("")
  const [ruleSet, setRuleSet] = useState<RuleSet | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [rtSnapshot, setRtSnapshot] = useState<RtDoc[]>([])
  const [storageState, setStorageState] = useState<StorageState | null>(null)
  const [failNote, setFailNote] = useState("")
  const [retrying, setRetrying] = useState(false)
  const [conflicts, setConflicts] = useState<Conflict<RtDoc>[]>([])
  const [conflictError, setConflictError] = useState("")
  const [nomorBentrok, setNomorBentrok] = useState<string[]>([])
  // RT yang pilihan versinya sedang diproses (D-078): ref menolak edit, state menonaktifkan kontrol.
  const [lockedIds, setLockedIds] = useState<ReadonlySet<string>>(() => new Set())
  const lockedRef = useRef(new Set<string>())
  const conflictsRef = useRef<Conflict<RtDoc>[]>([])
  const conflictTokenRef = useRef(0)
  // Impor cadangan (T-040): ref menolak edit selama berlangsung, state menonaktifkan kontrol.
  const [importing, setImporting] = useState(false)
  const importingRef = useRef(false)
  const [exportError, setExportError] = useState("")
  const [exportReminder, setExportReminder] = useState(false)

  const openIdbRef = useRef(openIdb)
  const loadRulesRef = useRef(loadRules)
  const nowRef = useRef(nowProp)
  openIdbRef.current = openIdb
  loadRulesRef.current = loadRules
  nowRef.current = nowProp
  const now = useCallback(() => nowRef.current(), [])

  const [gate] = useState(() => {
    let open = () => {}
    const promise = new Promise<void>((resolve) => {
      open = resolve
    })
    return { promise, open }
  })

  const rtMapRef = useRef(new Map<string, RtDoc>())
  const revRef = useRef(new Map<string, number>())
  const unsavedRef = useRef(new Set<string>())
  const failedRef = useRef(new Set<string>())
  const backendRef = useRef<ReturnType<typeof createFallbackBackend> | null>(null)
  const storeRef = useRef<ReturnType<typeof createRtStore> | null>(null)
  const queueRef = useRef<Promise<void>>(gate.promise)
  const refreshPromiseRef = useRef<Promise<void>>(Promise.resolve())
  const listTokenRef = useRef(0)
  const destroyedRef = useRef(false)
  const persistAskedRef = useRef(false)
  const guardOnRef = useRef(false)
  const currentIdRef = useRef<string | null>(null)
  const triwulanRef = useRef(triwulan)

  const unloadGuard = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ""
  }, [])

  const syncUnloadGuard = useCallback(() => {
    const need = (unsavedRef.current.size > 0 || Boolean(failedDraftRef.current)) && !destroyedRef.current
    if (need === guardOnRef.current) return
    guardOnRef.current = need
    if (need) window.addEventListener("beforeunload", unloadGuard)
    else window.removeEventListener("beforeunload", unloadGuard)
  }, [unloadGuard])

  const setFailedDraft = useCallback(
    (draft: FailedDraft | null) => {
      failedDraftRef.current = draft
      syncUnloadGuard()
    },
    [syncUnloadGuard],
  )

  const guard = useCallback((run: () => void) => {
    if (draftGuardRef.current) setPending({ run })
    else run()
  }, [])

  const setDraftGuard = useCallback((on: boolean, discard?: () => void) => {
    draftGuardRef.current = on ? { discard } : null
  }, [])

  const computeStorageState = useCallback((): StorageState | null => {
    if (failedRef.current.size > 0) return "gagal"
    const backend = backendRef.current
    if (!backend) return null
    const s = backend.status()
    return s === "utama" || s === "cadangan" || s === "gagal" ? s : "utama"
  }, [])

  const selectRt = useCallback((id: string | null) => {
    currentIdRef.current = id
    setCurrentId(id)
  }, [])

  const syncRtsFromRef = useCallback(() => {
    setRtSnapshot([...rtMapRef.current.values()])
    if (currentIdRef.current && !rtMapRef.current.has(currentIdRef.current)) selectRt(null)
  }, [selectRt])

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
    (nextTriwulan: Triwulan) => {
      const token = ++listTokenRef.current
      const promise = (async () => {
        await gate.promise
        if (token !== listTokenRef.current || destroyedRef.current) return
        const store = storeRef.current
        let items: RtDoc[] = []
        let error = ""
        if (store) {
          try {
            items = await store.list({ tahun: TAHUN, triwulan: nextTriwulan })
          } catch (caught) {
            error = `Daftar RT tidak bisa dibaca dari penyimpanan: ${(caught as Error | undefined)?.message ?? caught}`
          }
        }
        if (token !== listTokenRef.current || destroyedRef.current) return
        setListError(error)
        setLoadedTriwulan(nextTriwulan)
        const fromStore = new Set(items.map((rt) => rt.id))
        for (const rt of items) {
          if (!unsavedRef.current.has(rt.id)) rtMapRef.current.set(rt.id, rt)
        }
        for (const [id, rt] of [...rtMapRef.current]) {
          if (unsavedRef.current.has(id)) continue
          const samePeriod = rt.tahun === TAHUN && rt.triwulan === nextTriwulan
          if (!samePeriod || (!error && !fromStore.has(id))) {
            rtMapRef.current.delete(id)
          }
        }
        syncRtsFromRef()
        const found = await loadConflicts()
        if (token !== listTokenRef.current || destroyedRef.current || !store) return
        // Id diakui hanya bila versi utama memang tampil bersama kotak bentrok (D-079).
        for (const { id, utama } of found) {
          const shown = rtMapRef.current.get(id)
          if (!shown || unsavedRef.current.has(id)) continue
          if (utama.tahun !== TAHUN || utama.triwulan !== nextTriwulan) continue
          if (
            JSON.stringify([shown.art, shown.dicek, shown.lk, shown.bl]) ===
            JSON.stringify([utama.art, utama.dicek, utama.lk, utama.bl])
          ) {
            store.acknowledge(id)
          }
        }
      })()
      refreshPromiseRef.current = promise
      return promise
    },
    [gate, loadConflicts, syncRtsFromRef],
  )

  const reloadPeriod = useCallback(async () => {
    void refreshList(triwulanRef.current)
    // Ganti periode di tengah jalan membuat muat ulang baru: tunggu yang terakhir.
    let latest: Promise<void>
    do {
      latest = refreshPromiseRef.current
      await latest
    } while (latest !== refreshPromiseRef.current)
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
    if (!active) return
    destroyedRef.current = false

    const init = async () => {
      let primary = null
      try {
        primary = await openIdbRef.current()
      } catch {
        primary = null
      }
      if (destroyedRef.current) return
      const backend = createFallbackBackend(primary, createLocalStorageBackend(storage))
      backendRef.current = backend
      const store = createRtStore(backend, { now: () => nowRef.current() })
      storeRef.current = store
      try {
        await backend.heal()
      } catch {
        // heal hanya memulihkan salinan cadangan
      }
      // Sesudah heal: nomor lama dibakukan sebelum daftar RT pertama dibaca (D-087).
      try {
        const { bentrok } = await store.migrate()
        if (!destroyedRef.current) setNomorBentrok(bentrok)
      } catch {
        // dokumen lama tetap utuh dan terbaca; dicoba lagi saat halaman dimuat berikutnya
      }
      refreshStatus()
    }

    void init().then(() => {
      if (!destroyedRef.current) gate.open()
    })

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

    const period = defaultTriwulan(nowRef.current())
    triwulanRef.current = period
    setTriwulanState(period)
    void refreshList(period)

    return () => {
      destroyedRef.current = true
      if (guardOnRef.current) {
        window.removeEventListener("beforeunload", unloadGuard)
        guardOnRef.current = false
      }
    }
  }, [active, gate, refreshList, refreshStatus, storage, unloadGuard])

  function setTriwulan(next: Triwulan) {
    setConflictError("")
    triwulanRef.current = next
    setTriwulanState(next)
    selectRt(null)
    void refreshList(next)
  }

  function findings(rt: RtDoc): Findings {
    return ruleSet ? applyDismissed(evaluate(ruleSet, rt), rt.dicek) : []
  }

  async function addRtWith(nomor: number, onCreated?: () => void): Promise<"ok" | "ada"> {
    const period = triwulanRef.current
    await gate.promise
    await refreshPromiseRef.current
    if (destroyedRef.current) return "ok"
    const exists = [...rtMapRef.current.values()].some(
      (rt) => rt.tahun === TAHUN && rt.triwulan === period && Number(rt.nomorRt) === nomor,
    )
    if (exists) return "ada"
    // Draf baru ditanyakan sesudah nomor lolos validasi, agar tidak terbuang tanpa hasil.
    guard(() => {
      // RT kosong yang dibuat di tengah impor bisa menimpa RT bernomor sama yang baru masuk.
      if (importingRef.current) return
      const rt = createRt({ tahun: TAHUN, triwulan: period, nomorRt: formatNomorRuta(nomor), now })
      rtMapRef.current.set(rt.id, rt)
      onCreated?.()
      selectRt(rt.id)
      syncRtsFromRef()
      touch(rt.id)
    })
    return "ok"
  }

  function updateRt(id: string, fn: (rt: RtDoc) => RtDoc) {
    if (importingRef.current || lockedRef.current.has(id)) return
    const rt = rtMapRef.current.get(id)
    if (!rt) return
    rtMapRef.current.set(id, fn(rt))
    syncRtsFromRef()
    touch(id)
  }

  // RT yang terkunci, bentrok cadangan, atau belum tersimpan tidak boleh disentuh scan (D-058, D-078, D-079).
  const isBlocked = (id: string) =>
    lockedRef.current.has(id) || unsavedRef.current.has(id) || conflictsRef.current.some((item) => item.id === id)

  function saveRtWith(next: RtDoc, hooks: { onSaved?: () => void; onFail?: () => void } = {}): Promise<boolean> {
    const { id } = next
    if (isBlocked(id)) return Promise.resolve(false)
    setLocked(id, true)
    let ok = false
    return enqueue(async () => {
      try {
        const store = storeRef.current
        if (!rtMapRef.current.has(id) || !store || destroyedRef.current) return
        const saved = await store.save(next)
        if (destroyedRef.current) return
        ok = true
        setExportReminder(true)
        rtMapRef.current.set(id, { ...next, dibuat: saved.dibuat, diubah: saved.diubah })
        hooks.onSaved?.()
        syncRtsFromRef()
        toast.success("Tersimpan")
        const shown = backendRef.current?.status() === "cadangan" && (await showHeldConflict(id))
        if (!shown && conflictsRef.current.some((item) => item.id === id)) await loadConflicts()
        refreshStatus()
      } catch {
        // Draf tetap ada; RT tersimpan tidak disentuh.
        hooks.onFail?.()
      } finally {
        setLocked(id, false)
      }
    }).then(() => ok)
  }

  async function saveScanToRt(payload: SaveScanPayload): Promise<SaveScanResult> {
    const tolak = (reason: string): SaveScanResult => ({ ok: false, reason })
    const period = triwulanRef.current
    await gate.promise
    await refreshPromiseRef.current
    const store = storeRef.current
    if (!store || destroyedRef.current) return tolak("Penyimpanan belum siap. Coba lagi.")
    const { nomorRt } = payload
    if (!Number.isInteger(nomorRt) || nomorRt < 1 || nomorRt > 10) return tolak("Nomor RUTA harus 1 sampai 10.")
    const nomor = formatNomorRuta(nomorRt)
    const cari = () =>
      [...rtMapRef.current.values()].find(
        (rt) => rt.tahun === TAHUN && rt.triwulan === period && Number(rt.nomorRt) === nomorRt,
      )
    // RT yang tidak termuat (daftar gagal dibaca) bisa saja sudah tersimpan: jangan ditimpa RT kosong.
    let tersimpan: RtDoc | null = null
    if (!cari()) {
      try {
        tersimpan = await store.get(rtId(TAHUN, period, nomor))
      } catch {
        return tolak(`RUTA ${nomor} tidak bisa dibaca dari penyimpanan. Coba lagi.`)
      }
    }
    if (destroyedRef.current) return tolak("Penyimpanan belum siap. Coba lagi.")
    if (importingRef.current) return tolak("Sedang mengimpor. Coba lagi sesudah impor selesai.")
    // Daftar di layar hanya memuat triwulan aktif.
    if (period !== triwulanRef.current) return tolak("Triwulan aktif berubah. Periksa lalu simpan lagi.")
    const ada = cari()
    if (!ada && tersimpan) return tolak(`RUTA ${nomor} sudah ada tetapi belum termuat. Muat ulang aplikasi.`)
    const rt = ada ?? createRt({ tahun: TAHUN, triwulan: period, nomorRt: nomor, now })
    if (isBlocked(rt.id)) {
      return tolak(`RUTA ${nomor} sedang bentrok versi atau terkunci. Selesaikan di Lembar Bantu.`)
    }
    let next: RtDoc
    try {
      next = applyScanPayload(rt, payload, now)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return tolak(error.message)
    }
    // saveRtWith mensyaratkan RT ada di rtMapRef.
    if (!ada) rtMapRef.current.set(rt.id, rt)
    if (await saveRtWith(next)) return { ok: true, id: rt.id }
    if (!ada && rtMapRef.current.get(rt.id) === rt) {
      rtMapRef.current.delete(rt.id)
      syncRtsFromRef()
    }
    return tolak(`RUTA ${nomor} gagal disimpan. Coba lagi.`)
  }

  function exportTargets() {
    const ids = new Set(unsavedRef.current)
    if (currentIdRef.current) ids.add(currentIdRef.current)
    const held = failedDraftRef.current
    const stamp = now().toISOString()
    return [...ids]
      .map((id) => rtMapRef.current.get(id))
      .filter((rt): rt is RtDoc => Boolean(rt))
      .map((rt) => {
        // diubah = waktu cadangan, agar impor tidak melewatinya sebagai "sama lama" (D-082).
        if (held && held.id === rt.id) return { ...rt, art: held.art, dicek: [], diubah: stamp }
        return unsavedRef.current.has(rt.id) ? { ...rt, diubah: stamp } : rt
      })
  }

  function downloadFail() {
    const rts = exportTargets()
    downloadText(rts.length === 1 ? `lembar-bantu-${rts[0].id}.json` : "lembar-bantu-cadangan.json", buildExport(rts, now))
    setFailNote("Berkas diunduh. Simpan di tempat yang aman.")
  }

  async function copyFail() {
    const ok = await copyText(buildExport(exportTargets(), now))
    setFailNote(ok ? "Teks cadangan disalin." : "Tidak bisa menyalin. Pakai tombol unduh.")
  }

  async function retrySave() {
    setRetrying(true)
    await enqueue(async () => {
      for (const id of [...unsavedRef.current]) {
        await runSave(id)
      }
    })
    if (destroyedRef.current) return
    setRetrying(false)
    // Draf yang gagal disimpan tidak tercatat di failedRef: periksa juga statusnya.
    const stillFailed = failedRef.current.size > 0 || Boolean(failedDraftRef.current)
    setFailNote(stillFailed ? "Simpan ulang masih gagal. Unduh atau salin cadangannya." : "")
  }

  function resolve(id: string, pilihan: ConflictChoice) {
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

  async function exportAll() {
    setExportError("")
    await gate.promise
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

  function importFile(file: File): Promise<ImportResult> {
    importingRef.current = true
    setImporting(true)
    let outcome: ImportResult = { text: "", failed: false }
    return enqueue(async () => {
      try {
        const store = storeRef.current
        if (!store || destroyedRef.current) return
        // Keadaan bisa berubah sejak berkas dipilih: periksa lagi sesudah giliran antrean tiba.
        if (unsavedRef.current.size > 0 || lockedRef.current.size > 0 || conflictsRef.current.length > 0) {
          outcome = { text: "Impor dibatalkan: ada RT belum tersimpan, terkunci, atau bentrok.", failed: true }
          return
        }
        let result: ImportResult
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
        outcome = result
      } finally {
        importingRef.current = false
        setImporting(false)
      }
    }).then(() => outcome)
  }

  function handleDiscard() {
    const action = pending
    const held = draftGuardRef.current
    setPending(null)
    draftGuardRef.current = null
    held?.discard?.()
    action?.run()
  }

  const rts = rtSnapshot.filter((rt) => rt.tahun === TAHUN && rt.triwulan === triwulan).sort(byNomor)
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

  const api: LembarInternal = {
    ready: gate.promise,
    triwulan,
    setTriwulan,
    rts,
    findings,
    addRt: addRtWith,
    updateRt,
    saveRt: (next) => saveRtWith(next),
    saveScanToRt,
    isBlocked,
    guard,
    setDraftGuard,
    storageState,
    conflicts,
    resolve,
    exportAll,
    importFile,
    importBlockReason,
    storage,
    now,
    ruleSet,
    rulesError,
    listError,
    conflictError,
    nomorBentrok,
    listLoaded: loadedTriwulan === triwulan,
    currentId,
    getCurrentId: () => currentIdRef.current,
    selectRt,
    getRt: (id) => rtMapRef.current.get(id),
    addRtWith,
    saveRtWith,
    setFailedDraft,
    lockedIds,
    isLocked: (id) => lockedRef.current.has(id),
    isUnsaved: (id) => unsavedRef.current.has(id),
    importing,
    isImporting: () => importingRef.current,
    exportError,
    exportReminder,
    failNote,
    retrying,
    downloadFail,
    copyFail,
    retrySave,
  }

  return (
    <LembarContext.Provider value={{ api, activate }}>
      {children}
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
    </LembarContext.Provider>
  )
}

export function useLembarInternal(): LembarInternal {
  const context = useContext(LembarContext)
  if (!context) throw new Error("useLembar harus dipanggil di dalam LembarProvider")
  const { api, activate } = context
  useEffect(() => activate(), [activate])
  return api
}

export function useLembar(): LembarApi {
  const {
    ready, triwulan, setTriwulan, rts, findings, addRt, updateRt, saveRt, saveScanToRt, isBlocked, guard,
    setDraftGuard, storageState, conflicts, resolve, exportAll, importFile, importBlockReason, currentId, selectRt,
  } = useLembarInternal()
  return {
    ready, triwulan, setTriwulan, rts, findings, addRt, updateRt, saveRt, saveScanToRt, isBlocked, guard,
    setDraftGuard, storageState, conflicts, resolve, exportAll, importFile, importBlockReason, currentId, selectRt,
  }
}
