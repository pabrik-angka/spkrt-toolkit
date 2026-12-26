import { useCallback, useEffect, useState } from "react"
import { DownloadIcon, FileTextIcon, Loader2Icon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { showAppToast } from "@/components/ui/sonner"
import { useServices } from "@/app/providers"
import { cn } from "@/lib/utils"
import { applyUpdate, checkVersion, markInstalled, type VersionInfo } from "@/services/app-update/app-update"

export type PanelId = "cari" | "lk" | "s"

interface AppDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activePanel: PanelId
  onSelectPanel: (panel: PanelId) => void
}

export function AppDrawer({ open, onOpenChange, activePanel, onSelectPanel }: AppDrawerProps) {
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
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-72 gap-0 p-0">
        <SheetHeader data-role="drawer-brand" className="flex-row items-center gap-3 border-b border-border p-4 pr-14">
          <img src="./assets/icons/icon-192.png" alt="" className="size-8 shrink-0" />
          <SheetTitle className="font-heading text-base font-bold">SPKRT Toolkit</SheetTitle>
        </SheetHeader>

        <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-1 py-2">
          <Button
            type="button"
            variant={activePanel === "cari" ? "secondary" : "ghost"}
            className="w-full justify-start rounded-none"
            data-role="nav-cari"
            aria-current={activePanel === "cari" ? "page" : undefined}
            onClick={() => onSelectPanel("cari")}
          >
            <SearchIcon data-icon="inline-start" aria-hidden="true" />
            <span>Pencarian Kode</span>
          </Button>

          <details open className="group">
            <summary
              data-role="nav-lembar"
              className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-foreground transition-colors select-none hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"
            >
              <FileTextIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>Lembar Bantu</span>
            </summary>
            <div className="ms-6 flex flex-col gap-1 pt-1">
              <Button
                type="button"
                variant={activePanel === "lk" ? "secondary" : "ghost"}
                className="w-full justify-start rounded-none"
                data-role="nav-lk"
                aria-current={activePanel === "lk" ? "page" : undefined}
                onClick={() => onSelectPanel("lk")}
              >
                <span>Dokumen LK</span>
              </Button>
              <Button
                type="button"
                variant={activePanel === "s" ? "secondary" : "ghost"}
                className="w-full justify-start rounded-none"
                data-role="nav-s"
                aria-current={activePanel === "s" ? "page" : undefined}
                onClick={() => onSelectPanel("s")}
              >
                <span>Dokumen S</span>
              </Button>
            </div>
          </details>
        </nav>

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
