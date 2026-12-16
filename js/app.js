// Titik masuk PWA shell (T-010, D-026): merangkai modul yang sudah ada, tab, tombol
// Cek Pembaruan, indikator offline, dan registrasi service worker. Tidak mengekspor apa pun.
import { createDbClient } from "./db.js";
import { createSyncManager } from "./sync.js";
import { initThemeController } from "./theme.js";
import { mountSearchPage } from "../pages/search/search.js";
import { mountScanPage } from "../pages/scan/scan.js";
import { createStore } from "../pages/scan/store.js";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const byRole = (role) => document.querySelector(`[data-role="${role}"]`);

const syncManager = createSyncManager();
const dbClient = createDbClient();
const searchContainer = document.getElementById("app-search");

// --- Scan Dokumen (T-018). Menutup dialog tidak membongkar layar: permintaan dan baris bertahan. ---
const scanDialog = document.createElement("dialog");
scanDialog.className = "modal";
scanDialog.dataset.role = "scan-dialog";
const scanBox = document.createElement("div");
scanBox.className = "modal-box w-screen max-w-3xl h-dvh max-h-dvh rounded-none p-4";
scanDialog.append(scanBox);
document.body.append(scanDialog);

// Mengakses localStorage saja bisa melempar bila diblokir; pembungkus ini membuat store yang menangkapnya.
const storage = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: (key) => localStorage.removeItem(key),
};
initThemeController({ storage, checkbox: byRole("theme-input") });
// Pilih manual: Cari Kode di dialog kedua. Pilih, picker-close, dan Escape berakhir di finish yang sama.
function openPicker() {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "modal";
    dialog.dataset.role = "picker-dialog";
    const box = document.createElement("div");
    box.className = "modal-box w-screen max-w-3xl h-dvh max-h-dvh rounded-none p-4 flex flex-col gap-2";
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "btn h-11 self-end";
    closeButton.dataset.role = "picker-close";
    closeButton.textContent = "Tutup";
    const host = document.createElement("div");
    box.append(closeButton, host);
    dialog.append(box);
    document.body.append(dialog);

    let choice = null;
    let view = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      view?.destroy();
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(choice);
    };
    dialog.addEventListener("close", finish);
    closeButton.addEventListener("click", finish);
    dialog.showModal();
    view = mountSearchPage(host, {
      syncManager,
      dbClient,
      onPick(picked) {
        choice = picked;
        finish();
      },
    });
  });
}

const ensureDb = () => (dbClient.isReady() ? Promise.resolve() : syncManager.openDatabase(dbClient));
mountScanPage(scanBox, {
  dbClient,
  ensureDb,
  store: createStore(storage),
  openPicker,
  onClose: () => scanDialog.close(),
});
const onScan = () => scanDialog.showModal();
let searchView = mountSearchPage(searchContainer, { syncManager, dbClient, onScan });

// --- Tab: panel disembunyikan (tidak dibongkar) agar kueri dan hasil bertahan. ---
const tabs = [
  { tab: byRole("tab-cari"), panel: byRole("panel-cari") },
  { tab: byRole("tab-validasi"), panel: byRole("panel-validasi") },
];
for (const { tab } of tabs) {
  tab.addEventListener("click", () => {
    for (const item of tabs) {
      const active = item.tab === tab;
      item.tab.setAttribute("aria-selected", String(active));
      item.panel.hidden = !active;
    }
  });
}

// --- Badge Offline. ---
const netBadge = byRole("net-badge");
const showNetState = () => {
  netBadge.hidden = navigator.onLine !== false;
};
window.addEventListener("online", showNetState);
window.addEventListener("offline", showNetState);
showNetState();

// --- Cek Pembaruan (D-026 butir 5). Progress unduhan ditampilkan banner halaman cari. ---
const updateButton = byRole("update-button");
const updateStatus = byRole("update-status");

function resultText(result) {
  switch (result.state) {
    case "ready":
      return result.updated ? "Database diperbarui." : "Database sudah terbaru.";
    case "offline-fallback":
      return "Offline: tidak bisa memeriksa pembaruan.";
    case "version-mismatch":
      return "Versi database belum cocok; muat ulang nanti.";
    default:
      return `Pembaruan gagal: ${result.error}`;
  }
}

updateButton.addEventListener("click", async () => {
  updateButton.disabled = true;
  updateStatus.textContent = "Memeriksa pembaruan…";
  try {
    const result = await syncManager.syncDatabase(dbClient);
    if (result.updated === true) {
      // Pasang ulang agar hierarki mengikuti DB baru; kueri dan modal direset (diterima).
      searchView.destroy();
      searchView = mountSearchPage(searchContainer, { syncManager, dbClient, onScan });
    }
    updateStatus.textContent = resultText(result);
  } catch (error) {
    updateStatus.textContent = `Pembaruan gagal: ${error?.message ?? error}`;
  } finally {
    updateButton.disabled = false;
  }
});

// --- Service worker. Di host lokal hanya dengan ?sw=1 agar Live Server tidak menyajikan shell basi. ---
const swAllowed =
  !LOCAL_HOSTS.includes(location.hostname) || new URLSearchParams(location.search).get("sw") === "1";

if ("serviceWorker" in navigator && swAllowed) {
  const register = () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .catch((error) => console.warn("Registrasi service worker gagal:", error));
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
