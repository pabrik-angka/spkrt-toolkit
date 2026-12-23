// pages/lembar/dokumen-s.js - layar "Dokumen S": RT per triwulan, tabel ART, temuan, rekap, status simpan (T-038, D-054, D-055, D-057).
// Disusun per bagian (status simpan, periode, daftar RT, tabel ART, rekap, temuan) supaya T-039 (scan) dan
// T-040 (ekspor/impor) menambah bagian tanpa merombak struktur. DOM dibuat dengan createElement dan textContent; hanya kode angka dan metadata RT.

import { ART_COLUMNS, parseCell } from "../../src/features/lembar/domain/art-model.js";
import { applyDismissed, computeRekap, evaluate, loadRuleSet, summarize } from "../../src/features/lembar/domain/rules.js";
import {
  addArtRow,
  buildExport,
  createFallbackBackend,
  createLocalStorageBackend,
  createRt,
  createRtStore,
  openIdbBackend,
  removeArtRow,
  requestPersistence,
  setCell,
} from "../../src/features/lembar/data/rt-store.js";
import { copyText, downloadText } from "../../src/features/lembar/data/transfer.js";

const LEVEL_LABEL = { error: "Error", warning: "Peringatan" };
const ARM_MS = 5000;
const STATUS_TEXT = {
  utama: "Penyimpanan: utama. Perubahan tersimpan otomatis di perangkat ini.",
  cadangan:
    "Penyimpanan: cadangan. Penyimpanan utama tidak bisa dipakai, data disimpan di cadangan peramban (localStorage). Disarankan mengekspor cadangan secara berkala.",
  gagal:
    "Penyimpanan: GAGAL. Data hanya ada di layar ini dan hilang bila halaman ditutup. Unduh atau salin cadangannya sekarang, lalu coba simpan ulang.",
};
const STATUS_BORDER = { utama: "border-base-300", cadangan: "border-warning", gagal: "border-error" };

function el(tag, className = "", props = {}, role) {
  const node = Object.assign(document.createElement(tag), { className, ...props });
  if (role) node.dataset.role = role;
  return node;
}

const cellText = (value) => (value === null || value === undefined ? "" : String(value));
const byNomor = (a, b) => Number(a.nomorRt) - Number(b.nomorRt) || (a.nomorRt < b.nomorRt ? -1 : a.nomorRt > b.nomorRt ? 1 : 0);

// Mengakses localStorage saja bisa melempar bila diblokir; objek pengganti ini membuat setiap pemakaian
// gagal sebagai StoreUnavailableError (ditangkap backend) alih-alih merobohkan mount.
function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch (error) {
    const fail = () => {
      throw error;
    };
    return {
      get length() {
        return fail();
      },
      key: fail,
      getItem: fail,
      setItem: fail,
      removeItem: fail,
    };
  }
}

export function mountDokumenS(
  container,
  { openIdb = openIdbBackend, storage = defaultStorage(), loadRules = loadRuleSet, now = () => new Date() } = {},
) {
  const start = now();
  let tahun = start.getFullYear();
  let triwulan = Math.floor(start.getMonth() / 3) + 1;
  let periodOk = true;

  let backend = null;
  let store = null;
  let ruleSet = null;
  let rulesError = "";
  let currentId = null;
  let listError = "";
  let listToken = 0;
  let refreshPromise = Promise.resolve();
  let destroyed = false;
  let persistAsked = false;
  let guardOn = false;

  const rtMap = new Map(); // id -> RT (periode terpilih ditambah semua yang belum tersimpan)
  const rev = new Map(); // id -> jumlah suntingan
  const unsaved = new Set(); // id RT yang suntingan terakhirnya belum tersimpan
  const failed = new Set(); // id RT yang simpan terakhirnya gagal
  const armTimers = new Set();
  const countSpans = new Map(); // id RT -> span jumlah temuan pada daftar

  // ---------- kerangka DOM ----------
  const root = el("div", "flex flex-col gap-3 p-3 text-base-content");
  root.append(el("h2", "text-base font-semibold", { textContent: "Dokumen S: Keterangan ART (Blok IV.1)" }));

  // Status simpan: selalu tampil (D-055 butir 4).
  const statusBox = el("div", "rounded-box border p-2 text-sm border-base-300", {}, "s-store-status");
  const statusText = el("p", "", { textContent: "Memeriksa penyimpanan..." });
  const failBox = el("div", "mt-2 flex flex-col gap-2", { hidden: true });
  const failButtons = el("div", "flex flex-wrap gap-2");
  const downloadButton = el("button", "btn min-h-11", { type: "button", textContent: "Unduh JSON RT" }, "s-fail-download");
  const copyButton = el("button", "btn min-h-11", { type: "button", textContent: "Salin teks" }, "s-fail-copy");
  const retryButton = el("button", "btn btn-primary btn-scan-primary min-h-11", { type: "button", textContent: "Simpan ulang" }, "s-fail-retry");
  const failNote = el("p", "text-sm", {}, "s-fail-note");
  failButtons.append(downloadButton, copyButton, retryButton);
  failBox.append(failButtons, failNote);
  statusBox.append(statusText, failBox);

  // Periode.
  const periodRow = el("div", "flex flex-wrap items-end gap-2");
  const tahunInput = el("input", "input input-bordered h-11 w-28", { type: "number", min: "2000", max: "2100", step: "1", value: String(tahun) }, "s-tahun");
  tahunInput.setAttribute("inputmode", "numeric");
  tahunInput.setAttribute("aria-label", "Tahun");
  const triwulanSelect = el("select", "select select-bordered h-11 w-36", {}, "s-triwulan");
  triwulanSelect.setAttribute("aria-label", "Triwulan");
  for (let q = 1; q <= 4; q += 1) triwulanSelect.append(el("option", "", { value: String(q), textContent: `Triwulan ${q}` }));
  triwulanSelect.value = String(triwulan);
  const tahunLabel = el("label", "flex flex-col gap-1 text-sm");
  tahunLabel.append(el("span", "", { textContent: "Tahun" }), tahunInput);
  const triwulanLabel = el("label", "flex flex-col gap-1 text-sm");
  triwulanLabel.append(el("span", "", { textContent: "Triwulan" }), triwulanSelect);
  periodRow.append(tahunLabel, triwulanLabel);

  // Tambah RT dan daftar RT.
  const addRow = el("div", "flex flex-wrap items-end gap-2");
  const nomorInput = el("input", "input input-bordered h-11 w-28", { type: "text", maxLength: 3, placeholder: "mis. 03" }, "s-rt-nomor");
  nomorInput.setAttribute("inputmode", "numeric");
  nomorInput.setAttribute("autocomplete", "off");
  const nomorLabel = el("label", "flex flex-col gap-1 text-sm");
  nomorLabel.append(el("span", "", { textContent: "Nomor RT" }), nomorInput);
  const addRtButton = el("button", "btn btn-primary btn-scan-primary min-h-11 min-w-11", { type: "button", textContent: "Tambah RT" }, "s-rt-add");
  addRow.append(nomorLabel, addRtButton);
  const rtMsg = el("p", "text-sm", { hidden: true }, "s-rt-msg");
  rtMsg.setAttribute("role", "status");
  const rtList = el("ul", "flex flex-col gap-2", {}, "s-rt-list");
  const rtEmpty = el("p", "text-sm", { textContent: "Belum ada RT untuk triwulan ini.", hidden: true }, "s-rt-empty");
  const listErrorBox = el("p", "text-sm font-semibold", { hidden: true }, "s-list-error");
  listErrorBox.setAttribute("role", "alert");

  // Rincian RT yang dibuka: ringkasan, tabel ART, rekap, temuan.
  const detail = el("section", "flex flex-col gap-3", { hidden: true }, "s-detail");
  const detailTitle = el("h3", "text-base font-semibold", {}, "s-rt-title");
  const summaryEl = el("p", "text-sm font-semibold", {}, "s-summary");
  const rulesBox = el("p", "rounded-box border border-error p-2 text-sm", { hidden: true }, "s-rules-error");
  rulesBox.setAttribute("role", "alert");
  const artList = el("div", "flex flex-col gap-2", {}, "s-art-list");
  const artAdd = el("button", "btn btn-primary btn-scan-primary min-h-11 min-w-11 self-start", { type: "button", textContent: "Tambah ART" }, "s-art-add");
  const rekapSection = el("section", "flex flex-col gap-1");
  rekapSection.append(el("h4", "text-sm font-semibold", { textContent: "Rekap keterangan RT" }));
  const rekapList = el("ul", "flex flex-col gap-1 text-sm", {}, "s-rekap");
  rekapSection.append(rekapList);
  const findingsSection = el("section", "flex flex-col gap-2");
  findingsSection.append(el("h4", "text-sm font-semibold", { textContent: "Temuan" }));
  const findingsList = el("div", "flex flex-col gap-2", {}, "s-findings");
  findingsSection.append(findingsList);
  detail.append(detailTitle, summaryEl, rulesBox, artList, artAdd, rekapSection, findingsSection);

  root.append(statusBox, periodRow, addRow, rtMsg, listErrorBox, rtList, rtEmpty, detail);
  container.replaceChildren(root);

  // ---------- keadaan dan pembantu ----------
  const current = () => (currentId ? (rtMap.get(currentId) ?? null) : null);

  function showRtMessage(text) {
    rtMsg.textContent = text;
    rtMsg.hidden = text === "";
  }

  function analyze(rt) {
    if (!ruleSet) return null;
    const findings = applyDismissed(evaluate(ruleSet, rt), rt.dicek);
    return { findings, total: summarize(findings), rekap: computeRekap(ruleSet, rt) };
  }

  const countText = (rt) => {
    const result = analyze(rt);
    if (result) return `${result.total.error} error, ${result.total.warning} peringatan`;
    return rulesError ? "aturan belum termuat" : "memeriksa...";
  };

  // ---------- status simpan dan peringatan sebelum menutup halaman ----------
  const storageState = () => (failed.size > 0 ? "gagal" : backend ? backend.status() : null);

  function renderStatus() {
    if (destroyed) return;
    const state = storageState();
    if (!state) {
      statusBox.removeAttribute("data-state");
      statusText.textContent = "Memeriksa penyimpanan...";
      failBox.hidden = true;
      return;
    }
    statusBox.dataset.state = state;
    statusBox.className = `rounded-box border p-2 text-sm ${STATUS_BORDER[state]}`;
    statusBox.setAttribute("role", state === "gagal" ? "alert" : "status");
    statusText.textContent = STATUS_TEXT[state];
    failBox.hidden = state !== "gagal";
  }

  const unloadGuard = (event) => {
    event.preventDefault();
    event.returnValue = "";
  };

  function syncUnloadGuard() {
    const need = unsaved.size > 0 && !destroyed;
    if (need === guardOn) return;
    guardOn = need;
    if (need) window.addEventListener("beforeunload", unloadGuard);
    else window.removeEventListener("beforeunload", unloadGuard);
  }

  async function init() {
    let primary = null;
    try {
      primary = await openIdb();
    } catch {
      primary = null; // penyimpanan cadangan; statusnya tampil lewat renderStatus
    }
    backend = createFallbackBackend(primary, createLocalStorageBackend(storage));
    store = createRtStore(backend, { now });
    try {
      await backend.heal();
    } catch {
      // heal hanya memulihkan salinan cadangan; kegagalannya tidak boleh menghentikan layar
    }
    renderStatus();
  }
  const ready = init();
  let queue = ready;
  const enqueue = (task) => {
    queue = queue.then(task, task);
    return queue;
  };

  async function runSave(id) {
    const rt = rtMap.get(id);
    if (!rt || !store || destroyed) return;
    const startRev = rev.get(id) ?? 0;
    if (!persistAsked) {
      persistAsked = true;
      void requestPersistence();
    }
    try {
      const saved = await store.save(rt);
      const latest = rtMap.get(id);
      if (latest) rtMap.set(id, { ...latest, dibuat: saved.dibuat, diubah: saved.diubah });
      failed.delete(id);
      if ((rev.get(id) ?? 0) === startRev) unsaved.delete(id);
    } catch {
      failed.add(id); // tampil sebagai status "gagal"; data tetap di layar
    }
    syncUnloadGuard();
    renderStatus();
  }

  function touch(id) {
    rev.set(id, (rev.get(id) ?? 0) + 1);
    unsaved.add(id);
    syncUnloadGuard();
    void enqueue(() => runSave(id));
  }

  // Semua RT yang belum tersimpan ditambah RT yang sedang dibuka (D-055 butir 4: JSON RT yang ada di layar).
  function exportTargets() {
    const ids = new Set(unsaved);
    if (currentId) ids.add(currentId);
    return [...ids].map((id) => rtMap.get(id)).filter(Boolean);
  }

  downloadButton.addEventListener("click", () => {
    const rts = exportTargets();
    downloadText(rts.length === 1 ? `lembar-bantu-${rts[0].id}.json` : "lembar-bantu-cadangan.json", buildExport(rts, now));
    failNote.textContent = "Berkas diunduh. Simpan di tempat yang aman.";
  });
  copyButton.addEventListener("click", async () => {
    const ok = await copyText(buildExport(exportTargets(), now));
    failNote.textContent = ok ? "Teks cadangan disalin." : "Tidak bisa menyalin. Pakai tombol unduh.";
  });
  retryButton.addEventListener("click", async () => {
    retryButton.disabled = true;
    await enqueue(async () => {
      for (const id of [...unsaved]) await runSave(id);
    });
    retryButton.disabled = false;
    failNote.textContent = failed.size > 0 ? "Simpan ulang masih gagal. Unduh atau salin cadangannya." : "";
  });

  // ---------- daftar RT ----------
  const visibleRts = () =>
    periodOk ? [...rtMap.values()].filter((rt) => rt.tahun === tahun && rt.triwulan === triwulan).sort(byNomor) : [];

  function renderList() {
    countSpans.clear();
    const items = visibleRts();
    rtList.replaceChildren(
      ...items.map((rt) => {
        const item = el("li");
        const button = el("button", "btn btn-block min-h-11 h-auto justify-between gap-2 py-2", { type: "button" }, "s-rt-open");
        button.dataset.id = rt.id;
        if (rt.id === currentId) {
          button.classList.add("btn-active");
          button.setAttribute("aria-current", "true");
        }
        const counts = el("span", "text-sm font-normal", { textContent: countText(rt) });
        countSpans.set(rt.id, counts);
        button.append(el("span", "font-semibold", { textContent: `RT ${rt.nomorRt}` }), counts);
        button.addEventListener("click", () => openRt(rt.id));
        item.append(button);
        return item;
      }),
    );
    rtEmpty.hidden = items.length > 0 || !periodOk || listError !== "";
    listErrorBox.textContent = listError;
    listErrorBox.hidden = listError === "";
  }

  function updateListCounts() {
    for (const [id, span] of countSpans) {
      const rt = rtMap.get(id);
      if (rt) span.textContent = countText(rt);
    }
  }

  function refreshList() {
    const token = ++listToken;
    refreshPromise = (async () => {
      await ready;
      if (token !== listToken || destroyed) return;
      let items = [];
      let error = "";
      if (periodOk) {
        try {
          items = await store.list({ tahun, triwulan });
        } catch (caught) {
          error = `Daftar RT tidak bisa dibaca dari penyimpanan: ${caught?.message ?? caught}`;
        }
      }
      if (token !== listToken || destroyed) return;
      listError = error;
      const fromStore = new Set(items.map((rt) => rt.id));
      for (const rt of items) if (!unsaved.has(rt.id)) rtMap.set(rt.id, rt);
      for (const [id, rt] of [...rtMap]) {
        if (unsaved.has(id)) continue;
        const samePeriod = rt.tahun === tahun && rt.triwulan === triwulan;
        if (!samePeriod || (!error && periodOk && !fromStore.has(id))) rtMap.delete(id);
      }
      if (currentId && !rtMap.has(currentId)) currentId = null;
      renderList();
      renderDetail();
    })();
    return refreshPromise;
  }

  function onPeriodChange() {
    const text = tahunInput.value.trim();
    const year = Number(text);
    periodOk = text !== "" && Number.isInteger(year) && year >= 2000 && year <= 2100;
    if (periodOk) tahun = year;
    triwulan = Number(triwulanSelect.value);
    currentId = null; // pindah periode menutup RT yang dibuka; RT yang belum tersimpan tetap di memori
    showRtMessage(periodOk ? "" : "Isi tahun antara 2000 dan 2100.");
    renderList();
    renderDetail();
    void refreshList();
  }
  tahunInput.addEventListener("input", onPeriodChange);
  triwulanSelect.addEventListener("change", onPeriodChange);

  addRtButton.addEventListener("click", async () => {
    const nomor = nomorInput.value.trim();
    if (!periodOk) {
      showRtMessage("Isi tahun antara 2000 dan 2100 lebih dulu.");
      return;
    }
    if (!/^\d{1,3}$/.test(nomor)) {
      showRtMessage("Nomor RT harus 1 sampai 3 angka.");
      return;
    }
    await ready;
    await refreshPromise;
    const exists = [...rtMap.values()].some((rt) => rt.tahun === tahun && rt.triwulan === triwulan && Number(rt.nomorRt) === Number(nomor));
    if (exists) {
      showRtMessage(`RT ${nomor} sudah ada untuk triwulan ini.`);
      return;
    }
    const rt = createRt({ tahun, triwulan, nomorRt: nomor, now });
    rtMap.set(rt.id, rt);
    nomorInput.value = "";
    showRtMessage("");
    openRt(rt.id);
    touch(rt.id);
  });

  // ---------- rincian RT ----------
  function openRt(id) {
    currentId = id;
    renderList();
    renderDetail();
  }

  function renderDetail() {
    const rt = current();
    detail.hidden = !rt;
    if (!rt) return;
    detailTitle.textContent = `RT ${rt.nomorRt} - Triwulan ${rt.triwulan} ${rt.tahun}`;
    buildTable();
    renderAnalysis();
  }

  function mutate(fn) {
    const rt = current();
    if (!rt) return null;
    const next = fn(rt);
    rtMap.set(rt.id, next);
    touch(rt.id);
    return next;
  }

  function buildRow(index) {
    const rt = current();
    const row = rt.art[index];
    const card = el("div", "flex flex-col gap-2 rounded-box border border-base-300 p-2", {}, "s-art-row");
    card.dataset.row = String(index);

    const head = el("div", "flex items-center justify-between gap-2");
    const remove = el("button", "btn min-h-11 min-w-11", { type: "button", textContent: "Hapus" }, "s-art-remove");
    // Hapus butuh dua ketukan (penjaga salah ketuk): ketukan pertama menandai, kedua menghapus.
    let armed = false;
    let timer = null;
    const disarm = () => {
      armed = false;
      clearTimeout(timer);
      armTimers.delete(timer);
      remove.textContent = "Hapus";
      remove.removeAttribute("data-armed");
    };
    remove.addEventListener("click", () => {
      if (!armed) {
        armed = true;
        remove.textContent = "Ketuk lagi untuk menghapus";
        remove.dataset.armed = "true";
        timer = setTimeout(disarm, ARM_MS);
        armTimers.add(timer);
        return;
      }
      disarm();
      mutate((value) => removeArtRow(value, index));
      renderDetail();
      updateListCounts();
    });
    head.append(el("span", "font-semibold", { textContent: `ART ${index + 1}` }), remove);

    const grid = el("div", "grid grid-cols-4 gap-2");
    for (const col of ART_COLUMNS) {
      const input = el("input", "input input-bordered h-11 min-h-11 w-full min-w-0 px-1 text-center", { type: "text", value: cellText(row[col]) }, `s-cell-${col}`);
      input.setAttribute("inputmode", "numeric");
      input.setAttribute("autocomplete", "off");
      input.setAttribute("aria-label", `ART ${index + 1} kolom (${col.slice(1)})`);
      // Tersimpan otomatis tiap sel diubah; tabel tidak dibangun ulang agar fokus tidak hilang.
      input.addEventListener("input", () => {
        mutate((value) => setCell(value, index, col, parseCell(input.value)));
        renderAnalysis();
      });
      input.addEventListener("change", () => {
        input.value = cellText(current()?.art[index]?.[col]);
      });
      const wrap = el("label", "flex min-w-0 flex-col gap-1 text-xs");
      wrap.append(el("span", "text-center", { textContent: `(${col.slice(1)})` }), input);
      grid.append(wrap);
    }
    card.append(head, grid);
    return card;
  }

  function buildTable() {
    for (const timer of armTimers) clearTimeout(timer);
    armTimers.clear();
    const rt = current();
    artList.replaceChildren();
    if (!rt) return;
    if (rt.art.length === 0) artList.append(el("p", "text-sm", { textContent: "Belum ada baris ART. Ketuk Tambah ART." }, "s-art-empty"));
    rt.art.forEach((_, index) => artList.append(buildRow(index)));
  }

  artAdd.addEventListener("click", () => {
    mutate(addArtRow);
    renderDetail();
    updateListCounts();
  });

  function renderAnalysis() {
    const rt = current();
    if (!rt) return;
    const result = analyze(rt);
    rulesBox.hidden = !(rulesError && !ruleSet);
    rulesBox.textContent = rulesError
      ? `Aturan pemeriksaan gagal dimuat (${rulesError}). Tabel tetap bisa diisi dan tersimpan, tetapi temuan dan rekap belum tersedia. Muat ulang halaman untuk mencoba lagi.`
      : "";
    if (!result) {
      summaryEl.textContent = rulesError ? "Temuan tidak tersedia" : "Memuat aturan...";
      rekapList.replaceChildren();
      findingsList.replaceChildren();
      rekapSection.hidden = true;
      findingsSection.hidden = true;
      updateListCounts();
      return;
    }
    rekapSection.hidden = false;
    findingsSection.hidden = false;
    summaryEl.textContent = `${result.total.error} error, ${result.total.warning} peringatan`;

    rekapList.replaceChildren(
      ...result.rekap.map((item) => {
        const li = el("li", "rounded-box bg-base-200 px-2 py-1", {}, "s-rekap-item");
        li.dataset.id = item.id;
        li.textContent = `${item.label}: ${item.jumlah}${item.tidakPasti > 0 ? ` (+${item.tidakPasti} belum pasti)` : ""}`;
        return li;
      }),
    );

    const open = result.findings.filter((finding) => !finding.dicek);
    const ordered = [...open.filter((f) => f.level === "error"), ...open.filter((f) => f.level !== "error")];
    findingsList.replaceChildren(
      ...(ordered.length === 0
        ? [el("p", "text-sm", { textContent: "Tidak ada temuan." })]
        : ordered.map((finding) => {
            const accent = finding.level === "error" ? "border-l-error" : "border-l-warning";
            const card = el("div", `flex flex-col gap-2 rounded-box border border-base-300 border-l-4 bg-base-200 p-2 text-base-content ${accent}`, {}, "s-finding");
            card.dataset.level = finding.level;
            card.dataset.key = finding.key;
            const text = el("p", "text-sm");
            text.append(el("span", "font-semibold", { textContent: `${LEVEL_LABEL[finding.level] ?? finding.level}: ` }), document.createTextNode(finding.message));
            card.append(text);
            if (finding.level === "warning") {
              const dismiss = el("button", "btn min-h-11 min-w-11 self-start", { type: "button", textContent: "Sudah dicek" }, "s-finding-dismiss");
              dismiss.addEventListener("click", () => {
                mutate((value) => ({ ...value, dicek: value.dicek.includes(finding.key) ? value.dicek : [...value.dicek, finding.key] }));
                renderAnalysis();
              });
              card.append(dismiss);
            }
            return card;
          })),
    );
    updateListCounts();
  }

  // ---------- aturan ----------
  void (async () => {
    try {
      ruleSet = await loadRules();
    } catch (error) {
      rulesError = String(error?.message ?? error); // ditampilkan di layar (s-rules-error), tidak ditelan
    }
    if (destroyed) return;
    renderAnalysis();
    updateListCounts();
  })();

  renderStatus();
  void refreshList();

  return {
    destroy() {
      destroyed = true;
      syncUnloadGuard();
      for (const timer of armTimers) clearTimeout(timer);
      armTimers.clear();
      container.replaceChildren();
    },
  };
}
