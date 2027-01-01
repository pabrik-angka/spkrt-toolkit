import { useEffect, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { Conflict, ConflictChoice } from "../data/rt-store"
import type { RtDoc } from "../domain/types"

const ARM_MS = 5000

const changedAt = (iso: string) => (iso ? new Date(iso).toLocaleString("id-ID") : "tidak diketahui")

const summary = (rt: RtDoc) =>
  `${rt.art.length} baris ART, ${Object.keys(rt.lk.hari).length} hari HR terisi, ` +
  `${Object.keys(rt.bl).length} lembar BL, diubah ${changedAt(rt.diubah)}`

export interface RtConflictProps {
  conflict: Conflict<RtDoc>
  disabled: boolean
  onDownload: (rt: RtDoc) => void
  onResolve: (id: string, pilihan: ConflictChoice) => void
}

/** Satu RT yang versi utama dan salinan cadangannya berbeda (D-058). Pilihan butuh dua ketukan. */
export function RtConflict({ conflict, disabled, onDownload, onResolve }: RtConflictProps) {
  const { id, utama, cadangan } = conflict
  const [armed, setArmed] = useState<ConflictChoice | null>(null)

  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(null), ARM_MS)
    return () => clearTimeout(timer)
  }, [armed])

  function handleChoose(pilihan: ConflictChoice) {
    if (armed !== pilihan) {
      setArmed(pilihan)
      return
    }
    setArmed(null)
    onResolve(id, pilihan)
  }

  const choice = (pilihan: ConflictChoice, label: string) => (
    <Button
      type="button"
      variant={armed === pilihan ? "destructive" : "outline"}
      data-role={`s-conflict-${pilihan}`}
      data-armed={armed === pilihan ? "true" : undefined}
      disabled={disabled}
      onClick={() => handleChoose(pilihan)}
      className="h-auto min-h-11 whitespace-normal"
    >
      {armed === pilihan ? `Ketuk lagi untuk ${label.toLowerCase()}` : label}
    </Button>
  )

  return (
    <Alert data-role="s-conflict" data-id={id} variant="warning" className="flex flex-col gap-2">
      <AlertDescription className="flex flex-col gap-1 text-foreground">
        <span className="font-semibold">{`RT ${utama.nomorRt}: ada dua versi data yang berbeda`}</span>
        <span>{`Versi utama: ${summary(utama)}`}</span>
        <span>{`Versi cadangan: ${summary(cadangan)}`}</span>
        <span>Unduh cadangan bila ragu. Versi yang tidak dipilih akan dibuang.</span>
      </AlertDescription>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" data-role="s-conflict-download" onClick={() => onDownload(cadangan)}>
          Unduh cadangan
        </Button>
        {choice("utama", "Pakai versi utama")}
        {choice("cadangan", "Pakai versi cadangan")}
      </div>
    </Alert>
  )
}
