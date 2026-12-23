/** Memetakan hasil `syncDatabase` menjadi teks dan kelas varian alert DaisyUI. */
export function toastSpec(result: { state?: string; updated?: boolean; error?: unknown } | null | undefined) {
  switch (result?.state) {
    case "ready":
      return {
        text: result.updated ? "Database diperbarui." : "Database sudah terbaru.",
        variant: "alert-success",
      };
    case "offline-fallback":
      return {
        text: "Offline: tidak bisa memeriksa pembaruan.",
        variant: "alert-warning",
      };
    case "version-mismatch":
      return {
        text: "Versi database belum cocok; muat ulang nanti.",
        variant: "alert-warning",
      };
    default:
      return {
        text: `Pembaruan gagal: ${result?.error ?? ""}`,
        variant: "alert-error",
      };
  }
}