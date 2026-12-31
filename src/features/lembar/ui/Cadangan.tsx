import { useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useLembarInternal } from "./LembarProvider"

/** Isi kartu Cadangan di Dashboard (D-092). */
export function CadanganPanel() {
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
    <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">Ekspor atau impor data Lembar Bantu.</p>
        <Button
          type="button"
          variant="outline"
          data-role="dash-export"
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
          data-role="dash-import"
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
        {importBlockReason === "Sedang mengimpor..." ? (
          <p data-role="s-import-reason" role="status" className="text-sm text-muted-foreground">
            {importBlockReason}
          </p>
        ) : importBlockReason ? (
          <Alert data-role="s-import-reason" role="status" variant="warning">
            <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
              <Badge variant="warning">Peringatan</Badge>
              <span>{importBlockReason}</span>
            </AlertDescription>
          </Alert>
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
    </div>
  )
}
