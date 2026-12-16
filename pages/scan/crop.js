// pages/scan/crop.js — muat foto, putar, crop dua sudut, pratinjau, keluarkan base64 JPEG (T-018).
import { cropPlan, moveCorner } from "./crop-math.js";

const FULL = Object.freeze({ left: 0, top: 0, right: 1, bottom: 1 });
const PRIVACY = "Foto dikirim ke Google. Pastikan nama dan alamat responden tidak ikut.";

const button = (role, text, className = "btn h-11") =>
  Object.assign(document.createElement("button"), { type: "button", className, textContent: text });
const withRole = (node, role) => ((node.dataset.role = role), node);

export function mountCropper(container, { file, sendLabel, onDone, onCancel, onError }) {
  let bitmap = null;
  let source = null; // canvas gambar sesudah diputar
  let turns = 0;
  let rect = FULL;
  let destroyed = false;

  const stage = document.createElement("div");
  stage.className = "relative self-center w-fit touch-none";
  const view = document.createElement("canvas");
  view.className = "block max-w-full max-h-[45vh]";
  const box = document.createElement("div");
  box.className = "absolute border-2 border-primary pointer-events-none";
  stage.append(view, box);

  const preview = withRole(document.createElement("canvas"), "crop-preview");
  preview.className = "self-center max-w-full max-h-[25vh] border border-base-300";

  for (const [corner, label] of [["tl", "Sudut kiri atas"], ["br", "Sudut kanan bawah"]]) {
    const handle = withRole(button("", "", "btn btn-primary btn-circle size-11 absolute -translate-x-1/2 -translate-y-1/2 touch-none"), `crop-${corner}`);
    handle.setAttribute("aria-label", label);
    handle.addEventListener("pointerdown", (event) => handle.setPointerCapture(event.pointerId));
    handle.addEventListener("pointermove", (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const area = view.getBoundingClientRect();
      rect = moveCorner(rect, corner, (event.clientX - area.left) / area.width, (event.clientY - area.top) / area.height);
      place();
    });
    handle.addEventListener("pointerup", draw);
    stage.append(handle);
  }
  const [tl, br] = stage.querySelectorAll("button");

  function place() {
    const percent = (value) => `${value * 100}%`;
    Object.assign(box.style, {
      left: percent(rect.left),
      top: percent(rect.top),
      width: percent(rect.right - rect.left),
      height: percent(rect.bottom - rect.top),
    });
    Object.assign(tl.style, { left: percent(rect.left), top: percent(rect.top) });
    Object.assign(br.style, { left: percent(rect.right), top: percent(rect.bottom) });
  }

  function draw() {
    const { sx, sy, sw, sh, dw, dh } = cropPlan(rect, source.width, source.height);
    Object.assign(preview, { width: dw, height: dh });
    preview.getContext("2d").drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
  }

  function rotate() {
    const side = turns % 2 === 1;
    // Sisi terpanjang dibatasi agar canvas tidak melebihi batas memori HP.
    const scale = Math.min(1, 4000 / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    source = Object.assign(document.createElement("canvas"), { width: side ? h : w, height: side ? w : h });
    const context = source.getContext("2d");
    context.translate(source.width / 2, source.height / 2);
    context.rotate((turns * Math.PI) / 2);
    context.drawImage(bitmap, -w / 2, -h / 2, w, h);
    Object.assign(view, { width: source.width, height: source.height });
    view.getContext("2d").drawImage(source, 0, 0);
    rect = FULL;
    place();
    draw();
  }

  const note = Object.assign(document.createElement("p"), { className: "text-sm", textContent: PRIVACY });
  const actions = document.createElement("div");
  actions.className = "flex flex-wrap gap-2";
  const turn = withRole(button("", "Putar"), "crop-rotate");
  const retry = withRole(button("", "Foto ulang"), "crop-retry");
  const send = withRole(button("", sendLabel, "btn btn-primary h-11"), "crop-send");
  turn.addEventListener("click", () => {
    turns = (turns + 1) % 4;
    rotate();
  });
  retry.addEventListener("click", () => onCancel());
  send.addEventListener("click", () => {
    if (send.disabled) return;
    send.disabled = true;
    draw(); // kotak bisa bergeser tanpa pointerup; yang terkirim harus sama dengan kotak di layar
    preview.toBlob(
      (blob) => {
        if (!blob) return onError("Foto tidak bisa diproses.");
        const reader = new FileReader();
        reader.onload = () => !destroyed && onDone(String(reader.result).split(",")[1]);
        reader.readAsDataURL(blob);
      },
      "image/jpeg",
      0.9,
    );
  });
  actions.append(turn, retry, send);

  createImageBitmap(file, { imageOrientation: "from-image" }).then(
    (result) => {
      if (destroyed) return result.close();
      bitmap = result;
      container.replaceChildren(stage, preview, note, actions);
      rotate();
    },
    () => !destroyed && onError("Foto tidak bisa dibuka."),
  );

  return {
    destroy() {
      destroyed = true;
      bitmap?.close();
      container.replaceChildren();
    },
  };
}
