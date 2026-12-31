import { ChevronRightIcon } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { summarize } from "../domain/rules"
import type { ArtTarget, Finding } from "../domain/types"
import { FindingBadges } from "./FindingBadges"
import { useLembarInternal } from "./LembarProvider"

/** Label dan pesan temuan; menjadi tombol bila temuan punya sel tujuan (onGo). */
export function FindingText({ finding, goRole, onGo }: { finding: Finding; goRole: string; onGo?: () => void }) {
  const isError = finding.level === "error"
  const content = (
    <>
      <Badge variant={isError ? "destructive" : "warning"}>{isError ? "Error" : "Peringatan"}</Badge>
      <span className="min-w-0 flex-1">{finding.message}</span>
    </>
  )
  if (!onGo) return content
  return (
    <Button
      type="button"
      variant="ghost"
      data-role={goRole}
      onClick={onGo}
      className="w-full justify-start gap-2 px-1 py-1 text-left whitespace-normal"
    >
      {content}
      <ChevronRightIcon data-icon="inline-end" aria-hidden="true" />
    </Button>
  )
}

export function Ringkasan({ onOpenFinding }: { onOpenFinding?: (target: ArtTarget) => void }) {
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
      {!ruleSet && rulesError ? (
        <Alert data-role="ringkasan-rules-error" role="status" variant="warning">
          <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
            <Badge variant="warning">Peringatan</Badge>
            <span>Aturan pemeriksaan gagal dimuat. Muat ulang halaman.</span>
          </AlertDescription>
        </Alert>
      ) : !ruleSet ? (
        <p className="text-sm text-muted-foreground">Memuat aturan...</p>
      ) : ordered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tidak ada temuan.</p>
      ) : (
        ordered.map((finding) => {
          const isError = finding.level === "error"
          const { col } = finding
          return (
            <Alert
              key={finding.key}
              data-role="ringkasan-finding"
              data-level={finding.level}
              data-key={finding.key}
              variant={isError ? "destructive" : "warning"}
              className="bg-card"
            >
              <AlertDescription className="flex flex-wrap items-center gap-2 text-foreground">
                <FindingText
                  finding={finding}
                  goRole="ringkasan-finding-go"
                  onGo={
                    onOpenFinding && col && rt.art.length > 0
                      ? () => onOpenFinding({ rtId: rt.id, row: finding.row ?? 0, col })
                      : undefined
                  }
                />
              </AlertDescription>
            </Alert>
          )
        })
      )}
    </div>
  )
}
