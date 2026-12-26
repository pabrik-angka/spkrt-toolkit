// Versi dan update aplikasi (T-029, D-045 opsi B). Tanpa DOM; semua dependensi diinjeksi agar bisa diuji.
// - Versi terbaru = tag_name rilis terbaru GitHub, dicek paling sering sekali per jam; gagal = diam.
// - Versi terpasang = tag yang disimpan di perangkat. Nomor versi hanyalah label rilis (D-045 butir 4).
// - applyUpdate mengganti shell lewat service worker, lalu memuat ulang halaman.

const RELEASE_URL = "https://api.github.com/repos/pabrik-angka/spkrt-toolkit/releases/latest";
const VERSION_KEY = "spkrt-app-version";
const CHECK_KEY = "spkrt-release-check";
const CHECK_INTERVAL_MS = 3_600_000;
const MAX_TAG_LENGTH = 40;
const DEFAULT_TIMEOUT_MS = 15_000;

export interface VersionInfo {
  installed: string | null;
  latest: string | null;
  available: boolean;
}
export interface VersionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export interface CheckOptions {
  fetchImpl?: (url: string, init: { headers: Record<string, string> }) =>
    Promise<{ ok: boolean; json(): Promise<unknown> } | null | undefined>;
  storage?: VersionStorage | null;
  now?: () => number;
  installed?: string | null;
}
export interface WorkerLike {
  state: string;
  addEventListener(type: "statechange", listener: () => void): void;
  removeEventListener(type: "statechange", listener: () => void): void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
export interface ContainerLike {
  controller: WorkerLike | null;
  getRegistration(): Promise<{
    update(): Promise<unknown>;
    waiting?: WorkerLike | null;
    installing?: WorkerLike | null;
    active?: WorkerLike | null;
  } | undefined>;
  addEventListener(type: "controllerchange", listener: () => void): void;
  removeEventListener(type: "controllerchange", listener: () => void): void;
}
export interface ApplyOptions {
  container?: ContainerLike;
  reload: () => void;
  timeoutMs?: number;
}

const NO_VERSION: Readonly<VersionInfo> = Object.freeze({ installed: null, latest: null, available: false });
const emptyResult = (embedded: string | null = null): VersionInfo =>
  embedded !== null ? { installed: embedded, latest: null, available: false } : { ...NO_VERSION };

// Akses storage bisa melempar (diblokir, kuota); semuanya ditelan.
function readItem(storage: VersionStorage | null | undefined, key: string) {
  try {
    const value = storage?.getItem(key);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

function writeItem(storage: VersionStorage | null | undefined, key: string, value: string) {
  try {
    storage?.setItem(key, value);
  } catch {
    // Diabaikan: kegagalan menyimpan tidak boleh menggagalkan cek.
  }
}

function validTag(value: unknown) {
  if (typeof value !== "string") return null;
  const tag = value.trim();
  return tag.length > 0 && tag.length <= MAX_TAG_LENGTH ? tag : null;
}

function readLastCheck(storage: VersionStorage | null | undefined) {
  const raw = readItem(storage, CHECK_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Number.isFinite(parsed?.at)) return null;
    const tag = parsed.tag === null ? null : validTag(parsed.tag);
    if (parsed.tag !== null && tag === null) return null;
    return { tag, at: parsed.at };
  } catch {
    return null;
  }
}

/** Gabungkan tag terbaru dengan tag terpasang; versi tertanam mengalahkan simpanan, cek pertama menjadikan tag terbaru sebagai terpasang. */
function resolveResult(storage: VersionStorage | null | undefined, latest: string, embedded: string | null): VersionInfo {
  if (embedded !== null) {
    return { installed: embedded, latest, available: embedded !== latest };
  }
  let installed = validTag(readItem(storage, VERSION_KEY));
  if (installed === null) {
    installed = latest;
    writeItem(storage, VERSION_KEY, latest);
  }
  return { installed, latest, available: installed !== latest };
}

/**
 * Cek rilis terbaru. Tidak pernah reject; galat storage ditelan.
 * Respons HTTP yang gagal (mis. 403 batas laju) dicatat sebagai percobaan agar tidak diulang dalam jeda;
 * galat jaringan tidak dicatat agar cek bisa jalan segera saat tersambung kembali.
 */
export async function checkVersion(
  { fetchImpl = globalThis.fetch?.bind(globalThis), storage, now = Date.now, installed }: CheckOptions = {},
): Promise<VersionInfo> {
  const embedded = validTag(installed);
  try {
    const current = now();
    const last = readLastCheck(storage);
    if (last) {
      const elapsed = current - last.at;
      if (elapsed >= 0 && elapsed < CHECK_INTERVAL_MS) {
        return last.tag === null ? emptyResult(embedded) : resolveResult(storage, last.tag, embedded);
      }
    }

    let response;
    try {
      response = await fetchImpl!(RELEASE_URL, { headers: { Accept: "application/vnd.github+json" } });
    } catch {
      return emptyResult(embedded);
    }

    let tag = null;
    if (response?.ok) {
      try {
        tag = validTag(((await response.json()) as { tag_name?: unknown } | null)?.tag_name);
      } catch {
        tag = null;
      }
    }
    writeItem(storage, CHECK_KEY, JSON.stringify({ tag, at: current }));
    return tag === null ? emptyResult(embedded) : resolveResult(storage, tag, embedded);
  } catch {
    return emptyResult(embedded);
  }
}

/** Simpan tag sebagai versi terpasang (dipanggil sebelum memuat ulang sesudah update sukses). */
export function markInstalled(storage: VersionStorage | null | undefined, tag: string) {
  writeItem(storage, VERSION_KEY, tag);
}

// Menunggu worker mencapai "installed". false bila redundant (instalasi gagal) atau lewat batas waktu.
function waitUntilInstalled(worker: WorkerLike, timeoutMs: number): Promise<boolean> {
  if (worker.state === "installed") return Promise.resolve(true);
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: boolean) => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", onChange);
      resolve(value);
    };
    const onChange = () => {
      if (worker.state === "installed") finish(true);
      else if (worker.state === "redundant") finish(false);
    };
    timer = setTimeout(() => finish(false), timeoutMs);
    worker.addEventListener("statechange", onChange);
    onChange();
  });
}

// Worker baru menunggu: aktifkan lewat pesan, reload hanya setelah ia mengendalikan halaman.
function activateWaitingWorker(
  container: ContainerLike, worker: WorkerLike, reload: () => void, timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: boolean) => {
      clearTimeout(timer);
      container.removeEventListener("controllerchange", onControllerChange);
      resolve(value);
    };
    const onControllerChange = () => {
      reload();
      finish(true);
    };
    timer = setTimeout(() => finish(false), timeoutMs);
    container.addEventListener("controllerchange", onControllerChange);
    worker.postMessage({ type: "skip-waiting" });
  });
}

// Tanpa worker baru: minta worker aktif mengunduh ulang semua berkas shell; balasan lewat port.
function refreshActiveShell(target: WorkerLike | null, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (!target) {
      resolve(false);
      return;
    }
    const channel = new MessageChannel();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: boolean) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    };
    timer = setTimeout(() => finish(false), timeoutMs);
    channel.port1.onmessage = (event) => finish(event.data?.ok === true);
    target.postMessage({ type: "refresh-shell" }, [channel.port2]);
  });
}

/**
 * Terapkan update aplikasi. Tidak pernah reject; false berarti gagal dan shell lama tetap utuh.
 */
export async function applyUpdate(
  { container, reload, timeoutMs = DEFAULT_TIMEOUT_MS }: ApplyOptions = {} as ApplyOptions,
): Promise<boolean> {
  try {
    if (!container?.controller) {
      reload();
      return true;
    }
    const registration = await container.getRegistration();
    if (!registration) {
      reload();
      return true;
    }
    await registration.update();

    const incoming = registration.waiting ?? registration.installing;
    if (incoming) {
      if (!(await waitUntilInstalled(incoming, timeoutMs))) return false;
      return await activateWaitingWorker(container, incoming, reload, timeoutMs);
    }

    const ok = await refreshActiveShell(registration.active ?? container.controller, timeoutMs);
    if (ok) reload();
    return ok;
  } catch {
    return false;
  }
}
