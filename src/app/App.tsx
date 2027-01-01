import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { ScanLineIcon } from "lucide-react"
import { AppDrawer } from "@/app/AppDrawer"
import { AppHeader } from "@/app/AppHeader"
import { AppProviders, useServices } from "@/app/providers"
import { ScanSaveBridge } from "@/app/ScanSaveBridge"
import type { Route } from "@/app/routes"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  CadanganPanel,
  type ArtTarget,
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  KeteranganArt,
  normalizeRt,
  openIdbBackend,
  PageTitle,
  PeriodeDashboard,
  Ringkasan,
  useLembar,
} from "@/features/lembar"
import { ScanDialog, type SaveScanContext } from "@/features/scan"
import { SearchPage, type PickChoice } from "@/features/search"
import { DashboardPage } from "@/features/dashboard"
import { cn } from "@/lib/utils"
import { createDbClient } from "@/services/db/db"
import { createSyncManager } from "@/services/sync/sync"
import { KELOMPOK_LK } from "@/lib/kelompok"

interface SearchStartOptions {
  fetchImpl?: typeof fetch
  onScan?: () => void
  onPick?: (choice: PickChoice) => void
}

declare global {
  interface Window {
    __ready?: boolean
    __search?: {
      start: (opts?: SearchStartOptions) => void
      stop: () => void
      dbClient: ReturnType<typeof createDbClient> | null
    }
    __lembar?: {
      createRtStore: typeof createRtStore
      openIdbBackend: typeof openIdbBackend
      createLocalStorageBackend: typeof createLocalStorageBackend
      createFallbackBackend: typeof createFallbackBackend
      createRt: typeof createRt
      normalizeRt: typeof normalizeRt
    }
  }
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"]

function BelumTersedia() {
  return (
    <Empty className="border py-6">
      <EmptyHeader>
        <EmptyTitle className="text-sm font-normal">Belum tersedia</EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

/** Merangkai fitur lembar dan dashboard; hanya dipasang saat Dashboard dibuka. */
function Dashboard({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const lembar = useLembar()
  return (
    <PeriodeDashboard onRutaAdded={(nomor) => onNavigate({ view: "art", nomor })}>
      {(status) => (
        <DashboardPage
          {...status}
          rts={lembar.rts}
          findings={lembar.findings}
          onOpenRingkasan={(rt) =>
            lembar.guard(() => {
              lembar.selectRt(rt.id)
              onNavigate({ view: "ringkasan", nomor: Number(rt.nomorRt) })
            })
          }
          cadangan={<CadanganPanel />}
        />
      )}
    </PeriodeDashboard>
  )
}

/** Navigasi dari temuan Ringkasan ke sel ART tetap lewat guard draf. */
function RingkasanPage({ onOpenFinding }: { onOpenFinding: (target: ArtTarget) => void }) {
  const lembar = useLembar()
  return <Ringkasan onOpenFinding={(target) => lembar.guard(() => onOpenFinding(target))} />
}

function ScanButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" data-role="dokumen-scan" className="self-center" onClick={onClick}>
      <ScanLineIcon data-icon="inline-start" aria-hidden="true" />
      <span>Scan Dokumen</span>
    </Button>
  )
}

function Panel({ view, active, children }: { view: Route["view"]; active: boolean; children: React.ReactNode }) {
  return (
    <section data-role={`panel-${view}`} id={`panel-${view}`} className={cn(!active && "hidden")} hidden={!active}>
      {children}
    </section>
  )
}

interface SearchSessionState {
  key: number
  active: boolean
  dbClient: ReturnType<typeof createDbClient>
  syncManager: ReturnType<typeof createSyncManager>
  onScan?: () => void
  onPick?: (choice: PickChoice) => void
}

function AppShell() {
  const { dbClient, syncManager, ensureDb } = useServices()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [route, setRoute] = useState<Route>({ view: "cari" })
  const [artMounted, setArtMounted] = useState(false)
  const [artTarget, setArtTarget] = useState<ArtTarget | null>(null)
  const clearArtTarget = useCallback(() => setArtTarget(null), [])
  const [scanOpen, setScanOpen] = useState(false)
  // LembarProvider baru diaktifkan sesudah Scan pernah dibuka.
  const [scanSeen, setScanSeen] = useState(false)
  if (scanOpen && !scanSeen) setScanSeen(true)
  const [saveContext, setSaveContext] = useState<SaveScanContext>()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerKey, setPickerKey] = useState(0)
  const pickerResolverRef = useRef<((choice: PickChoice | null) => void) | null>(null)
  const defaultOnScan = useCallback(() => setScanOpen(true), [])
  const [searchSession, setSearchSession] = useState<SearchSessionState>(() => ({
    key: 0,
    active: true,
    dbClient,
    syncManager,
    onScan: defaultOnScan,
  }))
  const activeDbRef = useRef<ReturnType<typeof createDbClient> | null>(dbClient)

  const closePicker = useCallback((choice: PickChoice | null = null) => {
    const resolve = pickerResolverRef.current
    pickerResolverRef.current = null
    setPickerOpen(false)
    resolve?.(choice)
  }, [])

  const openPicker = useCallback((): Promise<PickChoice | null> => {
    if (pickerResolverRef.current) {
      pickerResolverRef.current(null)
    }
    return new Promise((resolve) => {
      pickerResolverRef.current = resolve
      setPickerKey((k) => k + 1)
      setPickerOpen(true)
    })
  }, [])

  useEffect(() => {
    return () => {
      if (pickerResolverRef.current) {
        pickerResolverRef.current(null)
        pickerResolverRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const stop = () => {
      if (activeDbRef.current) {
        activeDbRef.current.close()
        activeDbRef.current = null
      }
      if (window.__search) window.__search.dbClient = null
      flushSync(() => {
        setSearchSession((prev) => ({ ...prev, key: prev.key + 1, active: false }))
      })
    }

    const start = (opts: SearchStartOptions = {}) => {
      if (activeDbRef.current) {
        activeDbRef.current.close()
        activeDbRef.current = null
      }
      const nextDb = createDbClient()
      const nextSync = createSyncManager({
        hierarchyUrl: "./data/hierarchy.json",
        dbUrl: "./data/master-komoditas.sqlite",
        fetchImpl: opts.fetchImpl,
      })
      activeDbRef.current = nextDb
      if (window.__search) window.__search.dbClient = nextDb
      flushSync(() => {
        setSearchSession((prev) => ({
          key: prev.key + 1,
          active: true,
          dbClient: nextDb,
          syncManager: nextSync,
          onScan: opts.onScan,
          onPick: opts.onPick,
        }))
      })
    }

    window.__search = { start, stop, dbClient: activeDbRef.current }
    window.__lembar = {
      createRtStore,
      openIdbBackend,
      createLocalStorageBackend,
      createFallbackBackend,
      createRt,
      normalizeRt,
    }
    window.__ready = true

    return () => {
      delete window.__search
      delete window.__lembar
      delete window.__ready
    }
  }, [])

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return
    const swAllowed =
      !LOCAL_HOSTS.includes(location.hostname) || new URLSearchParams(location.search).get("sw") === "1"
    if (!swAllowed) return
    const register = () => {
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .catch((error) => console.warn("Registrasi service worker gagal:", error))
    }
    if (document.readyState === "complete") {
      register()
      return
    }
    window.addEventListener("load", register, { once: true })
    return () => window.removeEventListener("load", register)
  }, [])

  function handleNavigate(next: Route) {
    if (next.view === "art") setArtMounted(true)
    setRoute(next)
    setDrawerOpen(false)
  }

  function handleDbUpdated() {
    setSearchSession((prev) => ({ ...prev, key: prev.key + 1 }))
  }

  return (
    <div className="mx-auto max-w-xl">
      {/* Sticky hanya di halaman berjudul; halaman cari punya bilah sticky sendiri di top-0. */}
      <div
        data-role="app-header-bar"
        className={cn(
          "bg-background pt-[env(safe-area-inset-top)]",
          ["art", "lk", "s"].includes(route.view) && "sticky top-0 z-20",
        )}
      >
        <AppHeader
          drawerOpen={drawerOpen}
          onOpenDrawer={() => setDrawerOpen(true)}
          onDbUpdated={handleDbUpdated}
        />
      </div>

      <main>
        <Panel view="cari" active={route.view === "cari"}>
          <div id="app-search" className="px-3 pb-3">
            {searchSession.active ? (
              <SearchPage
                key={searchSession.key}
                syncManager={searchSession.syncManager}
                dbClient={searchSession.dbClient}
                onScan={searchSession.onScan}
                onPick={searchSession.onPick}
              />
            ) : null}
          </div>
        </Panel>

        <Panel view="dashboard" active={route.view === "dashboard"}>
          <div className="flex flex-col gap-4 p-3">
            {route.view === "dashboard" ? <Dashboard onNavigate={handleNavigate} /> : null}
          </div>
        </Panel>
        <Panel view="bantuan" active={route.view === "bantuan"}>
          <div className="p-3">
            <BelumTersedia />
          </div>
        </Panel>
        <Panel view="art" active={route.view === "art"}>
          <div id="app-keterangan-art" className="px-3 pb-3">
            {artMounted ? <KeteranganArt target={artTarget} onTargetDone={clearArtTarget} /> : null}
          </div>
        </Panel>
        <Panel view="lk" active={route.view === "lk"}>
          {/* Judul anak langsung panel agar tetap menempel sepanjang panel. */}
          <PageTitle>
            {"nomor" in route ? `Dokumen LK | RUTA ${String(route.nomor).padStart(2, "0")}` : "Dokumen LK"}
          </PageTitle>
          <div className="flex flex-col gap-3 px-3 pb-3">
            <NativeSelect data-role="lk-kelompok" aria-label="Kelompok" className="w-full">
              {KELOMPOK_LK.map(([kode, nama]) => (
                <NativeSelectOption key={kode} value={kode}>
                  {`${nama} (0)`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <BelumTersedia />
            <ScanButton onClick={defaultOnScan} />
          </div>
        </Panel>
        <Panel view="s" active={route.view === "s"}>
          <PageTitle>
            {"nomor" in route ? `Dokumen S | RUTA ${String(route.nomor).padStart(2, "0")}` : "Dokumen S"}
          </PageTitle>
          <div className="flex flex-col gap-3 px-3 pb-3">
            <BelumTersedia />
            <ScanButton onClick={defaultOnScan} />
          </div>
        </Panel>
        <Panel view="ringkasan" active={route.view === "ringkasan"}>
          <div className="px-3 pb-3">
            {route.view === "ringkasan" ? (
              <RingkasanPage
                onOpenFinding={(target) => {
                  setArtTarget(target)
                  handleNavigate({ view: "art", nomor: route.nomor })
                }}
              />
            ) : null}
          </div>
        </Panel>
      </main>

      <AppDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        route={route}
        onNavigate={handleNavigate}
      />

      {scanSeen ? <ScanSaveBridge onContext={setSaveContext} /> : null}

      <ScanDialog
        saveContext={saveContext}
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        openPicker={openPicker}
        dbClient={dbClient}
        ensureDb={ensureDb}
      >
        <Dialog
          open={pickerOpen}
          onOpenChange={(next) => {
            if (!next) closePicker(null)
          }}
        >
          <DialogContent
            data-role="picker-dialog"
            showCloseButton={false}
            className="inset-0 top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto rounded-none p-4 ring-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:ring-1"
          >
            <DialogHeader className="flex-row items-center justify-between gap-2">
              <DialogTitle className="font-heading text-base font-semibold">Pilih kode manual</DialogTitle>
              <Button type="button" variant="outline" data-role="picker-close" onClick={() => closePicker(null)}>
                Tutup
              </Button>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {pickerOpen ? (
                <SearchPage
                  key={pickerKey}
                  syncManager={syncManager}
                  dbClient={dbClient}
                  onPick={(choice) => closePicker(choice)}
                />
              ) : null}
            </div>
          </DialogContent>
        </Dialog>
      </ScanDialog>
    </div>
  )
}

export function App() {
  return (
    <AppProviders>
      <AppShell />
    </AppProviders>
  )
}
