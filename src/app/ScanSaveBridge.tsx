import { useCallback, useEffect, useRef } from "react"
import { toBlRows, toHrEntries, useLembar, type BulanBl, type Hari, type SaveScanPayload } from "@/features/lembar"
import type { SaveScanContext, SaveScanInput } from "@/features/scan"

/** Jembatan tanpa tampilan: meneruskan LembarProvider ke dialog Scan (fitur tidak saling impor). */
export function ScanSaveBridge({ onContext }: { onContext: (context: SaveScanContext) => void }) {
  const lembar = useLembar()
  const lembarRef = useRef(lembar)
  lembarRef.current = lembar

  const rts = lembar.rts.map((rt) => {
    const bulanLembar: Partial<Record<number, number>> = {}
    for (const { bulan } of Object.values(rt.bl)) bulanLembar[bulan] = (bulanLembar[bulan] ?? 0) + 1
    return {
      nomorRt: Number(rt.nomorRt),
      blocked: lembar.isBlocked(rt.id),
      hariRows: Object.fromEntries(Object.entries(rt.lk.hari).map(([hari, entries]) => [hari, entries?.length ?? 0])),
      bulanLembar,
    }
  })
  // `rts` selalu larik baru: tanda teks mencegah pembaruan berulang tanpa henti.
  const signature = JSON.stringify({ triwulan: lembar.triwulan, rts })

  const save = useCallback(async (input: SaveScanInput) => {
    await lembarRef.current.ready
    const { nomorRt, mode } = input
    const payload: SaveScanPayload =
      input.source === "hr"
        ? { nomorRt, mode, source: "hr", hari: input.hari as Hari, entries: toHrEntries(input.rows) }
        : { nomorRt, mode, source: "bl", bulan: input.bulan as BulanBl, rows: toBlRows(input.rows) }
    return lembarRef.current.saveScanToRt(payload)
  }, [])

  useEffect(() => {
    onContext({ ...(JSON.parse(signature) as Pick<SaveScanContext, "triwulan" | "rts">), save })
  }, [signature, save, onContext])

  return null
}
