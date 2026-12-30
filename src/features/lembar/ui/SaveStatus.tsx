import { useEffect, useRef } from "react"
import { XIcon } from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type StorageState = "utama" | "cadangan" | "gagal"

const TOAST_ID = "s-store-status"

const STATUS_TEXT: Record<StorageState, string> = {
  utama: "Penyimpanan: utama. Perubahan tersimpan otomatis di perangkat ini.",
  cadangan:
    "Penyimpanan: cadangan. Penyimpanan utama tidak bisa dipakai, data disimpan di cadangan peramban (localStorage). Disarankan mengekspor cadangan secara berkala.",
  gagal:
    "Penyimpanan: GAGAL. Data hanya ada di layar ini dan hilang bila halaman ditutup. Unduh atau salin cadangannya sekarang, lalu coba simpan ulang.",
}

const STATUS_BADGE: Record<StorageState, { label: string; variant: "success" | "warning" | "destructive" }> = {
  utama: { label: "Utama", variant: "success" },
  cadangan: { label: "Cadangan", variant: "warning" },
  gagal: { label: "Gagal", variant: "destructive" },
}

export interface SaveStatusProps {
  state: StorageState | null
  failNote: string
  retrying: boolean
  onDownload: () => void
  onCopy: () => void
  onRetry: () => void
}

export function SaveStatus({ state, failNote, retrying, onDownload, onCopy, onRetry }: SaveStatusProps) {
  const toastShownRef = useRef(false)

  // Status 'utama' hanya informasi: toast. 'cadangan' dan 'gagal' tetap inline karena menyangkut kehilangan data.
  useEffect(() => {
    if (state !== "utama") {
      if (toastShownRef.current) toast.dismiss(TOAST_ID)
      toastShownRef.current = false
      return
    }
    toastShownRef.current = true
    toast.success(
      <span data-role="s-store-toast" data-state="utama">
        {STATUS_TEXT.utama}
      </span>,
      {
        id: TOAST_ID,
        duration: 6000,
        position: "bottom-center",
        action: (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto shrink-0"
            data-role="s-store-close"
            aria-label="Tutup"
            onClick={() => toast.dismiss(TOAST_ID)}
          >
            <XIcon aria-hidden="true" />
          </Button>
        ),
      },
    )
  }, [state])

  if (state === "utama") return null

  const badge = state ? STATUS_BADGE[state] : null
  const alertVariant = state === "gagal" ? "destructive" : state === "cadangan" ? "warning" : "default"

  return (
    <Alert
      data-role="s-store-status"
      data-state={state ?? undefined}
      role={state === "gagal" ? "alert" : "status"}
      variant={alertVariant}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-start gap-2">
        {badge ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
        <AlertDescription className="min-w-0 flex-1 text-foreground">
          {state ? STATUS_TEXT[state] : "Memeriksa penyimpanan..."}
        </AlertDescription>
      </div>

      {state === "gagal" ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" data-role="s-fail-download" onClick={onDownload}>
              Unduh JSON RT
            </Button>
            <Button type="button" variant="outline" data-role="s-fail-copy" onClick={onCopy}>
              Salin teks
            </Button>
            <Button type="button" variant="default" data-role="s-fail-retry" disabled={retrying} onClick={onRetry}>
              Simpan ulang
            </Button>
          </div>
          <p data-role="s-fail-note" className={cn("text-sm text-foreground", !failNote && "hidden")}>
            {failNote}
          </p>
        </div>
      ) : null}
    </Alert>
  )
}
