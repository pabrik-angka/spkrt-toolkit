export type ToastVariant = "success" | "warning" | "error";

export interface ToastSpec {
  text: string;
  variant: ToastVariant;
}

/** Memetakan hasil `syncDatabase` menjadi teks dan varian toast. */
export function toastSpec(
  result: { state?: string; updated?: boolean; error?: unknown } | null | undefined,
): ToastSpec {
  switch (result?.state) {
    case "ready":
      return {
        text: result.updated ? "Database diperbarui." : "Database sudah terbaru.",
        variant: "success",
      };
    case "offline-fallback":
      return {
        text: "Offline: tidak bisa memeriksa pembaruan.",
        variant: "warning",
      };
    case "version-mismatch":
      return {
        text: "Versi database belum cocok; muat ulang nanti.",
        variant: "warning",
      };
    default:
      return {
        text: `Pembaruan gagal: ${result?.error ?? ""}`,
        variant: "error",
      };
  }
}
