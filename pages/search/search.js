// View layar Cari Kode (T-009, D-020, D-021): merender state controller ke DOM
// memakai kelas DaisyUI 5 tema corporate (daftar polos, modal bawah, toast di dalam dialog).
// Seluruh data teks dipasang lewat textContent / createElement tanpa markup mentah.
import { createSearchController } from "./controller.js";
import { formatKodeKual } from "./format.js";
import { highlightMatch } from "./highlight.js";
import { getRecognition, startVoice } from "./voice.js";
import { buildKode } from "../scan/match.js";
import { showToast as showAppToast } from "../../js/toast.js";

export { createSearchController };

const BADGE_VIEW = Object.freeze({
  exact: { className: "badge-success", text: "Pasti" },
  fallback_kelas: { className: "badge-warning", text: "Rentang Kelas" },
  derived: { className: "badge-ghost", text: "Rentang Kategori" },
  none: { className: "badge-ghost", text: "Tidak tercetak" },
});

const DEBOUNCE_MS = 200;
const TOAST_MS = 2200;
const BYTES_PER_MB = 1024 * 1024;

// Ikon Scan Kamera (T-012, D-022). Dihitung dari lokasi modul ini, bukan dari dokumen, agar
// benar di harness (tests/browser/), root aplikasi, dan subpath GitHub Pages.
const SCAN_ICON_URL = new URL("../../assets/icons/camera.png", import.meta.url).href;
// Ikon lup dekoratif pada kotak filter variasi (T-013, D-023); pola src sama dengan ikon kamera.
const SEARCH_ICON_URL = new URL("../../assets/icons/search.png", import.meta.url).href;
// Ikon mikrofon pencarian suara (T-030, D-046); pola src sama dengan ikon kamera.
const MIC_ICON_URL = new URL("../../assets/icons/mic.png", import.meta.url).href;
const MIC_LABEL = "Cari dengan suara";
const VOICE_INFO_KEY = "spkrt-voice-info";
const VOICE_INFO_TEXT =
  "Butuh internet dan peramban Chrome, Edge, atau Safari. Izinkan mikrofon saat diminta. Suara dikirim ke layanan pengenal suara peramban; jangan sebut nama atau alamat responden.";
const VOICE_OFFLINE_TEXT = "Pencarian suara butuh internet. Gunakan ketik.";
const VOICE_UNSUPPORTED_TEXT = "Peramban ini tidak mendukung pencarian suara.";
const SCAN_LABEL = "Scan Kamera (segera hadir)";
const SCAN_ACTIVE_LABEL = "Scan Dokumen";
const SCAN_HINT_TEXT = "Scan Kamera segera hadir";
const SCAN_HINT_MS = 2500;
const SCAN_HINT_BASE_CLASS = "absolute end-0 top-full mt-1 max-w-full pointer-events-none text-sm";
const SCAN_HINT_BOX_CLASS =
  "rounded-field border border-base-300 bg-base-200 px-3 py-1.5 text-base-content";

/**
 * Memetakan PageBadge (dari formatPageBadge) ke kelas DaisyUI dan teks terlihat (D-020 butir 7).
 * Untuk `none`, detail dikosongkan agar tidak menduplikasi teks badge "Tidak tercetak".
 * @param {{ badge: string, label: string }} pageBadge
 * @returns {{ className: string, text: string, detail: string }}
 */
export function badgeView(pageBadge) {
  const key = pageBadge?.badge;
  const spec = Object.hasOwn(BADGE_VIEW, key) ? BADGE_VIEW[key] : BADGE_VIEW.none;
  return {
    className: spec.className,
    text: spec.text,
    detail: key === "none" ? "" : String(pageBadge?.label ?? ""),
  };
}

function el(tag, className = "", attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "text") node.textContent = v;
    else if (k === "role") node.dataset.role = v;
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  return node;
}

function appendHighlighted(parent, text, query) {
  const segments = highlightMatch(text, query);
  for (const seg of segments) {
    if (seg.match) {
      parent.append(el("strong", "font-bold text-base-content", { role: "match", text: seg.text }));
    } else {
      parent.append(document.createTextNode(seg.text));
    }
  }
}

function buildPageLine(sideLabel, pageBadge) {
  const view = badgeView(pageBadge);
  const line = el("div", "flex flex-wrap items-center gap-1.5 text-xs text-base-content/80", {
    role: "page-line",
  });
  line.append(
    el("span", "font-mono font-semibold text-base-content w-5 shrink-0", { text: sideLabel }),
    el("span", `badge badge-sm ${view.className}`, { role: "badge", text: view.text }),
  );
  if (view.detail) {
    line.append(el("span", "font-mono", { text: view.detail }));
  }
  return line;
}

function appendPageLines(parent, card) {
  const wrap = el("div", "flex flex-col gap-1 mt-0.5");
  wrap.append(buildPageLine("LK", card.lk), buildPageLine("S", card.s));
  parent.append(wrap);
}

const formatMb = (bytes) => (Number(bytes) / BYTES_PER_MB).toFixed(1);

function buildSyncBanner(sync, dbReady) {
  const state = sync?.state ?? "idle";
  if (state === "opening" && !dbReady) {
    const box = el("div", "alert alert-soft my-2 flex flex-col items-stretch gap-1.5 text-sm", {
      role: "sync-banner",
    });
    box.setAttribute("aria-live", "polite");
    box.append(
      el("span", "", { text: "Menyiapkan database…" }),
      el("progress", "progress progress-primary w-full"),
    );
    return box;
  }
  if (state === "downloading") {
    const loaded = sync?.progress?.loaded ?? 0;
    const total = sync?.progress?.total ?? null;
    const label =
      total !== null
        ? `Mengunduh database… ${formatMb(loaded)} MB dari ${formatMb(total)} MB`
        : `Mengunduh database… ${formatMb(loaded)} MB`;
    const box = el("div", "alert alert-soft my-2 flex flex-col items-stretch gap-1.5 text-sm", {
      role: "sync-banner",
    });
    box.setAttribute("aria-live", "polite");
    const prog = el(
      "progress",
      "progress progress-primary w-full",
      total !== null ? { value: loaded, max: total } : {},
    );
    box.append(el("span", "", { text: label }), prog);
    return box;
  }
  if (state === "offline-fallback") {
    const box = el("div", "alert alert-warning alert-soft my-2 text-sm", { role: "sync-banner" });
    box.append(el("span", "", { text: "Offline: memakai database di perangkat." }));
    return box;
  }
  if (state === "error" && dbReady) {
    const box = el("div", "alert alert-warning alert-soft my-2 text-sm", { role: "sync-banner" });
    box.append(
      el("span", "", {
        text: `Pembaruan database gagal: ${sync?.error ?? "galat"}. Memakai database di perangkat.`,
      }),
    );
    return box;
  }
  if (state === "version-mismatch") {
    const box = el("div", "alert alert-warning alert-soft my-2 text-sm", { role: "sync-banner" });
    box.append(
      el("span", "", {
        text: "Versi database belum cocok dengan daftar kategori; muat ulang nanti.",
      }),
    );
    return box;
  }
  return null;
}

/**
 * Memasang UI Cari Kode ke `container` dan menyalakan bootstrap controller.
 * Pengait opsional (T-017, T-026, T-030, D-033 butir 3f, D-042, D-052); tanpa keduanya perilaku tidak berubah:
 * - `onScan()`: ikon kamera aktif (label "Scan Dokumen", tanpa keterangan "segera hadir").
 * - `onPick({ kode, nama, namaKual, lk, s })`: tiap variasi kualitas mendapat tombol "Pilih"
 *   dan "Salin kode" disembunyikan; baris yang kodenya tidak bisa dibentuk 10 digit tanpa tombol;
 *   ikon kamera (`scan-button`), `scan-hint`, dan `pe-24` tidak dipasang (meskipun `onScan` diteruskan);
 *   tombol mikrofon (`mic-button`) tetap dipasang di ujung kanan (`end-0`) dan input memakai `pe-11`.
 * @param {HTMLElement} container
 * @param {{ syncManager: object, dbClient: object, onScan?: () => void, onPick?: (choice: object) => void }} deps
 * @returns {{ destroy(): void }}
 */
export function mountSearchPage(container, { syncManager, dbClient, onScan, onPick }) {
  const scanEnabled = typeof onScan === "function";
  const pickEnabled = typeof onPick === "function";
  const showScan = !pickEnabled;
  const controller = createSearchController({ syncManager, dbClient });
  let destroyed = false;
  let debounceTimer = null;
  let toastTimer = null;
  let scanHintTimer = null;
  let lastSyncKey = "";
  let lastMainRef = null;
  let lastDetailRef = null;
  let activeDetailId = null;
  let kualitasFilterText = "";
  let voiceSession = null;
  let voiceRunId = 0;

  // --- Elemen persisten (dibuat sekali agar fokus keyboard tidak pernah hilang). ---
  const root = el("div", "flex flex-col gap-2 text-base-content");

  // Bilah cari menempel (sticky) sehingga menjadi acuan posisi absolut keterangan Scan Kamera.
  const searchBar = el("div", "sticky top-0 z-10 bg-base-100 py-2 border-b border-base-300");
  const searchField = el("div", "relative min-w-0");
  const searchInput = el("input", `input font-mono w-full h-11 ${showScan ? "pe-24" : "pe-11"}`, {
    role: "search-input",
    type: "search",
    autocomplete: "off",
    "aria-label": "Cari kode atau nama komoditas",
    placeholder: "Cari nama, merek, atau kode",
  });

  let scanHint = null;
  let voiceInfoDialog = null;
  let voiceDialog = null;
  let voiceTranscript = null;

  function abortVoiceSession() {
    voiceRunId += 1;
    if (!voiceSession) return;
    const session = voiceSession;
    voiceSession = null;
    session.abort();
  }

  function hideScanHint() {
    clearTimeout(scanHintTimer);
    scanHintTimer = null;
    if (!scanHint) return;
    scanHint.className = SCAN_HINT_BASE_CLASS;
    scanHint.textContent = "";
  }

  // Sinkron di handler klik (tanpa await); sentuhan berikutnya menyetel ulang timer, bukan menambah pesan.
  function showScanHint() {
    if (!scanHint) return;
    clearTimeout(scanHintTimer);
    scanHint.className = `${SCAN_HINT_BASE_CLASS} ${SCAN_HINT_BOX_CLASS}`;
    scanHint.textContent = SCAN_HINT_TEXT;
    scanHintTimer = setTimeout(hideScanHint, SCAN_HINT_MS);
  }

  function readVoiceInfoSeen() {
    try {
      return localStorage.getItem(VOICE_INFO_KEY) === "1";
    } catch {
      return false;
    }
  }

  function saveVoiceInfoSeen() {
    try {
      localStorage.setItem(VOICE_INFO_KEY, "1");
    } catch {
      // Abaikan bila localStorage diblokir.
    }
  }

  function beginVoiceRecording(Recognition) {
    if (destroyed || !voiceDialog || !voiceTranscript) return;
    abortVoiceSession();
    const runId = voiceRunId;
    voiceTranscript.textContent = "";
    if (!voiceDialog.open && typeof voiceDialog.showModal === "function") {
      voiceDialog.showModal();
    }
    const session = startVoice(Recognition, {
      onText(text, isFinal) {
        if (destroyed || runId !== voiceRunId || !voiceDialog.open) return;
        if (!isFinal) {
          voiceTranscript.textContent = text;
          return;
        }
        abortVoiceSession();
        if (voiceDialog.open) voiceDialog.close();
        if (text) {
          searchInput.value = text;
          flushSearch();
        }
      },
      onError(message) {
        if (destroyed || runId !== voiceRunId) return;
        abortVoiceSession();
        if (voiceDialog.open) voiceDialog.close();
        showAppToast(document, { text: message, variant: "alert-warning" });
      },
      onEnd() {
        if (destroyed || runId !== voiceRunId) return;
        voiceSession = null;
        if (voiceDialog.open) voiceDialog.close();
      },
    });
    if (destroyed || runId !== voiceRunId) {
      session.abort();
      return;
    }
    voiceSession = session;
  }

  // D-046 & D-052: mikrofon selalu dipasang (end-11 di kiri kamera saat showScan, end-0 saat onPick).
  const micButton = el("button", `btn btn-ghost btn-square absolute ${showScan ? "end-11" : "end-0"} top-0 size-11 p-0`, {
    role: "mic-button",
    type: "button",
    title: MIC_LABEL,
    "aria-label": MIC_LABEL,
  });
  micButton.append(
    el("img", "size-6 pointer-events-none", {
      src: MIC_ICON_URL,
      alt: "",
      width: 24,
      height: 24,
    }),
  );

  if (showScan) {
    // D-022: ikon kamera di dalam kotak cari (kanan). aria-disabled (bukan disabled) agar tetap
    // terbaca, bisa difokus, dan bisa disentuh untuk memunculkan keterangan; tanpa teks terlihat.
    // DaisyUI memberi pointer-events: none pada tombol aria-disabled, sehingga sentuhan jatuh ke
    // input di bawahnya; pointer-events-auto mengembalikannya (dibuktikan skenario H6/H7).
    const scanLabel = scanEnabled ? SCAN_ACTIVE_LABEL : SCAN_LABEL;
    const scanButton = el("button", "btn btn-ghost btn-square absolute end-0 top-0 size-11 p-0 pointer-events-auto", {
      role: "scan-button",
      type: "button",
      "aria-disabled": scanEnabled ? false : "true",
      title: scanLabel,
      "aria-label": scanLabel,
    });
    scanButton.append(
      el("img", "size-6 pointer-events-none", {
        src: SCAN_ICON_URL,
        alt: "",
        width: 24,
        height: 24,
      }),
    );
    searchField.append(searchInput, micButton, scanButton);
    // Wadah aria-live selalu ada di DOM sebelum teks diisi; tanpa isi tingginya 0 (tanpa padding
    // dan border) sehingga tidak menggeser apa pun, dan posisinya absolut tepat di bawah bilah
    // (tidak menggeser daftar). Kotak berlatar opaque token tema hanya ada saat berisi teks.
    scanHint = el("div", SCAN_HINT_BASE_CLASS, { role: "scan-hint" });
    scanHint.setAttribute("aria-live", "polite");
    searchBar.append(searchField, scanHint);
    // Dengan onScan ikon aktif dan tidak ada keterangan "segera hadir"; tanpa onScan perilaku lama.
    scanButton.addEventListener("click", scanEnabled ? () => onScan() : showScanHint);
  } else {
    // D-042 & D-052: mode onPick tanpa scan-button dan scan-hint, tetapi mikrofon tetap di ujung kanan.
    searchField.append(searchInput, micButton);
    searchBar.append(searchField);
  }

  // Dialog info pemakaian pertama (D-046): alert-info digelapkan pada corporate agar kontras >= 4,5:1.
  voiceInfoDialog = el("dialog", "modal modal-bottom sm:modal-middle", { role: "voice-info" });
  const infoBox = el("div", "modal-box flex flex-col gap-3");
  const infoAlert = el(
    "div",
    "alert alert-info [[data-theme=corporate]_&]:![--alert-color:color-mix(in_oklab,var(--color-info)_80%,black)] text-sm",
  );
  infoAlert.setAttribute("role", "alert");
  infoAlert.append(el("span", "", { text: VOICE_INFO_TEXT }));
  const infoActions = el("div", "modal-action mt-1");
  const infoStartBtn = el(
    "button",
    "btn btn-primary [[data-theme=corporate]_&]:[--btn-color:color-mix(in_oklab,var(--color-primary)_90%,black)] min-h-11",
    {
      role: "voice-info-start",
      type: "button",
      text: "Mulai bicara",
    },
  );
  const infoCancelBtn = el("button", "btn min-h-11", {
    role: "voice-info-cancel",
    type: "button",
    text: "Batal",
  });
  infoActions.append(infoStartBtn, infoCancelBtn);
  infoBox.append(infoAlert, infoActions);
  const infoBackdrop = el("form", "modal-backdrop", { method: "dialog" });
  infoBackdrop.append(el("button", "", { type: "submit", text: "tutup" }));
  voiceInfoDialog.append(infoBox, infoBackdrop);

  // Dialog rekam suara (D-046, D-052): tinggi 240 px, judul di atas rata kiri, ikon beraura DaisyUI di tengah, Batal di bawah rata kanan.
  voiceDialog = el("dialog", "modal modal-bottom sm:modal-middle", { role: "voice-dialog" });
  const voiceBox = el("div", "modal-box relative flex flex-col justify-between h-60");
  const voiceHeader = el("div", "flex flex-col gap-1");
  const voiceTitle = el("h2", "text-base font-semibold text-base-content", { text: "Mendengarkan…" });
  voiceTranscript = el("p", "min-h-6 text-sm font-mono text-base-content/80 break-words", {
    role: "voice-transcript",
    text: "",
  });
  voiceTranscript.setAttribute("aria-live", "polite");
  voiceHeader.append(voiceTitle, voiceTranscript);
  const voiceAura = el(
    "div",
    "aura aura-glow aura-md rounded-full text-primary bg-base-200 absolute inset-0 m-auto size-fit",
    { role: "voice-aura" },
  );
  const voiceAuraInner = el("div", "rounded-full bg-base-100 size-20 grid place-items-center");
  voiceAuraInner.append(
    el("img", "size-12 pointer-events-none", {
      role: "voice-icon",
      src: MIC_ICON_URL,
      alt: "",
      "aria-hidden": "true",
      width: 48,
      height: 48,
    }),
  );
  voiceAura.append(voiceAuraInner);
  const voiceActions = el("div", "modal-action mt-1");
  const voiceCancelBtn = el("button", "btn min-h-11", {
    role: "voice-cancel",
    type: "button",
    text: "Batal",
  });
  voiceActions.append(voiceCancelBtn);
  voiceBox.append(voiceHeader, voiceAura, voiceActions);
  const voiceBackdrop = el("form", "modal-backdrop", { method: "dialog" });
  voiceBackdrop.append(el("button", "", { type: "submit", text: "tutup" }));
  voiceDialog.append(voiceBox, voiceBackdrop);

  const checkVoiceReady = () => {
    if (navigator.onLine === false) {
      showAppToast(document, { text: VOICE_OFFLINE_TEXT, variant: "alert-warning" });
      return null;
    }
    const Recognition = getRecognition(window);
    if (!Recognition) {
      showAppToast(document, { text: VOICE_UNSUPPORTED_TEXT, variant: "alert-warning" });
      return null;
    }
    return Recognition;
  };

  micButton.addEventListener("click", () => {
    hideScanHint();
    const Recognition = checkVoiceReady();
    if (!Recognition) return;
    if (!readVoiceInfoSeen()) {
      if (!voiceInfoDialog.open && typeof voiceInfoDialog.showModal === "function") {
        voiceInfoDialog.showModal();
      }
      return;
    }
    beginVoiceRecording(Recognition);
  });

  infoStartBtn.addEventListener("click", () => {
    saveVoiceInfoSeen();
    if (voiceInfoDialog.open) voiceInfoDialog.close();
    const Recognition = checkVoiceReady();
    if (Recognition) beginVoiceRecording(Recognition);
  });

  infoCancelBtn.addEventListener("click", () => {
    if (voiceInfoDialog.open) voiceInfoDialog.close();
  });

  voiceCancelBtn.addEventListener("click", () => {
    abortVoiceSession();
    if (voiceDialog.open) voiceDialog.close();
  });

  voiceDialog.addEventListener("close", () => {
    abortVoiceSession();
    voiceTranscript.textContent = "";
  });

  const bannerSlot = el("div");
  const mainSlot = el("div", "flex flex-col gap-2");

  // --- Modal variasi kualitas (<dialog> dengan toast di dalamnya agar tidak tertutup top layer). ---
  const modal = el("dialog", "modal modal-bottom sm:modal-middle", { role: "kualitas-modal" });
  const modalBox = el("div", "modal-box flex flex-col gap-3 max-h-[85vh]");
  const handleBar = el("div", "mx-auto h-1 w-10 rounded-full bg-base-300 sm:hidden");
  handleBar.setAttribute("aria-hidden", "true");
  const modalHeader = el("div", "flex flex-col gap-1 border-b border-base-200 pb-2");
  // D-023: ikon hanya hiasan (pointer-events-none) sehingga sentuhan jatuh ke input. shrink-0 ada
  // pada pembungkus agar tinggi 44 px tidak diciutkan kolom flex saat daftar variasi panjang.
  // z-10 wajib: .input DaisyUI berposisi relative dengan latar opak dan dipasang SESUDAH ikon,
  // jadi tanpa z-index input dilukis di atas ikon (T-013 Putaran 1).
  const filterField = el("div", "relative min-w-0 shrink-0");
  const filterIcon = el(
    "span",
    "pointer-events-none absolute inset-y-0 start-0 z-10 flex size-11 items-center justify-center",
    { role: "kualitas-filter-icon" },
  );
  filterIcon.append(el("img", "size-6", { src: SEARCH_ICON_URL, alt: "", width: 24, height: 24 }));
  const filterInput = el("input", "input font-mono w-full h-11 ps-11", {
    role: "kualitas-filter",
    type: "search",
    autocomplete: "off",
    "aria-label": "Filter variasi kualitas",
    placeholder: "Filter variasi kualitas…",
  });
  filterField.append(filterIcon, filterInput);
  const modalBody = el("div", "overflow-y-auto flex-1 min-h-0");
  const modalActions = el("div", "modal-action mt-1");
  const copyBtn = el("button", "btn btn-primary", {
    role: "copy-code",
    type: "button",
    text: "Salin kode",
  });
  const closeBtn = el("button", "btn", {
    role: "close-modal",
    type: "button",
    text: "Tutup",
  });
  // Dengan onPick, "Salin kode" tidak dipasang: pemanggil yang memakai hasilnya (T-017).
  if (pickEnabled) modalActions.append(closeBtn);
  else modalActions.append(copyBtn, closeBtn);
  modalBox.append(handleBar, modalHeader, filterField, modalBody, modalActions);

  const backdropForm = el("form", "modal-backdrop", { method: "dialog" });
  backdropForm.append(el("button", "", { type: "submit", text: "tutup" }));

  const toastWrap = el("div", "toast toast-bottom toast-center z-50 pointer-events-none");
  modal.append(modalBox, backdropForm, toastWrap);

  root.append(searchBar, bannerSlot, mainSlot, modal);
  if (voiceInfoDialog && voiceDialog) root.append(voiceInfoDialog, voiceDialog);
  container.replaceChildren(root);

  // --- Toast di dalam dialog ---
  function clearToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    toastWrap.replaceChildren();
  }

  function showToast(message, variantClass) {
    clearToast();
    const alert = el("div", `alert ${variantClass} shadow-sm text-sm`, { role: "toast", text: message });
    alert.setAttribute("role", "status");
    toastWrap.append(alert);
    toastTimer = setTimeout(() => {
      toastWrap.replaceChildren();
      toastTimer = null;
    }, TOAST_MS);
  }

  // --- Pencarian ---
  function flushSearch() {
    clearTimeout(debounceTimer);
    debounceTimer = null;
    controller.searchQuery(searchInput.value);
  }

  searchInput.addEventListener("input", () => {
    hideScanHint();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      controller.searchQuery(searchInput.value);
    }, DEBOUNCE_MS);
  });

  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      flushSearch();
    }
  });

  // --- Render daftar hierarki & komoditas ---
  function createHierarchyRow(card) {
    const li = el("li", "list-row p-0");
    const btn = el(
      "button",
      "w-full min-h-11 px-2 py-2.5 text-left flex items-start gap-3 hover:bg-base-200/60 active:bg-base-200 cursor-pointer",
      { role: "hierarchy-row", type: "button" },
    );
    btn.dataset.kode = card.kode;
    const isGroup = card.level === "KELOMPOK";
    const codeCls = isGroup
      ? "kode-text font-mono text-2xl font-light leading-none pt-0.5 w-10 shrink-0"
      : "kode-text font-mono text-base font-medium leading-snug w-12 shrink-0";
    const codeEl = el("span", codeCls, { role: "row-code", text: card.kode });
    const right = el("div", "flex-1 min-w-0 flex flex-col gap-1");
    right.append(el("span", "text-sm font-medium text-base-content break-words", { text: card.nama }));
    appendPageLines(right, card);
    btn.append(codeEl, right);
    btn.addEventListener("click", () => controller.selectHierarchy(card.kode));
    li.append(btn);
    return li;
  }

  function createKualitasResultRow(item, query) {
    const canPick = pickEnabled && Boolean(item.kodeLengkap);
    const li = el("li", canPick ? "list-row p-0 flex items-center gap-2 pe-2" : "list-row p-0");
    const btn = el(
      "button",
      `${canPick ? "flex-1 min-w-0" : "w-full"} min-h-11 px-2 py-2.5 text-left flex flex-col gap-1 hover:bg-base-200/60 active:bg-base-200 cursor-pointer`,
      { role: "hasil-kualitas", type: "button" },
    );
    btn.dataset.kode = item.kodeLengkap ?? item.kodeTampil;

    const headerLine = el("div", "flex flex-wrap items-center gap-1.5");
    const codeEl = el("span", "kode-text font-mono text-base font-semibold tracking-wide", {
      role: "hasil-kode",
    });
    appendHighlighted(codeEl, item.kodeTampil, query);
    const typeBadge = el(
      "span",
      "badge badge-sm badge-success [[data-theme=corporate]_&]:[--badge-color:color-mix(in_oklab,var(--color-success)_85%,black)]",
      {
        role: "tipe-label",
        text: "Kualitas",
      },
    );
    headerLine.append(codeEl, typeBadge);

    const nameEl = el("span", "text-sm font-medium text-base-content break-words");
    appendHighlighted(nameEl, `${item.nama || "-"} | ${item.nama_kual || "-"}`, query);

    btn.append(headerLine, nameEl);
    appendPageLines(btn, item);
    btn.addEventListener("click", () => controller.openKualitas(item));
    li.append(btn);

    if (canPick) {
      const pickBtn = el("button", "btn btn-primary h-11 min-h-11 shrink-0 px-4", {
        role: "pick-hasil",
        type: "button",
        text: "Pilih",
      });
      pickBtn.addEventListener("click", () =>
        onPick({
          kode: item.kodeLengkap,
          nama: item.nama,
          namaKual: item.nama_kual ?? "",
          lk: item.lk,
          s: item.s,
        }),
      );
      li.append(pickBtn);
    }
    return li;
  }

  function createKomoditasRow(card, query, { showTypeLabel = false } = {}) {
    const li = el("li", "list-row p-0");
    const btn = el(
      "button",
      "w-full min-h-11 px-2 py-2.5 text-left flex flex-col gap-1 hover:bg-base-200/60 active:bg-base-200 cursor-pointer",
      { role: "komoditas-row", type: "button" },
    );
    btn.dataset.kodeKom = card.kode_kom;
    const codeEl = el("span", "kode-text font-mono text-base font-semibold tracking-wide", {
      role: "komoditas-code",
    });
    appendHighlighted(codeEl, card.kode_kom, query);
    const nameEl = el("span", "text-sm font-medium text-base-content break-words");
    appendHighlighted(nameEl, card.nama, query);
    if (showTypeLabel) {
      const headerLine = el("div", "flex flex-wrap items-center gap-1.5");
      headerLine.append(
        codeEl,
        el("span", "badge badge-sm badge-warning", { role: "tipe-label", text: "Komoditas" }),
      );
      btn.append(headerLine, nameEl);
    } else {
      btn.append(codeEl, nameEl);
    }

    if (card.matchedKualitas?.length) {
      const first = card.matchedKualitas[0];
      const kualText = first.nama_kual || formatKodeKual(first.kode_kual);
      const noteEl = el("div", "text-xs text-base-content/80", { role: "kualitas-note" });
      noteEl.append(document.createTextNode("Cocok di kualitas: "));
      appendHighlighted(noteEl, kualText, query);
      if (card.matchedKualitas.length > 1) {
        noteEl.append(document.createTextNode(` (+${card.matchedKualitas.length - 1} lainnya)`));
      }
      btn.append(noteEl);
    }

    appendPageLines(btn, card);
    btn.addEventListener("click", () => controller.openKualitas(card));
    li.append(btn);
    return li;
  }

  function renderMain(state) {
    const nodes = [];

    if (state.dbError) {
      const errBox = el(
        "div",
        "alert alert-error alert-soft flex flex-wrap items-center justify-between gap-2 text-sm",
        { role: "db-error" },
      );
      errBox.setAttribute("role", "alert");
      const retryBtn = el("button", "btn btn-sm", { role: "retry-db", type: "button", text: "Coba lagi" });
      retryBtn.addEventListener("click", () => controller.retryDatabase());
      errBox.append(el("span", "", { text: `Database belum bisa dibuka: ${state.dbError}` }), retryBtn);
      nodes.push(errBox);
    }

    if (state.hierarchyState === "error") {
      const errBox = el(
        "div",
        "alert alert-warning alert-soft flex flex-wrap items-center justify-between gap-2 text-sm",
        { role: "hierarchy-error" },
      );
      errBox.setAttribute("role", "alert");
      const retryBtn = el("button", "btn btn-sm", {
        role: "retry-hierarchy",
        type: "button",
        text: "Coba lagi",
      });
      retryBtn.addEventListener("click", () => controller.retryHierarchy());
      errBox.append(
        el("span", "", { text: `Daftar kategori belum bisa dimuat: ${state.hierarchyError}` }),
        retryBtn,
      );
      nodes.push(errBox);
    }

    if (state.query !== "") {
      if (state.searchState === "loading") {
        const loading = el("div", "py-6 flex items-center gap-2 text-sm text-base-content/80");
        loading.append(el("span", "loading loading-dots loading-sm"), el("span", "", { text: "Mencari…" }));
        nodes.push(loading);
      } else if (state.searchState === "error") {
        const err = el("div", "alert alert-error alert-soft text-sm", {
          text: `Pencarian gagal: ${state.searchError}`,
        });
        err.setAttribute("role", "alert");
        nodes.push(err);
      } else if (state.searchState === "ready") {
        if (state.results.length === 0) {
          nodes.push(
            el("p", "py-6 text-sm text-base-content/80", {
              role: "empty",
              text: `Tidak ada hasil untuk "${state.query}".`,
            }),
          );
        } else {
          if (state.resultsTruncated) {
            nodes.push(
              el("p", "py-1 text-xs text-base-content/80", {
                role: "truncated-note",
                text: `Menampilkan ${state.results.length} hasil pertama. Persempit kata kunci untuk hasil lebih tepat.`,
              }),
            );
          }
          const ul = el("ul", "list divide-y divide-base-200");
          for (const item of state.results) {
            ul.append(
              item.type === "kualitas"
                ? createKualitasResultRow(item, state.query)
                : createKomoditasRow(item, state.query, { showTypeLabel: true }),
            );
          }
          nodes.push(ul);
        }
      }
      mainSlot.replaceChildren(...nodes);
      return;
    }

    // Mode jelajah hierarki (kotak cari kosong).
    if (state.currentKode !== null) {
      const nav = el("nav", "breadcrumbs text-sm py-1", { role: "breadcrumbs" });
      nav.setAttribute("aria-label", "Jejak kategori");
      const ul = el("ul");
      const rootLi = el("li");
      const rootBtn = el("button", "btn btn-ghost btn-xs px-1.5", {
        role: "crumb-root",
        type: "button",
        text: "Semua kelompok",
      });
      rootBtn.addEventListener("click", () => controller.selectHierarchy(null));
      rootLi.append(rootBtn);
      ul.append(rootLi);

      state.breadcrumbs.forEach((crumb, idx) => {
        const li = el("li");
        const isLast = idx === state.breadcrumbs.length - 1;
        if (isLast) {
          li.append(el("span", "font-medium text-base-content px-1", { text: `${crumb.kode} ${crumb.nama}` }));
        } else {
          const btn = el("button", "btn btn-ghost btn-xs px-1.5 text-left", {
            type: "button",
            text: `${crumb.kode} ${crumb.nama}`,
          });
          btn.addEventListener("click", () => controller.selectHierarchy(crumb.kode));
          li.append(btn);
        }
        ul.append(li);
      });
      nav.append(ul);
      nodes.push(nav);
    }

    if (state.hierarchyState === "loading") {
      const loading = el("div", "py-6 flex items-center gap-2 text-sm text-base-content/80");
      loading.append(
        el("span", "loading loading-dots loading-sm"),
        el("span", "", { text: "Memuat kategori…" }),
      );
      nodes.push(loading);
    } else if (state.nodes.length > 0) {
      const ul = el("ul", "list divide-y divide-base-200");
      for (const node of state.nodes) ul.append(createHierarchyRow(node));
      nodes.push(ul);
    }

    if (state.komoditasState === "loading") {
      const loading = el("div", "py-6 flex items-center gap-2 text-sm text-base-content/80");
      loading.append(
        el("span", "loading loading-dots loading-sm"),
        el("span", "", { text: "Memuat daftar komoditas…" }),
      );
      nodes.push(loading);
    } else if (state.komoditasState === "error") {
      const err = el("div", "alert alert-error alert-soft text-sm", {
        text: `Daftar komoditas gagal dimuat: ${state.komoditasError}`,
      });
      err.setAttribute("role", "alert");
      nodes.push(err);
    } else if (state.komoditasState === "ready") {
      if (state.komoditasItems.length === 0) {
        nodes.push(el("p", "py-6 text-sm text-base-content/80", { text: "Tidak ada komoditas di kelas ini." }));
      } else {
        const ul = el("ul", "list divide-y divide-base-200");
        for (const card of state.komoditasItems) ul.append(createKomoditasRow(card, ""));
        nodes.push(ul);
      }
    }

    mainSlot.replaceChildren(...nodes);
  }

  // --- Render modal kualitas ---
  function renderModalList(detail, query) {
    if (!detail) return;
    if (detail.state === "loading") {
      const loading = el("div", "py-4 flex items-center gap-2 text-sm text-base-content/80");
      loading.append(
        el("span", "loading loading-dots loading-sm"),
        el("span", "", { text: "Memuat variasi kualitas…" }),
      );
      modalBody.replaceChildren(loading);
      return;
    }
    if (detail.state === "error") {
      const err = el("div", "alert alert-error alert-soft text-sm", {
        text: `Gagal memuat variasi kualitas: ${detail.error}`,
      });
      err.setAttribute("role", "alert");
      modalBody.replaceChildren(err);
      return;
    }
    if (detail.kualitas.length === 0) {
      modalBody.replaceChildren(
        el("p", "py-3 text-sm text-base-content/80", {
          role: "kualitas-empty",
          text: "Komoditas ini tidak punya variasi kualitas.",
        }),
      );
      return;
    }

    const needle = kualitasFilterText.trim().toLowerCase();
    const filtered = needle
      ? detail.kualitas.filter((k) => {
          const hay = `${formatKodeKual(k.kode_kual)} ${k.nama_kual ?? ""}`.toLowerCase();
          return hay.includes(needle);
        })
      : detail.kualitas;

    if (filtered.length === 0) {
      modalBody.replaceChildren(
        el("p", "py-3 text-sm text-base-content/80", {
          role: "kualitas-empty",
          text: "Tidak ada variasi yang cocok.",
        }),
      );
      return;
    }

    const highlightTerm = kualitasFilterText.trim() || query;
    const ul = el("ul", "list divide-y divide-base-200");
    for (const k of filtered) {
      const kode = pickEnabled ? buildKode(detail.item.kode_kom, k.kode_kual) : null;
      const rowClass = pickEnabled
        ? "list-row px-1 py-2 flex items-center gap-2"
        : "list-row px-1 py-2 flex items-baseline gap-2";
      const li = el("li", rowClass, { role: "kualitas-row" });
      li.append(el("span", "kode-text font-mono text-xs shrink-0", { text: formatKodeKual(k.kode_kual) || "-" }));
      const nameSpan = el("span", "text-sm text-base-content break-words flex-1");
      appendHighlighted(nameSpan, k.nama_kual ?? "-", highlightTerm);
      li.append(nameSpan);
      if (kode) {
        const pickBtn = el("button", "btn btn-primary h-11 min-h-11 shrink-0 px-4", {
          role: "pick-kualitas",
          type: "button",
          text: "Pilih",
        });
        pickBtn.addEventListener("click", () =>
          onPick({
            kode,
            nama: detail.item.nama,
            namaKual: k.nama_kual ?? "",
            lk: detail.item.lk,
            s: detail.item.s,
          }),
        );
        li.append(pickBtn);
      }
      ul.append(li);
    }
    modalBody.replaceChildren(ul);
  }

  function renderDetail(state) {
    const detail = state.detail;
    if (!detail) {
      activeDetailId = null;
      kualitasFilterText = "";
      filterInput.value = "";
      clearToast();
      if (modal.open) modal.close();
      return;
    }

    if (detail.item.id !== activeDetailId) {
      activeDetailId = detail.item.id;
      kualitasFilterText = "";
      filterInput.value = "";
      clearToast();
    }

    const codeEl = el("span", "kode-text font-mono text-lg font-semibold", {
      role: "komoditas-code",
      text: detail.item.kode_kom,
    });
    const nameEl = el("h2", "text-base font-semibold text-base-content break-words", {
      text: detail.item.nama,
    });
    modalHeader.replaceChildren(codeEl, nameEl);
    appendPageLines(modalHeader, detail.item);

    renderModalList(detail, state.query);
    if (!modal.open && typeof modal.showModal === "function") {
      modal.showModal();
    }
  }

  filterInput.addEventListener("input", () => {
    kualitasFilterText = filterInput.value;
    const current = controller.getState();
    renderModalList(current.detail, current.query);
  });

  copyBtn.addEventListener("click", async () => {
    const kodeKom = controller.getState().detail?.item?.kode_kom;
    if (!kodeKom) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard tidak tersedia");
      await navigator.clipboard.writeText(kodeKom);
      showToast(`Kode ${kodeKom} disalin`, "alert-success");
    } catch {
      showToast("Gagal menyalin kode", "alert-error");
    }
  });

  closeBtn.addEventListener("click", () => {
    if (modal.open) modal.close();
    else controller.closeKualitas();
  });

  modal.addEventListener("close", () => {
    clearToast();
    if (!destroyed) controller.closeKualitas();
  });

  // --- Sinkronisasi state ke DOM ---
  function render(state) {
    if (destroyed) return;

    const syncKey = `${state.dbReady}|${state.sync?.state}|${state.sync?.progress?.loaded ?? ""}|${state.sync?.progress?.total ?? ""}|${state.sync?.error ?? ""}`;
    if (syncKey !== lastSyncKey) {
      lastSyncKey = syncKey;
      const banner = buildSyncBanner(state.sync, state.dbReady);
      if (banner) bannerSlot.replaceChildren(banner);
      else bannerSlot.replaceChildren();
    }

    const mainKey = JSON.stringify([
      state.hierarchyState,
      state.hierarchyError,
      state.currentKode,
      state.komoditasState,
      state.komoditasError,
      state.query,
      state.searchState,
      state.searchError,
      state.resultsTruncated,
      state.dbError,
    ]);
    const mainRef = `${mainKey}|${state.nodes.length}|${state.komoditasItems.length}|${state.results.length}|${state.breadcrumbs.length}`;
    // Bandingkan referensi array juga agar pembaruan isi (mis. sesudah refresh hierarki) ikut dirender.
    const sameLists =
      lastMainRef &&
      lastMainRef.key === mainRef &&
      lastMainRef.nodes === state.nodes &&
      lastMainRef.komoditas === state.komoditasItems &&
      lastMainRef.results === state.results &&
      lastMainRef.breadcrumbs === state.breadcrumbs;
    if (!sameLists) {
      lastMainRef = {
        key: mainRef,
        nodes: state.nodes,
        komoditas: state.komoditasItems,
        results: state.results,
        breadcrumbs: state.breadcrumbs,
      };
      renderMain(state);
    }

    if (state.detail !== lastDetailRef) {
      lastDetailRef = state.detail;
      renderDetail(state);
    }
  }

  const unsubscribe = controller.subscribe(render);
  render(controller.getState());
  controller.bootstrap();

  return {
    destroy() {
      destroyed = true;
      clearTimeout(debounceTimer);
      clearTimeout(scanHintTimer);
      clearToast();
      abortVoiceSession();
      unsubscribe();
      controller.destroy();
      if (modal.open) modal.close();
      if (voiceInfoDialog?.open) voiceInfoDialog.close();
      if (voiceDialog?.open) voiceDialog.close();
      container.replaceChildren();
    },
  };
}
