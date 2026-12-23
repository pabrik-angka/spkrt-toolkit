// Data uji web (webcheck): cek manifest DB spike dan bangun ulang lewat Python bila perlu.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

export class EnvError extends Error {
  constructor(message) {
    super(message);
    this.name = "EnvError";
  }
}

const KEYS = ["A", "B", "Bp"];
const WINPYTHON = "C:\\DevTools\\WinPython\\python\\python.exe";

export function needsRebuild(manifest, sizes) {
  if (!manifest) return true;
  return KEYS.some((k) => sizes[k] == null || manifest[k]?.size !== sizes[k]);
}

function sizeOrNull(file) {
  try {
    return fs.statSync(file).size;
  } catch {
    return null;
  }
}

function readManifest(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function resolvePython(explicit) {
  if (explicit) return explicit;
  if (process.env.PYTHON) return process.env.PYTHON;
  return fs.existsSync(WINPYTHON) ? WINPYTHON : "python";
}

export async function ensureSpikeData({ root, python } = {}) {
  const spikeDir = path.join(root, ".spike-data");
  const manifest = readManifest(path.join(spikeDir, "manifest.json"));
  const sizes = {
    A: sizeOrNull(path.join(root, "public", "data", "master-komoditas.sqlite")),
    B: sizeOrNull(path.join(spikeDir, "B.sqlite")),
    Bp: sizeOrNull(path.join(spikeDir, "Bp.sqlite")),
  };
  if (sizes.A == null) throw new EnvError("public/data/master-komoditas.sqlite tidak ada; tidak bisa menyiapkan DB spike");
  if (!needsRebuild(manifest, sizes)) return { rebuilt: false };

  const py = resolvePython(python);
  const { code, stderr, spawnError } = await new Promise((resolve) => {
    const child = spawn(py, ["-B", path.join("tools", "build_spike_dbs.py")], { cwd: root });
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    child.stdout.on("data", () => {});
    child.on("error", (e) => resolve({ code: null, stderr: err, spawnError: e }));
    child.on("close", (c) => resolve({ code: c, stderr: err }));
  });
  if (spawnError) throw new EnvError(`Python tidak bisa dijalankan (${py}): ${spawnError.message}`);
  if (code !== 0) {
    const tail = stderr.trim().split(/\r?\n/).slice(-20).join("\n");
    throw new EnvError(`build_spike_dbs.py gagal (kode ${code}):\n${tail}`);
  }
  return { rebuilt: true };
}
