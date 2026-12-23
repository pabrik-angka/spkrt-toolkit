// src/features/lembar/data/transfer.ts — unduh dan salin teks untuk jalur gagal simpan Lembar Bantu (D-055 butir 4).
// Dipakai layar Dokumen S (T-038) dan kelak ekspor/impor (T-040). Tidak menyimpan apa pun.

/**
 * Mengunduh `text` sebagai berkas `filename` lewat Blob dan tautan unduh sementara.
 * Tautan dibuang segera; alamat Blob dilepas sesaat kemudian agar unduhan sempat dimulai.
 */
export function downloadText(filename: string, text: string, doc: Document = document) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const link = doc.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  const timer = setTimeout(() => URL.revokeObjectURL(url), 10000);
  timer.unref?.();
}

/** Menyalin `text` ke clipboard. `false` bila clipboard tidak ada atau menolak; tidak pernah melempar. */
export async function copyText(
  text: string,
  nav: { clipboard?: { writeText?: (text: string) => Promise<unknown> } } | null | undefined = globalThis.navigator,
) {
  try {
    if (typeof nav?.clipboard?.writeText !== "function") return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
