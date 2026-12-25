import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"

const MIC_ICON_URL = "./assets/icons/mic.png"

export const VOICE_INFO_TEXT =
  "Butuh internet dan peramban Chrome, Edge, atau Safari. Izinkan mikrofon saat diminta. Suara dikirim ke layanan pengenal suara peramban; jangan sebut nama atau alamat responden."

export function VoiceDialog({
  infoOpen,
  recordingOpen,
  transcript,
  onInfoStart,
  onInfoCancel,
  onRecordingCancel,
}: {
  infoOpen: boolean
  recordingOpen: boolean
  transcript: string
  onInfoStart: () => void
  onInfoCancel: () => void
  onRecordingCancel: () => void
}) {
  return (
    <>
      <AlertDialog
        open={infoOpen}
        onOpenChange={(open) => {
          if (!open) onInfoCancel()
        }}
      >
        <AlertDialogContent data-role="voice-info">
          <AlertDialogHeader>
            <AlertDialogTitle className="sr-only">Informasi pencarian suara</AlertDialogTitle>
            <Alert data-role="voice-info-alert">
              <AlertDescription className="text-card-foreground">{VOICE_INFO_TEXT}</AlertDescription>
            </Alert>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-role="voice-info-cancel" onClick={onInfoCancel}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction data-role="voice-info-start" onClick={onInfoStart}>
              Mulai bicara
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Sheet
        open={recordingOpen}
        onOpenChange={(open) => {
          if (!open) onRecordingCancel()
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          data-role="voice-dialog"
          className="mx-auto flex data-[side=bottom]:h-60 max-w-xl flex-col justify-between gap-0 rounded-t-2xl p-6"
        >
          <SheetHeader className="gap-1 p-0">
            <SheetTitle className="font-heading text-base font-semibold text-foreground">Mendengarkan…</SheetTitle>
            <p
              data-role="voice-transcript"
              aria-live="polite"
              className="min-h-6 truncate font-mono text-sm text-muted-foreground"
            >
              {transcript}
            </p>
          </SheetHeader>

          <div
            data-role="voice-aura"
            className="pointer-events-none absolute inset-0 m-auto grid size-20 place-items-center rounded-full bg-primary/10"
          >
            <span
              data-role="voice-pulse"
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-primary/20 animate-ping motion-reduce:animate-none"
            />
            <div className="relative grid size-16 place-items-center rounded-full bg-card">
              <img
                data-role="voice-icon"
                src={MIC_ICON_URL}
                alt=""
                aria-hidden="true"
                width={48}
                height={48}
                className="size-12 pointer-events-none"
              />
            </div>
          </div>

          <SheetFooter className="flex-row justify-end p-0">
            <Button type="button" variant="outline" data-role="voice-cancel" onClick={onRecordingCancel}>
              Batal
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}
