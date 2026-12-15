// pages/scan/crop-math.js — hitungan crop; rect dalam fraksi 0..1 terhadap gambar.
export const MIN_SIDE = 0.05;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Geser sudut "tl" atau "br" ke titik (x, y) tanpa melewati sudut lawannya. */
export function moveCorner(rect, corner, x, y) {
  const { left, top, right, bottom } = rect;
  return corner === "tl"
    ? { left: clamp(x, 0, right - MIN_SIDE), top: clamp(y, 0, bottom - MIN_SIDE), right, bottom }
    : { left, top, right: clamp(x, left + MIN_SIDE, 1), bottom: clamp(y, top + MIN_SIDE, 1) };
}

/** Area sumber dalam piksel dan ukuran keluaran dengan sisi terpanjang <= maxSide. */
export function cropPlan(rect, width, height, maxSide = 2000) {
  const sx = Math.round(rect.left * width);
  const sy = Math.round(rect.top * height);
  const sw = Math.max(1, Math.round((rect.right - rect.left) * width));
  const sh = Math.max(1, Math.round((rect.bottom - rect.top) * height));
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  return { sx, sy, sw, sh, dw: Math.max(1, Math.round(sw * scale)), dh: Math.max(1, Math.round(sh * scale)) };
}
