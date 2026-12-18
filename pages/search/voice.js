// Pembungkus Web Speech API untuk pencarian suara (T-030, D-046).
// Tanpa ketergantungan DOM agar bisa diuji di Node.

const ERROR_TEXT = Object.freeze({
  "not-allowed": "Izin mikrofon ditolak. Aktifkan di setelan peramban.",
  "service-not-allowed": "Izin mikrofon ditolak. Aktifkan di setelan peramban.",
  network: "Pencarian suara butuh internet. Gunakan ketik.",
  "no-speech": "Suara tidak terdengar. Coba lagi.",
});

const DEFAULT_ERROR_TEXT = "Pencarian suara gagal. Coba lagi.";

/**
 * Mengambil konstruktor SpeechRecognition yang tersedia pada objek window.
 * @param {Window | object | null | undefined} win
 * @returns {Function | null}
 */
export function getRecognition(win) {
  return win?.SpeechRecognition ?? win?.webkitSpeechRecognition ?? null;
}

/**
 * Memetakan kode galat Web Speech API ke pesan bahasa Indonesia (D-046).
 * @param {string | undefined} code
 * @returns {string}
 */
export function voiceErrorText(code) {
  return Object.hasOwn(ERROR_TEXT, code) ? ERROR_TEXT[code] : DEFAULT_ERROR_TEXT;
}

function cleanTranscript(results) {
  const list = Array.from(results ?? []);
  const raw = list.map((item) => item?.[0]?.transcript ?? "").join(" ");
  return raw.trim().replace(/\.+$/, "").trim();
}

/**
 * Memulai satu sesi pengenalan suara bahasa Indonesia (`id-ID`).
 * Setelah `abort()` dipanggil, tidak ada callback (`onText`, `onError`, `onEnd`) yang dipicu.
 * @param {Function} Recognition
 * @param {{ onText?: (text: string, isFinal: boolean) => void, onError?: (message: string) => void, onEnd?: () => void }} [callbacks]
 * @returns {{ stop(): void, abort(): void }}
 */
export function startVoice(Recognition, { onText, onError, onEnd } = {}) {
  const rec = new Recognition();
  rec.lang = "id-ID";
  rec.interimResults = true;
  rec.continuous = false;

  let aborted = false;

  rec.onresult = (event) => {
    if (aborted) return;
    const results = Array.from(event?.results ?? []);
    const text = cleanTranscript(results);
    const isFinal = results.length > 0 && results.every((item) => Boolean(item?.isFinal));
    onText?.(text, isFinal);
  };

  rec.onerror = (event) => {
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
      onError?.(voiceErrorText(error?.name));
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
