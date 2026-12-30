import { useCallback, useEffect, useState } from "react"
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  DownloadIcon,
  HouseIcon,
  LayoutDashboardIcon,
  Loader2Icon,
  PlusIcon,
  SearchIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { showAppToast } from "@/components/ui/sonner"
import { useServices } from "@/app/providers"
import { countLevels, type Route } from "@/app/routes"
import { FindingBadges, TambahRutaDialog, TAHUN, useLembar } from "@/features/lembar"
import { cn } from "@/lib/utils"
import { applyUpdate, checkVersion, markInstalled, type VersionInfo } from "@/services/app-update/app-update"

interface NavProps {
  route: Route
  onOpenChange: (open: boolean) => void
  onNavigate: (route: Route) => void
  onCadangan: () => void
}

interface AppDrawerProps extends NavProps {
  open: boolean
}

const RUTA_VIEWS = [
  ["art", "Keterangan ART"],
  ["lk", "Dokumen LK"],
  ["s", "Dokumen S"],
  ["ringkasan", "Ringkasan"],
] as const

/** Periode aktif di kepala drawer (review USER T-077). */
function DrawerPeriode() {
  const { triwulan } = useLembar()
  return (
    <p data-role="drawer-periode" className="text-xs text-primary">
      {`Triwulan ${["I", "II", "III", "IV"][triwulan - 1]} ${TAHUN}`}
    </p>
  )
}

function GroupLabel({ role, children }: { role?: string; children: string }) {
  return (
    <p data-role={role} className="px-2 pt-3 pb-1 text-xs text-muted-foreground">
      {children}
    </p>
  )
}

/** Isi menu (D-093). Dipasang hanya saat drawer terbuka, sehingga penyimpanan RT baru dibuka saat dibutuhkan. */
function DrawerNav({ route, onOpenChange, onNavigate, onCadangan }: NavProps) {
  const lembar = useLembar()
  const { rts, currentId } = lembar
  // undefined = ikuti RUTA aktif; hanya satu RUTA terbuka.
  const [openId, setOpenId] = useState<string | null>()
  const expandedId = openId === undefined ? currentId : openId
  const [addOpen, setAddOpen] = useState(false)

  function go(next: Route, id?: string) {
    onOpenChange(false)
    // Menuju halaman yang sedang tampil tidak mengubah apa pun, jadi draf scan tidak perlu dibuang.
    if (next.view === route.view && (!id || id === currentId)) return
    lembar.guard(() => {
      if (id) lembar.selectRt(id)
      onNavigate(next)
    })
  }

  const item = (view: "dashboard" | "cari" | "bantuan", label: string, Icon: typeof SearchIcon) => (
    <Button
      type="button"
      variant={route.view === view ? "secondary" : "ghost"}
      className="w-full shrink-0 justify-start"
      data-role={`nav-${view}`}
      aria-current={route.view === view ? "page" : undefined}
      onClick={() => go({ view })}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      <span>{label}</span>
    </Button>
  )

  return (
    <>
      <nav aria-label="Menu utama" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        <GroupLabel>Menu</GroupLabel>
        {item("dashboard", "Dashboard", LayoutDashboardIcon)}
        {item("cari", "Pencarian Kode", SearchIcon)}

        <GroupLabel role="nav-lembar">Lembar Bantu</GroupLabel>
        <ul data-role="nav-ruta-list" className="flex flex-col gap-1">
          {rts.map((rt) => {
            const expanded = rt.id === expandedId
            const Chevron = expanded ? ChevronDownIcon : ChevronRightIcon
            return (
              <li key={rt.id} className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto w-full justify-start py-2 whitespace-normal"
                  data-role="nav-ruta"
                  data-nomor={rt.nomorRt}
                  data-id={rt.id}
                  aria-expanded={expanded}
                  onClick={() => setOpenId(expanded ? null : rt.id)}
                >
                  <HouseIcon data-icon="inline-start" aria-hidden="true" />
                  <span className="flex-1 text-left">{`RUTA ${rt.nomorRt}`}</span>
                  <FindingBadges {...countLevels(lembar.findings(rt))} />
                  <Chevron data-icon="inline-end" aria-hidden="true" />
                </Button>
                {expanded ? (
                  <div className="ms-4 flex flex-col gap-1 border-l border-border ps-2">
                    {RUTA_VIEWS.map(([view, label]) => {
                      const active = route.view === view && rt.id === currentId
                      return (
                        <Button
                          key={view}
                          type="button"
                          variant={active ? "secondary" : "ghost"}
                          className="w-full justify-start"
                          data-role={`nav-${view}`}
                          aria-current={active ? "page" : undefined}
                          onClick={() => go({ view, nomor: Number(rt.nomorRt) }, rt.id)}
                        >
                          <span>{label}</span>
                        </Button>
                      )
                    })}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
        <Button
          type="button"
          variant="ghost"
          className="w-full shrink-0 justify-start text-muted-foreground"
          data-role="nav-ruta-add"
          onClick={() => setAddOpen(true)}
        >
          <PlusIcon data-icon="inline-start" aria-hidden="true" />
          <span>Tambah RUTA</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full shrink-0 justify-start text-muted-foreground"
          data-role="nav-cadangan"
          onClick={() => {
            onOpenChange(false)
            lembar.guard(onCadangan)
          }}
        >
          <DownloadIcon data-icon="inline-start" aria-hidden="true" />
          <span>Cadangan</span>
        </Button>
        {item("bantuan", "Bantuan", CircleHelpIcon)}
      </nav>

      <TambahRutaDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdded={(nomor) => {
          setOpenId(undefined)
          onNavigate({ view: "art", nomor })
        }}
      />
    </>
  )
}

export function AppDrawer({ open, ...nav }: AppDrawerProps) {
  const { storage } = useServices()
  const embeddedVersion = typeof __APP_VERSION__ === "string" && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : null
  const [versionInfo, setVersionInfo] = useState<VersionInfo>({
    installed: embeddedVersion,
    latest: null,
    available: false,
  })
  const [updating, setUpdating] = useState(false)

  const refreshVersion = useCallback(async () => {
    const result = await checkVersion({ storage, installed: embeddedVersion })
    setVersionInfo(result)
  }, [storage, embeddedVersion])

  useEffect(() => {
    if (typeof navigator === "undefined" || navigator.onLine !== false) {
      void refreshVersion()
    }
    const onOnline = () => {
      void refreshVersion()
    }
    window.addEventListener("online", onOnline)
    return () => window.removeEventListener("online", onOnline)
  }, [refreshVersion])

  async function handleAppUpdate() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      showAppToast({ text: "Butuh internet untuk update aplikasi.", variant: "warning" })
      return
    }
    setUpdating(true)
    const tag = versionInfo.latest
    const ok = await applyUpdate({
      container: typeof navigator !== "undefined" ? navigator.serviceWorker : undefined,
      reload: () => {
        if (tag) markInstalled(storage, tag)
        location.reload()
      },
    })
    if (!ok) {
      setUpdating(false)
      showAppToast({ text: "Update gagal. Coba lagi.", variant: "error" })
    }
  }

  return (
    <Sheet open={open} onOpenChange={nav.onOpenChange}>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader data-role="drawer-brand" className="flex-row items-center gap-3 border-b border-border p-4 pr-14">
          <img src="./assets/icons/icon-192.png" alt="" className="size-8 shrink-0" />
          <div className="flex min-w-0 flex-col">
            <SheetTitle className="font-heading text-base font-bold">SPKRT Toolkit</SheetTitle>
            <DrawerPeriode />
          </div>
        </SheetHeader>

        <DrawerNav {...nav} />

        <SheetFooter
          data-role="drawer-footer"
          className="items-center gap-2 border-t border-border p-4 text-center text-xs text-muted-foreground"
        >
          <p
            data-role="update-label"
            className={cn("text-sm font-medium text-foreground", !versionInfo.available && "hidden")}
            hidden={!versionInfo.available}
          >
            {versionInfo.available && versionInfo.latest ? `Versi ${versionInfo.latest} tersedia` : ""}
          </p>

          <Button
            type="button"
            data-role="app-update-button"
            className={cn("w-full", !versionInfo.available && "hidden")}
            hidden={!versionInfo.available}
            disabled={updating}
            aria-busy={updating || undefined}
            onClick={handleAppUpdate}
          >
            {updating ? (
              <Loader2Icon data-icon="inline-start" className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <DownloadIcon data-icon="inline-start" aria-hidden="true" />
            )}
            <span>Update aplikasi</span>
          </Button>

          <p data-role="drawer-quote" lang="ar" dir="rtl" className="text-base text-foreground">
            خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ
          </p>

          <span data-role="app-version">
            {versionInfo.installed ? `SPKRT Toolkit ${versionInfo.installed}` : "SPKRT Toolkit"}
          </span>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
