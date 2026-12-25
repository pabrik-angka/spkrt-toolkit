import { useState } from "react"
import { AppDrawer, type PanelId } from "@/app/AppDrawer"
import { AppHeader } from "@/app/AppHeader"
import { AppProviders } from "@/app/providers"
import { cn } from "@/lib/utils"

function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [activePanel, setActivePanel] = useState<PanelId>("cari")

  function handleSelectPanel(panel: PanelId) {
    setActivePanel(panel)
    setDrawerOpen(false)
  }

  return (
    <div className="mx-auto max-w-xl">
      <AppHeader drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)} />

      <main>
        <section
          data-role="panel-cari"
          id="panel-cari"
          className={cn(activePanel !== "cari" && "hidden")}
          hidden={activePanel !== "cari"}
        >
          <div id="app-search" className="px-3 pb-3">
            <h2 className="font-heading text-base font-semibold">Pencarian Kode</h2>
            <p className="text-sm text-muted-foreground">Modul pencarian dimigrasi pada tahap berikutnya.</p>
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
            <h2 className="font-heading text-base font-semibold">Dokumen S</h2>
            <p className="text-sm text-muted-foreground">Modul lembar bantu dimigrasi pada tahap berikutnya.</p>
          </div>
        </section>
      </main>

      <AppDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        activePanel={activePanel}
        onSelectPanel={handleSelectPanel}
      />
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
