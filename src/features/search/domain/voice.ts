// Pembungkus Web Speech API untuk pencarian suara (T-030, D-046).
// Tanpa ketergantungan DOM agar bisa diuji di Node.

type ResultLike = { isFinal?: boolean; [index: number]: { transcript?: string } | undefined };
export type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  // Handler bertipe unknown agar SpeechRecognition asli dan tiruan tes sama-sama cocok.
  onresult: unknown;
  onerror: unknown;
  onend: unknown;
  start(): void;
  stop?(): void;
  abort?(): void;
};
export type RecognitionCtor = new () => RecognitionLike;
export type VoiceCallbacks = {
  onText?: (text: string, isFinal: boolean) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
};

const ERROR_TEXT: Readonly<Record<string, string>> = Object.freeze({
  "not-allowed": "Izin mikrofon ditolak. Aktifkan di setelan peramban.",
  "service-not-allowed": "Izin mikrofon ditolak. Aktifkan di setelan peramban.",
  network: "Pencarian suara butuh internet. Gunakan ketik.",
  "no-speech": "Suara tidak terdengar. Coba lagi.",
});

const DEFAULT_ERROR_TEXT = "Pencarian suara gagal. Coba lagi.";

/** Mengambil konstruktor SpeechRecognition yang tersedia pada objek window. */
export function getRecognition(win: object | null | undefined): RecognitionCtor | null {
  const host = win as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | null | undefined;
  return host?.SpeechRecognition ?? host?.webkitSpeechRecognition ?? null;
}

/** Memetakan kode galat Web Speech API ke pesan bahasa Indonesia (D-046). */
export function voiceErrorText(code: string | undefined) {
  return Object.hasOwn(ERROR_TEXT, code as string) ? ERROR_TEXT[code as string] : DEFAULT_ERROR_TEXT;
}

function cleanTranscript(results: ResultLike[]) {
  const list = Array.from(results ?? []);
  const raw = list.map((item) => item?.[0]?.transcript ?? "").join(" ");
  return raw.trim().replace(/\.+$/, "").trim();
}

/**
 * Memulai satu sesi pengenalan suara bahasa Indonesia (`id-ID`).
 * Setelah `abort()` dipanggil, tidak ada callback (`onText`, `onError`, `onEnd`) yang dipicu.
 */
export function startVoice(Recognition: RecognitionCtor, { onText, onError, onEnd }: VoiceCallbacks = {}) {
  const rec = new Recognition();
  rec.lang = "id-ID";
  rec.interimResults = true;
  rec.continuous = false;

  let aborted = false;

  rec.onresult = (event: { results?: ArrayLike<ResultLike> } | null | undefined) => {
    if (aborted) return;
    const results = Array.from(event?.results ?? []);
    const text = cleanTranscript(results);
    const isFinal = results.length > 0 && results.every((item) => Boolean(item?.isFinal));
    onText?.(text, isFinal);
  };

  rec.onerror = (event: { error?: string } | null | undefined) => {
    if (aborted) return;
    onError?.(voiceErrorText(event?.error));
  };

  rec.onend = () => {
    if (aborted) return;
    onEnd?.();
  };

  try {
    rec.start();
  } catch (error) {
    if (!aborted) {
      onError?.(voiceErrorText((error as { name?: string } | null | undefined)?.name));
      onEnd?.();
    }
  }

  return {
    stop() {
      try {
        rec.stop?.();
      } catch {
        // Menghentikan sesi yang sudah selesai aman diabaikan.
      }
    },
    abort() {
      if (aborted) return;
      aborted = true;
      try {
        rec.abort?.();
      } catch {
        // Membatalkan sesi yang sudah berhenti aman diabaikan.
      }
    },
  };
}
