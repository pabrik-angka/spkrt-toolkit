export const JENIS_DOKUMEN = ["HR", "BL", "LK", "S"] as const
export type JenisDokumen = (typeof JENIS_DOKUMEN)[number]

export type Acara = { tanggal: string; judul: string; jenis?: JenisDokumen }

/** YYYY-MM-DD menurut jam lokal (toISOString memakai UTC dan bisa mundur sehari). */
export function kunciTanggal(date: Date): string {
  const dua = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${dua(date.getMonth() + 1)}-${dua(date.getDate())}`
}

/** Tanggal lokal dari YYYY-MM-DD; null bila format salah atau tanggalnya tidak ada. */
export function tanggalLokal(teks: string): Date | null {
  const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks)
  if (!cocok) return null
  const date = new Date(Number(cocok[1]), Number(cocok[2]) - 1, Number(cocok[3]))
  return kunciTanggal(date) === teks ? date : null
}

export function parseJadwal(raw: unknown): Acara[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((baris: unknown) => {
    if (typeof baris !== "object" || baris === null) return []
    const { tanggal, judul, jenis } = baris as Record<string, unknown>
    if (typeof tanggal !== "string" || typeof judul !== "string") return []
    if (!tanggalLokal(tanggal) || !judul.trim()) return []
    // Jenis yang tak dikenal diabaikan; acaranya tetap tampil.
    const dikenal = JENIS_DOKUMEN.find((j) => j === jenis)
    return [{ tanggal, judul: judul.trim(), ...(dikenal && { jenis: dikenal }) }]
  })
}

export function acaraPada(list: readonly Acara[], date: Date): Acara[] {
  const kunci = kunciTanggal(date)
  return list.filter((acara) => acara.tanggal === kunci)
}
