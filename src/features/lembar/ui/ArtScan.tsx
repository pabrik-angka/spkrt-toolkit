import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { AlertTriangleIcon } from "lucide-react"
import { Cropper } from "@/components/common/Cropper"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { createKeyStore } from "@/services/gemini/key-store"
import type { readArt as readArtDefault } from "../domain/art-reader"
import type { ArtRow } from "../domain/types"

const PRIVACY_TEXT =
  "Foto akan dikirim ke Model AI. Potong mulai dari kolom (3): kolom Nama tidak boleh ikut. Hanya kolom (3) sampai (15)."

export interface ArtScanProps {
  rowCount: number
  disabled: boolean
  readArt: typeof readArtDefault
  keyStore: ReturnType<typeof createKeyStore>
  onDraft: (rows: ArtRow[]) => void
}

/**
 * Foto, crop, dan baca tabel ART. Tidak menyimpan apa pun selain API key.
 * Pemanggil memberi `key` per RT: respons yang datang sesudah pindah RT diabaikan karena komponen ini sudah dilepas.
 */
export function ArtScan({ rowCount, disabled, readArt, keyStore, onDraft }: ArtScanProps) {
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [canRetry, setCanRetry] = useState(false)
  const [needKey, setNeedKey] = useState(false)
  const [keyInput, setKeyInput] = useState("")
  const [crop, setCrop] = useState<{ file: File; seq: number } | null>(null)

  const cameraRef = useRef<HTMLInputElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const seqRef = useRef(0)
  const imageRef = useRef<string | null>(null)
  const memoryKeyRef = useRef("")
  const busyRef = useRef(false)
  const destroyedRef = useRef(false)

  useEffect(() => {
    destroyedRef.current = false
    return () => {
      destroyedRef.current = true
    }
  }, [])

  async function send() {
    const imageBase64 = imageRef.current
    if (busyRef.current || !imageBase64) return
    setErrorMsg("")
    setCanRetry(false)
    // Keadaan RT bisa berubah saat crop terbuka: periksa lagi tepat sebelum kirim. Foto tetap dipegang untuk kirim ulang.
    if (disabled) {
      setErrorMsg("RT ini sedang terkunci, bentrok, atau belum tersimpan. Foto belum dikirim.")
      setCanRetry(true)
      return
    }
    const apiKey = memoryKeyRef.current || keyStore.getKey()
    setNeedKey(!apiKey)
    if (!apiKey) return

    busyRef.current = true
    setBusy(true)
    try {
      const rows = await readArt({ imageBase64, apiKey })
      if (!destroyedRef.current) onDraft(rows)
    } catch (error) {
      if (destroyedRef.current) return
      const err = error as { message?: string; kind?: string } | null
      setErrorMsg(err?.message ?? String(error))
      setCanRetry(true)
      setNeedKey(err?.kind === "key")
    }
    busyRef.current = false
    if (!destroyedRef.current) setBusy(false)
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    imageRef.current = null
    setErrorMsg("")
    setCanRetry(false)
    seqRef.current += 1
    setCrop({ file, seq: seqRef.current })
  }

  function handleSaveKey() {
    const trimmed = keyInput.trim()
    if (!trimmed) return
    memoryKeyRef.current = trimmed
    keyStore.setKey(trimmed)
    setKeyInput("")
    void send()
  }

  const blocked = disabled || busy

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" data-role="s-scan-open-camera" disabled={blocked} onClick={() => cameraRef.current?.click()}>
          Foto tabel ART
        </Button>
        <Button type="button" variant="outline" data-role="s-scan-open-file" disabled={blocked} onClick={() => fileRef.current?.click()}>
          Dari galeri
        </Button>
        {/* Input disembunyikan penuh: target sentuhnya adalah tombol di atas. */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          data-role="s-scan-camera"
          hidden
          disabled={blocked}
          onChange={handleFile}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          data-role="s-scan-file"
          hidden
          disabled={blocked}
          onChange={handleFile}
        />
      </div>

      <Alert data-role="s-scan-privacy" variant="warning">
        <AlertTriangleIcon aria-hidden="true" />
        <AlertDescription>{PRIVACY_TEXT}</AlertDescription>
      </Alert>

      {needKey ? (
        <div className="flex flex-wrap gap-2">
          <Input
            type="password"
            autoComplete="off"
            placeholder="API key Gemini"
            aria-label="API key Gemini"
            data-role="s-scan-key-input"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            className="flex-1"
          />
          <Button type="button" data-role="s-scan-key-save" disabled={blocked} onClick={handleSaveKey}>
            Simpan
          </Button>
        </div>
      ) : null}

      {busy ? (
        <div
          data-role="s-scan-status"
          aria-live="polite"
          aria-busy="true"
          className="flex flex-col gap-2 rounded-lg border border-border bg-muted p-3"
        >
          <span className="text-sm font-medium">Membaca tabel… bisa sampai 2 menit</span>
          <Skeleton className="h-3 w-3/4" />
        </div>
      ) : null}

      {errorMsg ? (
        <Alert data-role="s-scan-error" variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      ) : null}

      {canRetry ? (
        <Button
          type="button"
          variant="outline"
          data-role="s-scan-retry"
          disabled={blocked}
          className="self-start"
          onClick={() => void send()}
        >
          Kirim ulang
        </Button>
      ) : null}

      {crop ? (
        <div className="flex flex-col gap-3">
          {rowCount > 0 ? (
            <Alert variant="warning">
              <AlertDescription>Baris lama akan diganti</AlertDescription>
            </Alert>
          ) : null}
          <Cropper
            key={crop.seq}
            file={crop.file}
            sendLabel="Kirim"
            onDone={(imageBase64) => {
              imageRef.current = imageBase64
              setCrop(null)
              void send()
            }}
            onCancel={() => setCrop(null)}
            onError={(message) => {
              setCrop(null)
              setErrorMsg(message)
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
