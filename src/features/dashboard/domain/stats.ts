// Tanpa impor: fitur tidak boleh mengimpor fitur lain, jadi bentuk data dinyatakan di sini.
type RutaRingkas = { nomorRt: string; art: readonly unknown[] }
type TemuanRingkas = { level: "error" | "warning"; dicek?: boolean }

export type DashboardStats = { didata: number; total: 10; error: number; warning: number }

export function dashboardStats<T extends RutaRingkas>(
  rts: readonly T[],
  findings: (rt: T) => readonly TemuanRingkas[],
): DashboardStats {
  const didata = new Set<number>()
  let error = 0
  let warning = 0
  for (const rt of rts) {
    const nomor = Number(rt.nomorRt)
    if (rt.art.length > 0 && Number.isInteger(nomor) && nomor >= 1 && nomor <= 10) didata.add(nomor)
    for (const finding of findings(rt)) {
      if (finding.dicek) continue
      if (finding.level === "error") error += 1
      else warning += 1
    }
  }
  return { didata: didata.size, total: 10, error, warning }
}
