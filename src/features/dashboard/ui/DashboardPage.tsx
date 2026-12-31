import { useEffect, useState, type ReactNode } from "react"
import { Effect } from "@animate-ui/react/primitives/effects/effect"
import { useReducedMotion } from "motion/react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { dashboardStats } from "../domain/stats"
import { JadwalCard } from "./JadwalCard"

type Temuan = { level: "error" | "warning"; dicek?: boolean }
type Ruta = { id: string; nomorRt: string; art: readonly unknown[] }
type Level = Temuan["level"]

const LEVEL_LABEL: Record<Level, string> = { error: "error", warning: "peringatan" }

/** Kartu masuk berurutan sebagai satu rangkaian: fade dan geser saja, mati pada reduced motion (D-096). */
function Kartu({ urutan, children }: { urutan: number; children: ReactNode }) {
  const reduce = useReducedMotion()
  return (
    <Effect
      fade={!reduce}
      slide={reduce ? false : { direction: "up", offset: 12 }}
      delay={urutan * 80}
      transition={{ type: "tween", duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Effect>
  )
}

export function DashboardPage<T extends Ruta>({
  rts,
  findings,
  loaded,
  listError,
  rulesError,
  onOpenRingkasan,
  cadangan,
}: {
  rts: readonly T[]
  findings: (rt: T) => readonly Temuan[]
  /** true sesudah daftar RUTA dan aturan selesai dimuat. */
  loaded: boolean
  listError: string
  rulesError: string
  onOpenRingkasan: (rt: T) => void
  cadangan: ReactNode
}) {
  const stats = dashboardStats(rts, findings)
  const [dipilih, setDipilih] = useState<Level | null>(null)
  // Bar mulai dari 0 dan menahan nilai lama selama memuat, sehingga bergerak lama -> baru (D-095).
  const [progres, setProgres] = useState(0)
  const target = (stats.didata / stats.total) * 100

  useEffect(() => {
    if (!loaded) return
    // Dua frame: nilai awal harus sempat tergambar agar transisi berjalan.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setProgres(target))
    })
    return () => cancelAnimationFrame(frame)
  }, [loaded, target])

  const bermasalah = dipilih
    ? rts.filter((rt) => findings(rt).some((f) => f.level === dipilih && !f.dicek))
    : []

  return (
    <div className="flex flex-col gap-4">
      <Kartu urutan={0}>
        <Card data-role="dash-ruta" role="region" aria-label="Ruta">
          <CardHeader>
            <CardTitle>
              <h2 className="font-heading text-base font-semibold">Ruta</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {listError ? (
              <Alert role="alert" variant="destructive">
                <AlertDescription>{listError}</AlertDescription>
              </Alert>
            ) : (
              <>
                <p data-role="dash-didata" className="text-sm">
                  {loaded ? `Ruta didata ${stats.didata} dari ${stats.total}` : "Ruta didata: memuat..."}
                </p>
                <Progress data-role="dash-progres" aria-label="Ruta didata" value={progres} />
                {rulesError ? (
                  <Alert role="alert" variant="destructive">
                    <AlertDescription>{rulesError}</AlertDescription>
                  </Alert>
                ) : loaded ? (
                  <div className="grid grid-cols-2 gap-2">
                    {(["error", "warning"] as const).map((level) => (
                      <Button
                        key={level}
                        type="button"
                        variant={dipilih === level ? "secondary" : "outline"}
                        data-role={`dash-${level}`}
                        aria-expanded={dipilih === level}
                        disabled={stats[level] === 0}
                        onClick={() => setDipilih(dipilih === level ? null : level)}
                      >
                        {`${stats[level]} ${LEVEL_LABEL[level]}`}
                      </Button>
                    ))}
                  </div>
                ) : null}
                {bermasalah.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {bermasalah.map((rt) => (
                      <li key={rt.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          className="w-full justify-start"
                          data-role="dash-temuan-row"
                          onClick={() => onOpenRingkasan(rt)}
                        >
                          {`RUTA ${rt.nomorRt} - buka Ringkasan`}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </Kartu>
      <Kartu urutan={1}>
        <JadwalCard />
      </Kartu>
      <Kartu urutan={2}>
        <Card data-role="dash-cadangan" role="region" aria-label="Cadangan">
          <CardHeader>
            <CardTitle>
              <h2 className="font-heading text-base font-semibold">Cadangan</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">{cadangan}</CardContent>
        </Card>
      </Kartu>
    </div>
  )
}
