import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { summarize } from "../domain/rules"
import { FindingBadges } from "./FindingBadges"
import { useLembarInternal } from "./LembarProvider"

export function Ringkasan() {
  const { rts, currentId, findings, ruleSet, rulesError } = useLembarInternal()
  const rt = rts.find((item) => item.id === currentId)
  if (!rt) {
    return (
      <Empty className="border py-6">
        <EmptyHeader>
          <EmptyTitle className="text-sm font-normal">Pilih RUTA lewat menu.</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  const all = findings(rt)
  const open = all.filter((f) => !f.dicek)
  const ordered = [...open.filter((f) => f.level === "error"), ...open.filter((f) => f.level !== "error")]

  return (
    <div className="flex flex-col gap-3 py-2 text-foreground">
      <h2 className="font-heading text-base font-semibold">{`Ringkasan RUTA ${rt.nomorRt}`}</h2>
      <FindingBadges {...summarize(all)} />
      {!ruleSet ? (
        <p className="text-sm text-muted-foreground">
          {rulesError ? "Aturan pemeriksaan gagal dimuat. Muat ulang halaman." : "Memuat aturan..."}
        </p>
      ) : ordered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tidak ada temuan.</p>
      ) : (
        ordered.map((finding) => {
          const isError = finding.level === "error"
          return (
            <Alert
              key={finding.key}
              data-role="ringkasan-finding"
              data-level={finding.level}
              variant={isError ? "destructive" : "warning"}
              className="bg-card"
            >
              <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
                <Badge variant={isError ? "destructive" : "warning"}>{isError ? "Error" : "Peringatan"}</Badge>
                <span>{finding.message}</span>
              </AlertDescription>
            </Alert>
          )
        })
      )}
    </div>
  )
}
