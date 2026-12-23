// Titik masuk PWA shell (T-010, D-026; diperbarui T-027, D-043): merangkai modul,
// drawer navigasi, tombol cek database + toast, indikator offline, dan service worker.
import { createDbClient } from "../src/services/db/db.js";
import { createSyncManager } from "../src/services/sync/sync.js";
import { initThemeController } from "./theme.js";
import { showToast } from "./toast.js";
import { toastSpec } from "../src/lib/toast-spec.ts";
import { applyUpdate, checkVersion, markInstalled } from "../src/services/app-update/app-update.js";
import { mountSearchPage } from "../pages/search/search.js";
import { mountScanPage } from "../pages/scan/scan.js";
import { createStore } from "../src/features/scan/data/store.js";
import { mountDokumenS } from "../pages/lembar/dokumen-s.js";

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

// --- Drawer navigasi: panel disembunyikan (tidak dibongkar) agar kueri dan hasil bertahan. ---
const drawerToggle = byRole("app-drawer");
const menuButton = byRole("menu-button");
const navItems = [
  { nav: byRole("nav-cari"), panel: byRole("panel-cari") },
  { nav: byRole("nav-lk"), panel: byRole("panel-lk") },
  { nav: byRole("nav-s"), panel: byRole("panel-s") },
];
let dokumenSView = null;
for (const { nav } of navItems) {
  nav.addEventListener("click", () => {
    for (const item of navItems) {
      const active = item.nav === nav;
      item.nav.classList.toggle("menu-active", active);
      if (active) item.nav.setAttribute("aria-current", "page");
      else item.nav.removeAttribute("aria-current");
      item.panel.hidden = !active;
    }
    drawerToggle.checked = false;
    // Dokumen S dipasang saat panel itu pertama dibuka (bukan saat aplikasi mulai) dan tidak dibongkar lagi.
    if (nav === byRole("nav-s") && !dokumenSView) dokumenSView = mountDokumenS(document.getElementById("app-dokumen-s"));
  });
}
menuButton.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    drawerToggle.checked = !drawerToggle.checked;
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && drawerToggle.checked && !document.querySelector("dialog[open]")) {
    drawerToggle.checked = false;
  }
});

// --- Badge Offline. ---
const netBadge = byRole("net-badge");
const showNetState = () => {
  netBadge.hidden = navigator.onLine !== false;
};
window.addEventListener("online", showNetState);
window.addEventListener("offline", showNetState);
showNetState();

// --- Cek database (D-026 butir 5, D-043 butir 3). Hasil ditampilkan lewat toast. ---
const updateButton = byRole("update-button");
const updateIcon = updateButton.querySelector("svg");

updateButton.addEventListener("click", async () => {
  const spinner = document.createElement("span");
  spinner.className = "loading loading-spinner loading-sm";
  spinner.setAttribute("aria-hidden", "true");
  updateButton.disabled = true;
  updateButton.setAttribute("aria-busy", "true");
  updateButton.replaceChildren(spinner);
  try {
    const result = await syncManager.syncDatabase(dbClient);
    if (result.updated === true) {
      // Pasang ulang agar hierarki mengikuti DB baru; kueri dan modal direset (diterima).
      searchView.destroy();
      searchView = mountSearchPage(searchContainer, { syncManager, dbClient, onScan });
    }
    showToast(document, toastSpec(result));
  } catch (error) {
    showToast(document, toastSpec({ state: "error", error: error?.message ?? error }));
  } finally {
    updateButton.disabled = false;
    updateButton.removeAttribute("aria-busy");
    if (updateIcon) updateButton.replaceChildren(updateIcon);
  }
});

// --- Versi dan update aplikasi (T-029, D-045). Cek rilis gagal = diam; label dan tombol tersembunyi. ---
const updateLabel = byRole("update-label");
const appUpdateButton = byRole("app-update-button");
const appVersion = byRole("app-version");
let latestTag = null;

async function refreshVersion() {
  const result = await checkVersion({ storage });
  latestTag = result.latest;
  // textContent saja: tag berasal dari jaringan.
  appVersion.textContent = result.installed ? `SPKRT Toolkit ${result.installed}` : "SPKRT Toolkit";
  updateLabel.textContent = result.available ? `Versi ${result.latest} tersedia` : "";
  updateLabel.hidden = !result.available;
  appUpdateButton.hidden = !result.available;
}

if (navigator.onLine !== false) refreshVersion();
window.addEventListener("online", refreshVersion);

appUpdateButton.addEventListener("click", async () => {
  if (navigator.onLine === false) {
    showToast(document, { text: "Butuh internet untuk update aplikasi.", variant: "alert-warning" });
    return;
  }
  const original = [...appUpdateButton.childNodes];
  const spinner = document.createElement("span");
  spinner.className = "loading loading-spinner loading-sm";
  spinner.setAttribute("aria-hidden", "true");
  appUpdateButton.disabled = true;
  appUpdateButton.setAttribute("aria-busy", "true");
  appUpdateButton.replaceChildren(spinner);
  const tag = latestTag;
  const ok = await applyUpdate({
    container: navigator.serviceWorker,
    // Versi ditandai sebelum reload agar label tidak muncul lagi di halaman baru.
    reload: () => {
      if (tag) markInstalled(storage, tag);
      location.reload();
    },
  });
  if (!ok) {
    appUpdateButton.replaceChildren(...original);
    appUpdateButton.disabled = false;
    appUpdateButton.removeAttribute("aria-busy");
    showToast(document, { text: "Update gagal. Coba lagi.", variant: "alert-error" });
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
