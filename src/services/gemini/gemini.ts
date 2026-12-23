// Klien Gemini untuk membaca tabel dari gambar hasil crop (D-032). Tanpa DOM.
export const MODELS = Object.freeze(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
export const FIELDS = Object.freeze(["no", "jenis", "kualitas", "jumlah", "nilai", "cara", "pasar"]);

const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";
const PROMPT =
  "Gambar ini tabel daftar komoditas tulisan tangan. Salin setiap baris yang terisi, apa adanya, " +
  "tanpa memperbaiki ejaan atau menebak. Kolom: no (Nomor Urut), jenis (Jenis Barang), " +
  "kualitas (Kualitas/Merek), jumlah (Jumlah dan Satuan), nilai (Nilai Rp), " +
  "cara (kode Cara Perolehan), pasar (kode Jenis Pasar). Sel kosong diisi string kosong.";
const SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: Object.fromEntries(FIELDS.map((f) => [f, { type: "string" }])),
        required: [...FIELDS],
      },
    },
  },
  required: ["rows"],
};

// Spesifikasi tabel yang dibaca: daftar kolom, prompt, dan skema jawaban. Bawaan = tabel komoditas (D-032);
// spesifikasi lain (mis. ART Blok IV.1, D-054) diberikan lewat parameter `spec` tanpa mengubah jalur komoditas.
export const KOMODITAS_SPEC = Object.freeze({ fields: FIELDS, prompt: PROMPT, schema: SCHEMA });

export type ScanErrorKind = "key" | "offline" | "busy" | "bad-response" | "http";
export interface TableSpec {
  readonly fields: readonly string[];
  readonly prompt: string;
  readonly schema: object;
}
export type TableRow = Record<string, string>;
export interface FetchInit {
  method: string;
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
}
export interface FetchResult {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}
export interface ReadTableOptions {
  imageBase64: string;
  apiKey: string;
  fetchImpl?: (url: string, init: FetchInit) => Promise<FetchResult>;
  models?: readonly string[];
  timeoutMs?: number;
  spec?: TableSpec;
}
interface GeminiBody {
  candidates?: { content?: { parts?: ({ text?: unknown; thought?: boolean } | null)[] } }[];
}

export class ScanError extends Error {
  kind: ScanErrorKind;

  constructor(kind: ScanErrorKind, message: string) {
    super(message);
    this.name = "ScanError";
    this.kind = kind;
  }
}

export function buildRequest(imageBase64: string, spec: TableSpec = KOMODITAS_SPEC) {
  return {
    contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: imageBase64 } }, { text: spec.prompt }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: "MEDIUM" },
      responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: spec.schema } },
    },
  };
}

export function parseResponse(body: unknown, spec: TableSpec = KOMODITAS_SPEC): TableRow[] {
  const parts = (body as GeminiBody | null | undefined)?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.filter((p) => typeof p?.text === "string" && !p.thought).map((p) => p?.text).join("");
  let rows: unknown;
  try {
    rows = JSON.parse(text).rows;
  } catch {
    throw new ScanError("bad-response", "Jawaban Gemini tidak bisa dibaca.");
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new ScanError("bad-response", "Tidak ada baris tabel yang terbaca.");
  }
  return rows.map((row: Record<string, unknown> | null) =>
    Object.fromEntries(spec.fields.map((f) => [f, String(row?.[f] ?? "").trim()])));
}

const isTimeout = (error: unknown) => {
  const name = (error as { name?: unknown } | null | undefined)?.name;
  return name === "TimeoutError" || name === "AbortError";
};
const timeoutError = (timeoutMs: number) =>
  new ScanError("offline", `Gemini tidak membalas dalam batas waktu ${Math.round(timeoutMs / 1000)} detik. Coba lagi.`);

export async function readTable({
  imageBase64,
  apiKey,
  fetchImpl = fetch,
  models = MODELS,
  timeoutMs = 120000,
  spec = KOMODITAS_SPEC,
}: ReadTableOptions) {
  const body = JSON.stringify(buildRequest(imageBase64, spec));
  const deadline = Date.now() + timeoutMs;
  let notFound = 0;
  let timedOut = false;
  let sawBusy = false;
  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    const remaining = Math.max(1, deadline - Date.now());
    const attemptMs = i < models.length - 1 ? Math.max(1, Math.floor(remaining * 0.75)) : remaining;
    let res;
    try {
      res = await fetchImpl(`${BASE}${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(attemptMs),
      });
    } catch (error) {
      if (isTimeout(error)) {
        timedOut = true;
        continue;
      }
      throw new ScanError("offline", "Tidak bisa menghubungi Gemini. Periksa internet lalu coba lagi.");
    }
    if (res.ok) {
      let data: unknown = null;
      try {
        data = await res.json();
      } catch (error) {
        if (isTimeout(error)) {
          timedOut = true;
          continue;
        }
      }
      return parseResponse(data, spec);
    }
    if (res.status === 404) {
      notFound += 1;
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      sawBusy = true;
      continue;
    }
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403 || /API[_ ]key/i.test(detail)) {
      throw new ScanError("key", "API key ditolak. Ganti API key.");
    }
    throw new ScanError("http", `Gemini membalas galat ${res.status}.`);
  }
  if (notFound > 0 && notFound === models.length) {
    throw new ScanError("http", "Gemini: model tidak ditemukan. Hubungi pengelola aplikasi.");
  }
  if (!sawBusy && timedOut) {
    throw timeoutError(timeoutMs);
  }
  throw new ScanError("busy", "Gemini sedang sibuk atau kuota habis. Coba lagi beberapa saat.");
}
