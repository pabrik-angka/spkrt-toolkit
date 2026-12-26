import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { cropPlan, moveCorner, type CropRect } from "@/lib/crop-math"
import { cn } from "@/lib/utils"

const FULL: Readonly<CropRect> = Object.freeze({ left: 0, top: 0, right: 1, bottom: 1 })
const MAX_STAGE_SIDE = 4000

export interface CropperProps {
  file: File
  sendLabel: string
  onDone: (imageBase64: string) => void
  onCancel: () => void
  onError: (message: string) => void
}

/** Pemotong dan pemutar foto dua sudut dengan pratinjau langsung serta keluaran JPEG sisi terpanjang <= 2000 px. */
export function Cropper({ file, sendLabel, onDone, onCancel, onError }: CropperProps) {
  const [ready, setReady] = useState(false)
  const [sending, setSending] = useState(false)

  const bitmapRef = useRef<ImageBitmap | null>(null)
  const sourceRef = useRef<HTMLCanvasElement | null>(null)
  const viewRef = useRef<HTMLCanvasElement | null>(null)
  const previewRef = useRef<HTMLCanvasElement | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const tlRef = useRef<HTMLButtonElement | null>(null)
  const brRef = useRef<HTMLButtonElement | null>(null)

  const turnsRef = useRef(0)
  const rectRef = useRef<CropRect>(FULL)
  const cancelledRef = useRef(false)
  const callbacksRef = useRef({ onDone, onError })
  callbacksRef.current = { onDone, onError }

  const place = useCallback(() => {
    const rect = rectRef.current
    const percent = (value: number) => `${value * 100}%`
    if (boxRef.current) {
      boxRef.current.style.left = percent(rect.left)
      boxRef.current.style.top = percent(rect.top)
      boxRef.current.style.width = percent(rect.right - rect.left)
      boxRef.current.style.height = percent(rect.bottom - rect.top)
    }
    if (tlRef.current) {
      tlRef.current.style.left = percent(rect.left)
      tlRef.current.style.top = percent(rect.top)
    }
    if (brRef.current) {
      brRef.current.style.left = percent(rect.right)
      brRef.current.style.top = percent(rect.bottom)
    }
  }, [])

  const drawPreview = useCallback(() => {
    const source = sourceRef.current
    const preview = previewRef.current
    if (!source || !preview) return
    const { sx, sy, sw, sh, dw, dh } = cropPlan(rectRef.current, source.width, source.height)
    preview.width = dw
    preview.height = dh
    preview.getContext("2d")?.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh)
  }, [])

  const renderRotation = useCallback(() => {
    const bitmap = bitmapRef.current
    const view = viewRef.current
    if (!bitmap || !view) return
    const side = turnsRef.current % 2 === 1
    // Sisi terpanjang dibatasi agar canvas tidak melebihi batas memori HP.
    const scale = Math.min(1, MAX_STAGE_SIDE / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)

    const source = document.createElement("canvas")
    source.width = side ? h : w
    source.height = side ? w : h
    const context = source.getContext("2d")
    if (context) {
      context.translate(source.width / 2, source.height / 2)
      context.rotate((turnsRef.current * Math.PI) / 2)
      context.drawImage(bitmap, -w / 2, -h / 2, w, h)
    }
    sourceRef.current = source

    view.width = source.width
    view.height = source.height
    view.getContext("2d")?.drawImage(source, 0, 0)
    rectRef.current = FULL
    place()
    drawPreview()
  }, [drawPreview, place])

  useEffect(() => {
    cancelledRef.current = false
    turnsRef.current = 0
    rectRef.current = FULL
    sourceRef.current = null
    setReady(false)
    setSending(false)

    createImageBitmap(file, { imageOrientation: "from-image" }).then(
      (result) => {
        if (cancelledRef.current) {
          result.close()
          return
        }
        bitmapRef.current = result
        setReady(true)
      },
      () => {
        if (!cancelledRef.current) callbacksRef.current.onError("Foto tidak bisa dibuka.")
      },
    )

    return () => {
      cancelledRef.current = true
      bitmapRef.current?.close()
      bitmapRef.current = null
    }
  }, [file])

  useLayoutEffect(() => {
    if (ready) renderRotation()
  }, [ready, renderRotation])

  useEffect(() => {
    const view = viewRef.current
    const tl = tlRef.current
    const br = brRef.current
    if (!view || !tl || !br) return

    const attach = (handle: HTMLButtonElement, corner: "tl" | "br") => {
      const onDown = (event: PointerEvent) => {
        handle.setPointerCapture(event.pointerId)
      }
      const onMove = (event: PointerEvent) => {
        if (!handle.hasPointerCapture(event.pointerId)) return
        const area = view.getBoundingClientRect()
        if (area.width <= 0 || area.height <= 0) return
        rectRef.current = moveCorner(
          rectRef.current,
          corner,
          (event.clientX - area.left) / area.width,
          (event.clientY - area.top) / area.height,
        )
        place()
      }
      const onUp = () => {
        drawPreview()
      }
      handle.addEventListener("pointerdown", onDown)
      handle.addEventListener("pointermove", onMove)
      handle.addEventListener("pointerup", onUp)
      return () => {
        handle.removeEventListener("pointerdown", onDown)
        handle.removeEventListener("pointermove", onMove)
        handle.removeEventListener("pointerup", onUp)
      }
    }

    const cleanTl = attach(tl, "tl")
    const cleanBr = attach(br, "br")
    return () => {
      cleanTl()
      cleanBr()
    }
  }, [drawPreview, place])

  function handleRotate() {
    turnsRef.current = (turnsRef.current + 1) % 4
    renderRotation()
  }

  function handleSend() {
    if (sending || !sourceRef.current || !previewRef.current) return
    setSending(true)
    // Kotak bisa bergeser tanpa pointerup; yang terkirim harus sama dengan kotak di layar.
    drawPreview()
    previewRef.current.toBlob(
      (blob) => {
        if (cancelledRef.current) return
        if (!blob) {
          callbacksRef.current.onError("Foto tidak bisa diproses.")
          return
        }
        const reader = new FileReader()
        reader.onload = () => {
          if (!cancelledRef.current) {
            callbacksRef.current.onDone(String(reader.result).split(",")[1] ?? "")
          }
        }
        reader.readAsDataURL(blob)
      },
      "image/jpeg",
      0.9,
    )
  }

  return (
    <div className={cn("flex flex-col gap-3", !ready && "hidden")} hidden={!ready}>
      <div className="relative w-fit self-center touch-none">
        <canvas ref={viewRef} className="block max-h-[45vh] max-w-full" />
        <div
          ref={boxRef}
          className="pointer-events-none absolute border-2 border-primary"
        />
        <Button
          ref={tlRef}
          type="button"
          variant="default"
          size="icon"
          data-role="crop-tl"
          aria-label="Sudut kiri atas"
          className="absolute -translate-x-1/2 -translate-y-1/2 touch-none rounded-full"
        />
        <Button
          ref={brRef}
          type="button"
          variant="default"
          size="icon"
          data-role="crop-br"
          aria-label="Sudut kanan bawah"
          className="absolute -translate-x-1/2 -translate-y-1/2 touch-none rounded-full"
        />
      </div>

      <canvas
        ref={previewRef}
        data-role="crop-preview"
        className="max-h-[25vh] max-w-full self-center border border-border"
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" data-role="crop-rotate" onClick={handleRotate}>
          Putar
        </Button>
        <Button type="button" variant="outline" data-role="crop-retry" onClick={onCancel}>
          Foto ulang
        </Button>
        <Button type="button" variant="default" data-role="crop-send" disabled={sending} onClick={handleSend}>
          {sendLabel}
        </Button>
      </div>
    </div>
  )
}
