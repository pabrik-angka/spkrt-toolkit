// pages/scan/scan.js — layar Scan Dokumen: foto, key, kirim ulang, daftar baris (T-018 Task 2).
import { mountCropper } from "./crop.js";
import { readTable as readTableDefault } from "./gemini.js";
import { createRow } from "./rows.js";

const SENDING = "Membaca tabel… bisa sampai 1 menit";

function el(tag, className = "", props = {}, role) {
  const node = Object.assign(document.createElement(tag), { className, ...props });
  if (role) node.dataset.role = role;
  return node;
}

export function mountScanPage(container, { store, readTable = readTableDefault, onClose }) {
  let cropper = null;
  let rows = [];
  let lastImage = null;
  let memoryKey = ""; // dipakai bila storage diblokir
  let busy = false;
  let destroyed = false;

  const root = el("div", "flex flex-col gap-3 text-base-content");
  const close = el("button", "btn h-11", { type: "button", textContent: "Tutup" }, "scan-close");
  const header = el("div", "flex items-center justify-between gap-2");
  header.append(el("h2", "text-base font-semibold", { textContent: "Scan Dokumen" }), close);

  const inputs = [];
  const pickers = el("div", "flex flex-wrap gap-2");
  for (const [role, text, capture] of [["scan-camera", "Ambil foto", "environment"], ["scan-file", "Pilih dari galeri", null]]) {
    const label = el("label", "btn btn-primary h-11", { textContent: text });
    const input = el("input", "sr-only", { type: "file", accept: "image/*" }, role);
    if (capture) input.setAttribute("capture", capture);
    input.addEventListener("change", () => {
      const file = input.files[0];
      input.value = "";
      if (file) openCropper(file);
    });
    label.append(input);
    pickers.append(label);
    inputs.push(input);
  }

  const status = el("p", "text-sm", {}, "scan-status");
  status.setAttribute("aria-live", "polite");
  const errorBox = el("div", "alert alert-error alert-soft text-sm", { hidden: true }, "scan-error");
  errorBox.setAttribute("role", "alert");
  const retry = el("button", "btn h-11", { type: "button", textContent: "Kirim ulang", hidden: true }, "scan-retry");

  const keyBox = el("div", "flex flex-wrap gap-2", { hidden: true });
  const keyInput = el("input", "input h-11 flex-1", { type: "password", placeholder: "API key Gemini", autocomplete: "off" }, "scan-key-input");
  keyInput.setAttribute("aria-label", "API key Gemini");
  const keySave = el("button", "btn btn-primary h-11", { type: "button", textContent: "Simpan" }, "scan-key-save");
  keyBox.append(keyInput, keySave);

  const cropSlot = el("div", "flex flex-col gap-3 px-6");
  const list = el("ul", "list divide-y divide-base-200");
  root.append(header, pickers, keyBox, status, errorBox, retry, cropSlot, list);
  container.replaceChildren(root);

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function renderRows() {
    list.replaceChildren(
      ...rows.map((row) => {
        const item = el("li", "list-row px-1", {}, "scan-row");
        item.append(el("span", "text-sm break-words", { textContent: `${row.jenis} / ${row.kualitas}` }));
        return item;
      }),
    );
  }

  function closeCropper() {
    cropper?.destroy();
    cropper = null;
    cropSlot.replaceChildren();
  }

  function openCropper(file) {
    closeCropper();
    showError("");
    retry.hidden = true;
    const host = el("div", "flex flex-col gap-3");
    if (rows.length) cropSlot.append(el("p", "alert alert-warning alert-soft text-sm", { textContent: "Baris lama akan diganti" }));
    cropSlot.append(host);
    cropper = mountCropper(host, {
      file,
      sendLabel: rows.length ? `Kirim dan ganti ${rows.length} baris` : "Kirim",
      onDone(image) {
        lastImage = image;
        closeCropper();
        send();
      },
      onCancel: closeCropper,
      onError(message) {
        closeCropper();
        showError(message);
      },
    });
  }

  function setBusy(value) {
    busy = value;
    for (const input of inputs) {
      input.disabled = value;
      input.parentElement.classList.toggle("btn-disabled", value);
    }
    keySave.disabled = value;
    status.textContent = value ? SENDING : "";
  }

  async function send() {
    if (busy || !lastImage) return;
    showError("");
    retry.hidden = true;
    const apiKey = store.getKey() || memoryKey;
    keyBox.hidden = Boolean(apiKey);
    if (!apiKey) return;
    setBusy(true);
    try {
      const read = await readTable({ imageBase64: lastImage, apiKey });
      if (destroyed) return;
      rows = read.map(createRow);
      const saved = store.saveDraft(rows);
      renderRows();
      setBusy(false);
      if (!saved) status.textContent = "Draf tidak tersimpan di perangkat.";
    } catch (error) {
      if (destroyed) return;
      setBusy(false);
      showError(error?.message ?? String(error));
      retry.hidden = false;
      keyBox.hidden = error?.kind !== "key";
    }
  }

  keySave.addEventListener("click", () => {
    const key = keyInput.value.trim();
    if (!key) return;
    memoryKey = key;
    store.setKey(key);
    keyInput.value = "";
    send();
  });
  retry.addEventListener("click", send);
  close.addEventListener("click", () => onClose());

  return {
    destroy() {
      destroyed = true;
      closeCropper();
      container.replaceChildren();
    },
  };
}
