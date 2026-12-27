// Parser argumen murni untuk CLI webcheck (mode spike, check, run). Tanpa I/O.
import { EnvError } from "./webcheck-data.mjs";

const DEFAULT_SCENARIOS = ["opfs", "resume", "memory"];
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function parseSpikeScenarios(raw) {
  if (raw == null) return [...DEFAULT_SCENARIOS];
  const scenarios = String(raw).split(",").map((s) => s.trim()).filter(Boolean);
  if (scenarios.length === 0) throw new EnvError("daftar skenario kosong");
  for (const s of scenarios) {
    if (!/^[\w-]+$/.test(s)) throw new EnvError(`nama skenario tidak valid: ${s}`);
  }
  return scenarios;
}

function parseCheckTarget(raw) {
  if (!raw || raw.startsWith("-")) throw new EnvError("target URL atau path wajib diisi untuk mode check");
  if (SCHEME_RE.test(raw) || raw.includes("://")) {
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new EnvError(`URL tidak valid: ${raw}`);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new EnvError(`skema URL tidak diizinkan (${parsed.protocol}); gunakan http:// atau https://`);
    }
    return { target: raw, isUrl: true };
  }
  const target = raw.replace(/^\/+/, "");
  if (!target) throw new EnvError("path lokal target tidak valid");
  return { target, isUrl: false };
}

function needValue(args, i, flag) {
  const val = args[i + 1];
  if (val == null) throw new EnvError(`flag ${flag} membutuhkan nilai`);
  return val;
}

function parseFillSpec(raw) {
  const idx = raw.indexOf("=");
  if (idx <= 0) throw new EnvError(`format --fill harus <selector>=<nilai>: ${raw}`);
  return { type: "fill", selector: raw.slice(0, idx), value: raw.slice(idx + 1) };
}

function parseCheckArgs(rest) {
  const { target, isUrl } = parseCheckTarget(rest[0]);
  const steps = [];
  let reloadOffline = false;
  let timeoutMs = null;

  for (let i = 1; i < rest.length; i++) {
    const flag = rest[i];
    if (flag === "--click") {
      steps.push({ type: "click", selector: needValue(rest, i++, flag) });
    } else if (flag === "--fill") {
      steps.push(parseFillSpec(needValue(rest, i++, flag)));
    } else if (flag === "--wait-for") {
      steps.push({ type: "waitFor", selector: needValue(rest, i++, flag) });
    } else if (flag === "--wait-text") {
      steps.push({ type: "waitText", text: needValue(rest, i++, flag) });
    } else if (flag === "--reload-offline") {
      reloadOffline = true;
    } else if (flag === "--timeout") {
      const n = Number(needValue(rest, i++, flag));
      if (!Number.isInteger(n) || n <= 0) throw new EnvError(`nilai --timeout harus bilangan bulat positif`);
      timeoutMs = n;
    } else {
      throw new EnvError(`opsi tidak dikenal untuk mode check: ${flag}`);
    }
  }
  return { mode: "check", target, isUrl, steps, reloadOffline, timeoutMs };
}

function parseRunArgs(rest) {
  if (rest.length !== 1 || !/\.(mjs|js)$/i.test(rest[0])) {
    throw new EnvError("mode run membutuhkan tepat satu path skenario .mjs/.js");
  }
  return { mode: "run", scriptPath: rest[0] };
}

const VALUE_FLAGS = new Set(["--click", "--fill", "--wait-for", "--wait-text", "--timeout"]);

// Mengambil `--root <folder>` dari argv; argumen lain diteruskan apa adanya.
function extractRoot(argv) {
  const args = [];
  let root = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--root") {
      const val = argv[++i];
      if (!val || val.startsWith("-")) throw new EnvError("flag --root membutuhkan nilai");
      if (root !== null) throw new EnvError("flag --root hanya boleh sekali");
      root = val;
    } else {
      args.push(argv[i]);
      // Nilai milik flag lain tidak boleh dibaca sebagai --root.
      if (VALUE_FLAGS.has(argv[i]) && i + 1 < argv.length) args.push(argv[++i]);
    }
  }
  return { args, root };
}

/** Folder yang dilayani server: --root, lalu WEBCHECK_ROOT, lalu akar repo. */
export function chooseRoot(flagRoot, envRoot) {
  return flagRoot ?? envRoot ?? ".";
}

/** Mengurai argumen CLI webcheck ke salah satu mode: spike, check, atau run. */
export function parseWebcheckArgs(argv = []) {
  const { args, root } = extractRoot(argv);
  const parsed = parseModeArgs(args);
  return root === null ? parsed : { ...parsed, root };
}

function parseModeArgs(argv) {
  const [first, ...rest] = argv;
  if (!first) return { mode: "spike", scenarios: [...DEFAULT_SCENARIOS] };
  if (first === "spike") {
    if (rest.length > 1) throw new EnvError("mode spike menerima maksimal satu daftar skenario");
    return { mode: "spike", scenarios: parseSpikeScenarios(rest[0]) };
  }
  if (first === "check") return parseCheckArgs(rest);
  if (first === "run") return parseRunArgs(rest);
  if (rest.length > 0) throw new EnvError(`argumen tidak dikenal: ${[first, ...rest].join(" ")}`);
  return { mode: "spike", scenarios: parseSpikeScenarios(first) };
}
