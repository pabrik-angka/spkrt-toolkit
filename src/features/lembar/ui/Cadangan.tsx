import { useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useLembarInternal } from "./LembarProvider"

export function CadanganDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const lembar = useLembarInternal()
  const { importBlockReason, exportError } = lembar
  const [importResult, setImportResult] = useState<{ text: string; failed: boolean } | null>(null)

  function runImport(file: File) {
    setImportResult(null)
    void lembar.importFile(file).then((result) => {
      if (result.text) setImportResult(result)
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-role="cadangan-dialog" showCloseButton={false} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cadangan</DialogTitle>
          <DialogDescription>Ekspor atau impor data Lembar Bantu.</DialogDescription>
        </DialogHeader>
        <Button
          type="button"
          variant="outline"
          data-role="s-export"
          className="min-w-11 self-start"
          onClick={() => void lembar.exportAll()}
        >
          Ekspor cadangan
        </Button>
        {exportError ? (
          <Alert data-role="s-export-error" role="alert" variant="destructive">
            <AlertDescription>{exportError}</AlertDescription>
          </Alert>
        ) : null}
        <label htmlFor="s-import-input" className="text-sm font-medium">
          Impor cadangan (berkas .json)
        </label>
        <Input
          id="s-import-input"
          data-role="s-import"
          type="file"
          accept="application/json,.json"
          disabled={importBlockReason !== ""}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Dikosongkan agar berkas yang sama bisa dipilih lagi.
            event.target.value = ""
            if (file) lembar.guard(() => runImport(file))
          }}
        />
        {importBlockReason ? (
          <p data-role="s-import-reason" className="text-sm text-muted-foreground">
            {importBlockReason}
          </p>
        ) : null}
        {importResult ? (
          <Alert
            data-role="s-import-result"
            role={importResult.failed ? "alert" : "status"}
            variant={importResult.failed ? "destructive" : "default"}
          >
            <AlertDescription>{importResult.text}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="button" variant="ghost" data-role="cadangan-close" onClick={() => onOpenChange(false)}>
          Tutup
        </Button>
      </DialogContent>
    </Dialog>
  )
}
