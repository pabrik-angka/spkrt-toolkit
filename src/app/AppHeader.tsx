import { useEffect, useState } from "react"
import { Loader2Icon, MenuIcon, RefreshCwIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { showAppToast } from "@/components/ui/sonner"
import { ThemeToggle } from "@/app/ThemeToggle"
import { useServices } from "@/app/providers"
import { toastSpec } from "@/lib/toast-spec"
import { cn } from "@/lib/utils"

interface AppHeaderProps {
  drawerOpen: boolean
  onOpenDrawer: () => void
  onDbUpdated?: () => void
}

export function AppHeader({ drawerOpen, onOpenDrawer, onDbUpdated }: AppHeaderProps) {
  const { dbClient, syncManager, ensureDb } = useServices()
  const [online, setOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine !== false : true,
  )
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const syncNet = () => setOnline(navigator.onLine !== false)
    syncNet()
    window.addEventListener("online", syncNet)
    window.addEventListener("offline", syncNet)
    return () => {
      window.removeEventListener("online", syncNet)
      window.removeEventListener("offline", syncNet)
    }
  }, [])

  async function handleCheckDb() {
    setChecking(true)
    try {
      if (!dbClient.isReady()) {
        await ensureDb()
      }
      const result = await syncManager.syncDatabase(dbClient)
      if (result.updated === true) {
        onDbUpdated?.()
      }
      showAppToast(toastSpec(result))
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error ?? "")
      showAppToast(toastSpec({ state: "error", error: msg }))
    } finally {
      setChecking(false)
    }
  }

  return (
    <header className="px-3 pt-3 pb-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-role="menu-button"
          aria-label="Buka menu"
          title="Buka menu"
          aria-expanded={drawerOpen}
          onClick={onOpenDrawer}
        >
          <MenuIcon aria-hidden="true" />
        </Button>

        <h1 data-role="app-title" className="min-w-0 flex-1 truncate font-heading text-lg font-bold">
          SPKRT Toolkit
        </h1>

        <Badge
          data-role="net-badge"
          variant="warning"
          role="status"
          aria-atomic="true"
          className={cn("whitespace-nowrap", online && "hidden")}
          hidden={online}
        >
          Offline
        </Badge>

        <Button
          type="button"
          variant="outline"
          size="icon"
          className="rounded-full"
          data-role="update-button"
          aria-label="Cek Pembaruan"
          title="Cek Pembaruan"
          disabled={checking}
          aria-busy={checking || undefined}
          onClick={handleCheckDb}
        >
          {checking ? (
            <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <RefreshCwIcon aria-hidden="true" />
          )}
        </Button>

        <ThemeToggle />
      </div>
    </header>
  )
}
