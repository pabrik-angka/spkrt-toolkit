// pages/scan/scan.js — layar Scan Dokumen: foto, key, kirim ulang, tabel, pencocokan, draf (T-018).
import { badgeView } from "../../src/lib/badge.ts";
import { mountCropper } from "./crop.js";
import { FIELDS, readTable as readTableDefault } from "../../src/services/gemini/gemini.ts";
import { filterCandidates, findCandidates, pickAuto } from "../../src/features/scan/domain/match.ts";
import { chooseCode, createRow, editField, needsAttention } from "../../src/features/scan/domain/rows.ts";

const UNSAVED = "Draf tidak tersimpan di perangkat.";
const CLEAR_TEXT = "Hapus semua";
// Penggelapan warna tombol/kode khusus tema corporate diatur lewat css/app.css.
const BTN_PRIMARY = "btn-primary btn-scan-primary";
const BTN_SUCCESS = "btn-success btn-scan-success";
const GRID = "grid grid-cols-[2.75rem_1fr_auto] md:grid-cols-[2.75rem_2rem_1fr_1fr_8rem_1fr_1fr] gap-x-2 gap-y-1 items-center";
const LABELS = { no: "No", jenis: "Jenis", kualitas: "Kualitas", jumlah: "Jumlah dan satuan", nilai: "Nilai (Rp)", cara: "Cara perolehan", pasar: "Jenis pasar" };

function el(tag, className = "", props = {}, role) {
  const node = Object.assign(document.createElement(tag), { className, ...props });
  if (role) node.dataset.role = role;
  return node;
}

export function mountScanPage(container, { dbClient, ensureDb, store, readTable = readTableDefault, openPicker, onClose }) {
  let cropper = null;
  let rows = store.loadDraft();
  let round = 0; // hasil pencocokan dari putaran lama dibuang
  let matching = false;
  let clearTimer = null;
  let sheet = null;
  const views = [];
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
  const privacy = el("div", "alert alert-warning", {}, "scan-privacy");
  privacy.setAttribute("role", "alert");
  const privacyIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  privacyIcon.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  privacyIcon.setAttribute("class", "h-6 w-6 shrink-0 stroke-current");
  privacyIcon.setAttribute("fill", "none");
  privacyIcon.setAttribute("viewBox", "0 0 24 24");
  privacyIcon.setAttribute("aria-hidden", "true");
  const privacyPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  privacyPath.setAttribute("stroke-linecap", "round");
  privacyPath.setAttribute("stroke-linejoin", "round");
  privacyPath.setAttribute("stroke-width", "2");
  privacyPath.setAttribute("d", "M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z");
  privacyIcon.append(privacyPath);
  privacy.append(privacyIcon, el("span", "", { textContent: "Foto akan dikirim ke Model AI. Pastikan nama dan alamat responden tidak ikut. Lakukan cropping bila perlu." }));
  const loadingBox = el("div", "skeleton w-full p-4 flex flex-col gap-2", { hidden: true }, "scan-skeleton");
  loadingBox.setAttribute("aria-live", "polite");
  loadingBox.setAttribute("aria-busy", "true");
  loadingBox.append(
    el("span", "text-sm font-medium", { textContent: "Membaca tabel…" }),
    el("div", "h-3 w-3/4 rounded bg-base-300/60"),
    el("div", "h-3 w-1/2 rounded bg-base-300/60"),
  );
  const errorBox = el("div", "alert alert-error alert-soft text-sm", { hidden: true }, "scan-error");
  errorBox.setAttribute("role", "alert");
  const retry = el("button", "btn h-11", { type: "button", textContent: "Kirim ulang", hidden: true }, "scan-retry");

  const keyBox = el("div", "flex flex-wrap gap-2", { hidden: true });
  const keyInput = el("input", "input h-11 flex-1", { type: "password", placeholder: "API key Gemini", autocomplete: "off" }, "scan-key-input");
  keyInput.setAttribute("aria-label", "API key Gemini");
  const keySave = el("button", "btn btn-primary h-11", { type: "button", textContent: "Simpan" }, "scan-key-save");
  keyBox.append(keyInput, keySave);

  const cropSlot = el("div", "flex flex-col gap-3 px-6");
  const head = el("div", `hidden md:grid ${GRID} text-xs font-semibold`);
  head.append(...["", "No", "Jenis", "Kualitas", "Kode", "Hal LK", "Hal S"].map((textContent) => el("span", "", { textContent })));
  const list = el("ul", "divide-y divide-base-200");
  const clear = el("button", "btn h-11 self-start", { type: "button", textContent: CLEAR_TEXT }, "scan-clear");
  root.append(header, pickers, privacy, keyBox, loadingBox, status, errorBox, retry, cropSlot, head, list, clear);
  container.replaceChildren(root);

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  function persist() {
    if (!store.saveDraft(rows)) status.textContent = UNSAVED;
  }

  function pageCell(row, side, label) {
    const cell = el("div", "flex flex-wrap items-center gap-1 text-xs", {}, `row-${side}`);
    cell.append(el("span", "font-semibold md:hidden", { textContent: label }));
    if (!row.kode) cell.append(el("span", "", { textContent: "-" }));
    else {
      const view = badgeView(row[side]);
      cell.append(el("span", `badge badge-sm ${view.className}`, { textContent: view.text }), el("span", "font-mono break-words", { textContent: view.detail }));
    }
    return cell;
  }

  // Hanya ringkasan yang dirender ulang, agar fokus di isian detail tidak hilang.
  function renderSummary(i) {
    const row = rows[i];
    const { summary, toggle } = views[i];
    const names = el("div", "flex flex-col min-w-0 text-sm md:contents");
    names.append(
      el("span", "hidden md:block", { textContent: row.no }),
      el("span", "font-medium break-words", { textContent: row.jenis }),
      el("span", "break-words", { textContent: row.kualitas }),
    );
    const tone = row.kode ? BTN_SUCCESS : matching ? "" : BTN_PRIMARY;
    const code = el("button", `btn btn-sm h-11 font-mono ${tone}`, { type: "button", textContent: row.kode ?? (matching ? "Mencocokkan…" : "Pilih kode") }, "row-kode");
    code.addEventListener("click", () => openSheet(i));
    const pages = el("div", "col-start-2 col-span-2 flex flex-wrap gap-x-4 gap-y-1 md:contents");
    pages.append(pageCell(row, "lk", "LK"), pageCell(row, "s", "S"));
    summary.replaceChildren(toggle, names, code, pages);
    if (needsAttention(row)) summary.append(el("span", "col-start-2 col-span-2 text-xs text-warning-content bg-warning rounded-field px-2 w-fit", { textContent: "⚠ Perlu dicek" }, "row-warn"));
  }

  function closeSheet() {
    const dialog = sheet;
    sheet = null;
    if (dialog?.open) dialog.close();
    dialog?.remove();
  }

  function candOption(candidate, onChoose) {
    const option = el("button", "btn h-auto min-h-11 w-full shrink-0 flex-col items-start gap-1 py-2 text-left font-normal", { type: "button" }, "cand-option");
    option.append(
      el("span", "font-mono text-lg font-semibold cand-kode-text", { textContent: candidate.kode }, "cand-kode"),
      el("span", "text-sm font-medium break-words", { textContent: candidate.nama }),
      el("span", "text-sm break-words", { textContent: candidate.namaKual }),
    );
    for (const [side, label] of [["lk", "LK"], ["s", "S"]]) {
      const view = badgeView(candidate[side]);
      const line = el("span", "flex flex-wrap items-center gap-1 text-xs");
      line.append(
        el("span", "font-semibold", { textContent: label }),
        el("span", `badge badge-sm ${view.className}`, { textContent: view.text }),
        el("span", "font-mono break-words", { textContent: view.detail }),
      );
      option.append(line);
    }
    option.addEventListener("click", () => onChoose(candidate));
    return option;
  }

  async function openSheet(i) {
    closeSheet();
    const current = round;
    const { jenis, kualitas } = rows[i];
    // Pilihan dibuang bila baris diganti scan baru atau dihapus selagi panel atau picker terbuka.
    const valid = () => !destroyed && current === round && rows[i]?.jenis === jenis && rows[i]?.kualitas === kualitas;
    const apply = (choice) => {
      if (!choice || !valid()) return;
      rows[i] = chooseCode(rows[i], choice);
      renderSummary(i);
      persist();
    };

    const dialog = el("dialog", "modal modal-bottom sm:modal-middle", {}, "cand-sheet");
    const box = el("div", "modal-box flex flex-col gap-2 max-h-[85vh]");
    const handle = el("div", "mx-auto h-1 w-10 shrink-0 rounded-full bg-base-300 sm:hidden");
    handle.setAttribute("aria-hidden", "true");
    const options = el("div", "flex flex-col gap-2 overflow-y-auto flex-1 min-h-0");
    const manual = el("button", `btn h-11 shrink-0 ${BTN_PRIMARY}`, { type: "button", textContent: "Pilih manual" }, "cand-manual");
    manual.addEventListener("click", async () => {
      closeSheet();
      apply(await openPicker(rows[i]));
    });
    const title = [jenis, kualitas].filter(Boolean).join(" / ") || "Pilih kode";
    const heading = el("h3", "text-sm font-semibold break-words shrink-0", { textContent: title });
    box.append(handle, heading, options, manual);
    const backdrop = el("form", "modal-backdrop", { method: "dialog" });
    backdrop.append(el("button", "", { type: "submit", textContent: "tutup" }));
    dialog.append(box, backdrop);
    dialog.addEventListener("close", () => {
      if (sheet === dialog) sheet = null;
      dialog.remove();
    });
    sheet = dialog;
    root.append(dialog);
    dialog.showModal();

    const note = (text) => options.replaceChildren(el("p", "text-sm", { textContent: text }));
    const renderList = (items) => {
      if (!items.length) return note("Tidak ada calon yang cocok.");
      options.replaceChildren(
        ...items.map((c) =>
          candOption(c, (choice) => {
            closeSheet();
            apply(choice);
          }),
        ),
      );
    };
    const show = (candidates) => {
      if (!candidates.length) return note("Tidak ada calon kode.");
      if (candidates.length > 5 && !box.querySelector('[data-role="cand-filter"]')) {
        const filter = el("input", "input font-mono w-full h-11 shrink-0", {
          type: "search",
          autocomplete: "off",
          placeholder: "Cari di daftar calon",
        }, "cand-filter");
        filter.setAttribute("aria-label", "Cari di daftar calon");
        filter.addEventListener("input", () => {
          renderList(filterCandidates(candidates, filter.value));
        });
        options.before(filter);
      }
      renderList(candidates);
    };
    if (rows[i].candidates.length) return show(rows[i].candidates);
    note("Mencocokkan…");
    try {
      await ensureDb();
      const candidates = await findCandidates(dbClient, { jenis, kualitas });
      if (sheet !== dialog || !valid()) return;
      rows[i] = { ...rows[i], candidates };
      persist();
      show(candidates);
    } catch (error) {
      if (sheet === dialog) note(`Gagal mencocokkan kode: ${error?.message ?? error}`);
    }
  }

  function renderRows() {
    views.length = 0;
    head.hidden = !rows.length;
    clear.hidden = !rows.length;
    list.replaceChildren(
      ...rows.map((row, i) => {
        const item = el("li", "py-2 flex flex-col gap-2", {}, "scan-row");
        const summary = el("div", GRID);
        const toggle = el("button", "btn btn-square size-11", { type: "button", textContent: "+" }, "row-toggle");
        toggle.setAttribute("aria-label", "Detail baris");
        toggle.setAttribute("aria-expanded", "false");
        const detail = el("div", "grid grid-cols-2 gap-2", { hidden: true }, "row-detail");
        for (const field of FIELDS.filter((f) => f !== "no")) {
          const label = el("label", "flex flex-col text-xs", { textContent: LABELS[field] });
          const input = el("input", "input h-11 w-full", { value: row[field] }, `detail-${field}`);
          input.addEventListener("input", () => {
            rows[i] = editField(rows[i], field, input.value);
            renderSummary(i);
            persist();
          });
          label.append(input);
          detail.append(label);
        }
        toggle.addEventListener("click", () => {
          detail.hidden = !detail.hidden;
          toggle.textContent = detail.hidden ? "+" : "−";
          toggle.setAttribute("aria-expanded", String(!detail.hidden));
        });
        views.push({ summary, toggle });
        item.append(summary, detail);
        renderSummary(i);
        return item;
      }),
    );
  }

  async function matchRows() {
    const current = ++round;
    const stale = () => destroyed || current !== round;
    matching = true;
    renderRows();
    try {
      await ensureDb();
      for (let i = 0; i < rows.length && !stale(); i += 1) {
        const { jenis, kualitas } = rows[i];
        const candidates = await findCandidates(dbClient, { jenis, kualitas });
        const row = rows[i];
        if (stale() || row.jenis !== jenis || row.kualitas !== kualitas || row.kode) continue;
        const auto = pickAuto(candidates);
        rows[i] = { ...(auto ? chooseCode(row, auto) : row), candidates };
        renderSummary(i);
        persist();
      }
    } catch (error) {
      if (!stale()) showError(`Gagal mencocokkan kode: ${error?.message ?? error}`);
    }
    if (stale()) return;
    matching = false;
    rows.forEach((_, i) => renderSummary(i));
  }

  function disarmClear() {
    clearTimeout(clearTimer);
    clearTimer = null;
    clear.textContent = CLEAR_TEXT;
  }
  clear.addEventListener("click", () => {
    if (clearTimer === null) {
      clear.textContent = "Yakin hapus?";
      clearTimer = setTimeout(disarmClear, 3000);
      return;
    }
    disarmClear();
    round += 1;
    matching = false;
    rows = [];
    renderRows();
    persist();
  });

  function closeCropper() {
    cropper?.destroy();
    cropper = null;
    cropSlot.replaceChildren();
  }

  function openCropper(file) {
    closeCropper();
    lastImage = null; // foto lama tidak boleh terkirim lewat Simpan selagi foto baru di-crop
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
    loadingBox.hidden = !value;
    status.textContent = "";
  }

  async function send() {
    if (busy || !lastImage) return;
    showError("");
    retry.hidden = true;
    const apiKey = memoryKey || store.getKey();
    keyBox.hidden = Boolean(apiKey);
    if (!apiKey) return;
    setBusy(true);
    try {
      const read = await readTable({ imageBase64: lastImage, apiKey });
      if (destroyed) return;
      rows = read.map(createRow);
      setBusy(false);
      persist();
      matchRows();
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
  renderRows();

  return {
    destroy() {
      destroyed = true;
      clearTimeout(clearTimer);
      closeSheet();
      closeCropper();
      container.replaceChildren();
    },
  };
}
