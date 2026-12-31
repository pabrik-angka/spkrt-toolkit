import { useCallback, useEffect, useState } from "react"
import { id as localeId } from "react-day-picker/locale"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { acaraPada, parseJadwal, tanggalLokal, type Acara, type JenisDokumen } from "../domain/jadwal"

const tanggalPanjang = (date: Date) =>
  date.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

/** Titik di bawah angka; pindah ke warna teks tombol saat tanggalnya terpilih. Warnanya dari WARNA. */
const TITIK =
  "after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:z-20 after:size-1.5 after:-translate-x-1/2 after:rounded-full data-[selected=true]:after:bg-primary-foreground"

/** Kelas ditulis utuh agar terbaca Tailwind. */
const WARNA: Record<JenisDokumen, { titik: string; label: string }> = {
  HR: { titik: "after:bg-blue-600", label: "bg-blue-700" },
  BL: { titik: "after:bg-green-600", label: "bg-green-700" },
  LK: { titik: "after:bg-orange-600", label: "bg-orange-700" },
  S: { titik: "after:bg-purple-600", label: "bg-purple-700" },
}

export function JadwalCard() {
  const [jadwal, setJadwal] = useState<Acara[] | null>(null)
  const [gagal, setGagal] = useState(false)
  const [tanggal, setTanggal] = useState(() => new Date())

  const muat = useCallback(async () => {
    setGagal(false)
    try {
      const respons = await fetch("./data/jadwal.json")
      if (!respons.ok) throw new Error(`HTTP ${respons.status}`)
      setJadwal(parseJadwal(await respons.json()))
    } catch {
      setGagal(true)
    }
  }, [])

  useEffect(() => {
    void muat()
  }, [muat])

  const berjadwal = (jadwal ?? []).flatMap((acara) => tanggalLokal(acara.tanggal) ?? [])
  const acara = acaraPada(jadwal ?? [], tanggal)

  // Satu jenis pada tanggal itu: titik berwarna. Campuran atau tanpa jenis: titik netral.
  const jenisTunggal = (date: Date) => {
    const [pertama, ...lain] = acaraPada(jadwal ?? [], date)
    return pertama && lain.every((a) => a.jenis === pertama.jenis) ? pertama.jenis : undefined
  }

  return (
    <Card data-role="dash-jadwal" role="region" aria-label="Jadwal">
      <CardHeader>
        <CardTitle>
          <h2 className="font-heading text-base font-semibold">Jadwal</h2>
        </CardTitle>
      </CardHeader>
      {/* px-2: 7 sel x 44 px harus muat pada lebar 360 px. */}
      <CardContent className="flex flex-col gap-3 px-2">
        <Calendar
          mode="single"
          required
          locale={localeId}
          selected={tanggal}
          onSelect={setTanggal}
          defaultMonth={tanggal}
          className="w-full bg-transparent p-0"
          modifiers={{
            acara: berjadwal,
            netral: berjadwal.filter((date) => !jenisTunggal(date)),
            HR: berjadwal.filter((date) => jenisTunggal(date) === "HR"),
            BL: berjadwal.filter((date) => jenisTunggal(date) === "BL"),
            LK: berjadwal.filter((date) => jenisTunggal(date) === "LK"),
            S: berjadwal.filter((date) => jenisTunggal(date) === "S"),
          }}
          modifiersClassNames={{
            acara: TITIK,
            netral: "after:bg-foreground",
            HR: WARNA.HR.titik,
            BL: WARNA.BL.titik,
            LK: WARNA.LK.titik,
            S: WARNA.S.titik,
          }}
          labels={{
            labelPrevious: () => "Bulan sebelumnya",
            labelNext: () => "Bulan berikutnya",
            labelDayButton: (date, modifiers) =>
              [
                tanggalPanjang(date),
                modifiers.acara && "ada acara",
                modifiers.today && "hari ini",
                modifiers.selected && "dipilih",
              ]
                .filter(Boolean)
                .join(", "),
          }}
        />
        <div data-role="dash-acara" aria-live="polite" className="flex flex-col gap-2 px-2 text-sm">
          <p className="font-medium">{tanggalPanjang(tanggal)}</p>
          {gagal ? (
            <Alert role="alert" variant="destructive">
              <AlertDescription className="flex flex-col items-start gap-2">
                Jadwal tidak bisa dimuat.
                <Button type="button" variant="outline" onClick={() => void muat()}>
                  Coba lagi
                </Button>
              </AlertDescription>
            </Alert>
          ) : jadwal === null ? (
            <Skeleton role="status" aria-label="Memuat jadwal" className="h-10 w-full" />
          ) : acara.length === 0 ? (
            <p className="text-muted-foreground">Tidak ada acara.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {acara.map((item, i) => (
                <li key={i} className="rounded-md bg-muted p-2">
                  {item.jenis && (
                    <span
                      className={`mr-2 inline-block rounded px-1.5 text-xs font-semibold text-white ${WARNA[item.jenis].label}`}
                    >
                      {item.jenis}
                    </span>
                  )}
                  {item.judul}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
