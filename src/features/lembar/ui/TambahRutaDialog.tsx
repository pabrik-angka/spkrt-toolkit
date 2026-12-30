import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { parseNomorRuta } from "../domain/ruta"
import { useLembarInternal } from "./LembarProvider"

export interface TambahRutaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dipanggil sesudah RUTA dibuat, untuk pindah ke Keterangan ART. */
  onAdded: (nomor: number) => void
}

/** Dialog Tambah RUTA, dipakai bersama oleh menu samping dan Dashboard. */
export function TambahRutaDialog({ open, onOpenChange, onAdded }: TambahRutaDialogProps) {
  const { addRt } = useLembarInternal()
  const [nomorInput, setNomorInput] = useState("")
  const [addMsg, setAddMsg] = useState("")

  useEffect(() => {
    if (!open) return
    setNomorInput("")
    setAddMsg("")
  }, [open])

  async function handleAdd() {
    const nomor = parseNomorRuta(nomorInput)
    if (nomor === null) {
      setAddMsg("Nomor RUTA harus angka 1 sampai 10.")
      return
    }
    const result = await addRt(nomor, () => {
      onOpenChange(false)
      onAdded(nomor)
    })
    if (result === "ada") setAddMsg(`RUTA ${nomor} sudah ada untuk triwulan ini.`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-role="nav-ruta-dialog" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Tambah RUTA</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void handleAdd()
          }}
        >
          <label htmlFor="nav-ruta-nomor-input" className="text-sm font-medium">
            Nomor RUTA (1 sampai 10)
          </label>
          <Input
            id="nav-ruta-nomor-input"
            data-role="nav-ruta-nomor"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={nomorInput}
            onChange={(event) => setNomorInput(event.target.value)}
          />
          {addMsg ? (
            <p data-role="nav-ruta-msg" role="status" className="text-sm text-destructive">
              {addMsg}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" data-role="nav-ruta-cancel" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" data-role="nav-ruta-save">
              Tambah
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
