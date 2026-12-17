// Toast shell aplikasi (T-027, D-043): memetakan hasil cek database dan menampilkan
// satu toast sementara di atas-tengah tanpa innerHTML.

const DEFAULT_TOAST_MS = 2000;
const timers = new WeakMap();
const wrappers = new WeakMap();

/**
 * Memetakan hasil `syncDatabase` menjadi teks dan kelas varian alert DaisyUI.
 * @param {{ state?: string, updated?: boolean, error?: unknown }} result
 * @returns {{ text: string, variant: "alert-success" | "alert-warning" | "alert-error" }}
 */
export function toastSpec(result) {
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

/**
 * Menampilkan satu toast di atas-tengah dokumen lalu menghapusnya setelah `ms` milidetik.
 * Panggilan baru menggantikan toast sebelumnya agar tidak menumpuk.
 * @param {Document} doc
 * @param {{ text: string, variant: string }} spec
 * @param {number} [ms]
 */
export function showToast(doc, spec, ms = DEFAULT_TOAST_MS) {
  const prevTimer = timers.get(doc);
  if (prevTimer !== undefined) clearTimeout(prevTimer);

  wrappers.get(doc)?.remove();

  const wrap = doc.createElement("div");
  wrap.className = "toast toast-top toast-center z-50 pointer-events-none";

  const alert = doc.createElement("div");
  // Pada corporate, token --color-success bawaan berkontras 3,29:1 terhadap putih; penggelapan 85% memberi 4,90:1.
  const corporateSuccessFix =
    spec.variant === "alert-success"
      ? " [[data-theme=corporate]_&]:![--alert-color:color-mix(in_oklab,var(--color-success)_85%,black)]"
      : "";
  alert.className = `alert ${spec.variant}${corporateSuccessFix} shadow-sm text-sm`;
  alert.dataset.role = "app-toast";
  alert.setAttribute("role", "status");
  alert.textContent = spec.text;

  wrap.append(alert);
  doc.body.append(wrap);
  wrappers.set(doc, wrap);

  const timer = setTimeout(() => {
    if (wrappers.get(doc) === wrap) {
      wrap.remove();
      wrappers.delete(doc);
      timers.delete(doc);
    }
  }, ms);
  timers.set(doc, timer);
}
