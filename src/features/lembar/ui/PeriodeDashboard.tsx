import { useId, useState, type ReactNode } from "react"
import { PlusIcon } from "lucide-react"
import { SplitNav } from "@/components/common/SplitNav"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { defaultTriwulan, type Triwulan } from "../domain/ruta"
import { useLembarInternal } from "./LembarProvider"
import { TambahRutaDialog } from "./TambahRutaDialog"

const ROMAN = ["I", "II", "III", "IV"] as const
const QUARTERS: readonly Triwulan[] = [1, 2, 3, 4]

/** Pemilih triwulan aktif di Dashboard dengan konfirmasi saat memilih di luar periode berjalan. */
export function PeriodeDashboard({
  onRutaAdded,
  children,
}: {
  onRutaAdded: (nomor: number) => void
  /** Isi Dashboard, dirender di antara pemilih triwulan dan tombol Tambah RUTA. */
  children?: (status: { loaded: boolean; listError: string; rulesError: string }) => ReactNode
}) {
  const labelId = useId()
  const { triwulan, setTriwulan, guard, now, rts, listLoaded, listError, ruleSet, rulesError } = useLembarInternal()
  const [addOpen, setAddOpen] = useState(false)
  const [pendingTriwulan, setPendingTriwulan] = useState<Triwulan | null>(null)
  const running = defaultTriwulan(now())

  const items = QUARTERS.map((q) => ({
    value: String(q),
    label: `Tw ${ROMAN[q - 1]}`,
    buttonProps: { "data-triwulan": String(q) },
  }))

  function handleSelect(rawValue: string) {
    const next = Number(rawValue) as Triwulan
    if (next === triwulan) return
    if (next === running) {
      guard(() => setTriwulan(next))
      return
    }
    setPendingTriwulan(next)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span id={labelId} className="text-sm font-medium text-foreground">
          Triwulan
        </span>
        <SplitNav
          data-role="dash-triwulan"
          aria-labelledby={labelId}
          items={items}
          value={String(triwulan)}
          onSelect={handleSelect}
        />
      </div>

      {children ? (
        <div data-role="dash-konten">
          {children({ loaded: listLoaded && (ruleSet !== null || rulesError !== ""), listError, rulesError })}
        </div>
      ) : null}

      {listLoaded && listError === "" && rts.length === 0 ? (
        <Button type="button" data-role="dash-ruta-add" className="self-start" onClick={() => setAddOpen(true)}>
          <PlusIcon data-icon="inline-start" aria-hidden="true" />
          <span>Tambah RUTA</span>
        </Button>
      ) : null}
      <TambahRutaDialog open={addOpen} onOpenChange={setAddOpen} onAdded={onRutaAdded} />

      <AlertDialog
        open={pendingTriwulan !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTriwulan(null)
        }}
      >
        <AlertDialogContent data-role="dash-periode-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingTriwulan ? `Pindah ke Tw ${ROMAN[pendingTriwulan - 1]}?` : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>{`Periode berjalan: Tw ${ROMAN[running - 1]}.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-role="dash-periode-cancel">Batal</AlertDialogCancel>
            <AlertDialogAction
              data-role="dash-periode-confirm"
              onClick={() => {
                const target = pendingTriwulan
                setPendingTriwulan(null)
                if (target) guard(() => setTriwulan(target))
              }}
            >
              Ya, pilih
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
