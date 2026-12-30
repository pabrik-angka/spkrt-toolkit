import type { Finding } from "@/features/lembar"

export type Route =
  | { view: "cari" | "dashboard" | "bantuan" }
  | { view: "art" | "lk" | "s" | "ringkasan"; nomor: number }

export function countLevels(findings: Finding[]): { error: number; warning: number } {
  const total = { error: 0, warning: 0 }
  for (const finding of findings) {
    if (!finding.dicek) total[finding.level] += 1
  }
  return total
}
