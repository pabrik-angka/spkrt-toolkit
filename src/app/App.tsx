import { useCallback, useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { AppDrawer, type PanelId } from "@/app/AppDrawer"
import { AppHeader } from "@/app/AppHeader"
import { AppProviders, useServices } from "@/app/providers"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  DokumenS,
  normalizeRt,
  openIdbBackend,
} from "@/features/lembar"
import { ScanDialog } from "@/features/scan"
import { SearchPage, type PickChoice } from "@/features/search"
import { cn } from "@/lib/utils"
import { createDbClient } from "@/services/db/db"
import { createSyncManager } from "@/services/sync/sync"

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
  const [activePanel, setActivePanel] = useState<PanelId>("cari")
  const [sMounted, setSMounted] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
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

  function handleSelectPanel(panel: PanelId) {
    if (panel === "s") setSMounted(true)
    setActivePanel(panel)
    setDrawerOpen(false)
  }

  function handleDbUpdated() {
    setSearchSession((prev) => ({ ...prev, key: prev.key + 1 }))
  }

  return (
    <div className="mx-auto max-w-xl">
      <AppHeader
        drawerOpen={drawerOpen}
        onOpenDrawer={() => setDrawerOpen(true)}
        onDbUpdated={handleDbUpdated}
      />

      <main>
        <section
          data-role="panel-cari"
          id="panel-cari"
          className={cn(activePanel !== "cari" && "hidden")}
          hidden={activePanel !== "cari"}
        >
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
        </section>

        <section
          data-role="panel-lk"
          id="panel-lk"
          className={cn(activePanel !== "lk" && "hidden")}
          hidden={activePanel !== "lk"}
        >
          <p className="p-3 text-sm text-muted-foreground">Masih dalam pengembangan.</p>
        </section>

        <section
          data-role="panel-s"
          id="panel-s"
          className={cn(activePanel !== "s" && "hidden")}
          hidden={activePanel !== "s"}
        >
          <div id="app-dokumen-s" className="px-3 pb-3">
            {sMounted ? <DokumenS /> : null}
          </div>
        </section>
      </main>

      <AppDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        activePanel={activePanel}
        onSelectPanel={handleSelectPanel}
      />

      <ScanDialog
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
