// Pindah device lewat git (D-066). Bekerja pada repo di direktori kerja saat ini.
//   node tools/device.mjs handoff           kirim pekerjaan (termasuk WIP dan inbox) ke origin
//   node tools/device.mjs takeoff [branch]  ambil pekerjaan di device lain
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const USAGE = "Cara pakai: node tools/device.mjs handoff | node tools/device.mjs takeoff [branch]";
const WIP = "WIP: pindah device";
const SHARED = [".agents/inbox/", ".memory/"]; // boleh dikirim otomatis, juga di main

class Refusal extends Error {}
const refuse = (message) => {
  throw new Refusal(message);
};

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const succeeds = (...args) => spawnSync("git", args, { stdio: "ignore" }).status === 0;
const paths = (...args) => git(...args).split("\0").filter(Boolean);
const isShared = (path) => SHARED.some((prefix) => path.startsWith(prefix));
const exists = (ref) => succeeds("rev-parse", "--verify", "--quiet", ref);
const count = (range) => Number(git("rev-list", "--count", range).trim());

// Masuk ke akar repo, lalu pastikan tidak ada operasi git yang menggantung. Mengembalikan branch aktif.
function openRepo() {
  if (!succeeds("rev-parse", "--show-toplevel")) refuse("Folder ini bukan repo git. Jalankan dari folder project.");
  process.chdir(git("rev-parse", "--show-toplevel").trim());

  const marks = ["MERGE_HEAD", "rebase-merge", "rebase-apply", "CHERRY_PICK_HEAD", "REVERT_HEAD"];
  const pending = marks.some((mark) => existsSync(git("rev-parse", "--git-path", mark).trim()));
  if (pending || git("ls-files", "--unmerged").trim()) {
    refuse("Ada merge, rebase, cherry-pick, atau revert yang belum selesai. Selesaikan atau batalkan dulu.");
  }
  if (!succeeds("symbolic-ref", "--quiet", "HEAD")) {
    refuse("HEAD sedang detached. Pindah ke branch dulu: git switch <branch>");
  }
  return git("symbolic-ref", "--short", "HEAD").trim();
}

function handoff() {
  const branch = openRepo();
  git("fetch", "--prune", "origin");

  const remote = `refs/remotes/origin/${branch}`;
  if (exists(remote) && count(`HEAD..${remote}`) > 0) {
    refuse(`origin/${branch} punya commit yang belum ada di lokal. Selaraskan dulu (git pull), lalu ulangi handoff.`);
  }

  const untracked = paths("ls-files", "--others", "--exclude-standard", "-z");
  const stray = untracked.filter((path) => !isShared(path));
  if (stray.length) {
    refuse(`Ada file untracked:\n  ${stray.join("\n  ")}\nTambahkan sendiri dengan git add bila mau dikirim, atau masukkan ke .gitignore.`);
  }

  const tracked = paths("diff", "--name-only", "--no-renames", "-z", "HEAD");
  if (branch === "main" && tracked.some((path) => !isShared(path))) {
    refuse("Ada pekerjaan belum selesai di branch main. Pindahkan ke branch lain dulu: git switch -c <branch>");
  }

  git("add", "-u");
  const shared = untracked.filter(isShared);
  if (shared.length) git("add", "--", ...shared);
  if (!succeeds("diff", "--cached", "--quiet")) git("commit", "-m", WIP);

  try {
    git("push", "-u", "origin", branch);
  } catch (error) {
    refuse(`Push gagal. Commit lokal tetap ada; perbaiki penyebabnya lalu jalankan handoff lagi.\n${error.stderr}`);
  }
  console.log(`Terkirim. Di device lain jalankan: node tools/device.mjs takeoff ${branch}`);
}

const readLock = () => (existsSync("package-lock.json") ? readFileSync("package-lock.json", "utf8") : null);

function install() {
  console.log("Menjalankan npm ci ...");
  // Di Windows, npm adalah berkas .cmd sehingga perlu shell.
  const options = { stdio: "inherit" };
  const result =
    process.platform === "win32"
      ? spawnSync("npm ci", { ...options, shell: true })
      : spawnSync("npm", ["ci"], options);
  if (result.status !== 0) refuse("npm ci gagal. Perbaiki penyebabnya lalu jalankan `npm ci` manual.");
}

function takeoff(wanted) {
  const current = openRepo();
  const dirty = git("status", "--porcelain", "--untracked-files=normal").trimEnd();
  if (dirty) refuse(`Ada perubahan lokal:\n${dirty}\nCommit atau pindahkan dulu, lalu ulangi takeoff.`);

  const lockBefore = readLock();
  git("fetch", "--prune", "origin");

  const branch = wanted ?? current;
  const local = `refs/heads/${branch}`;
  const remote = `refs/remotes/origin/${branch}`;
  if (!exists(remote)) refuse(`Branch ${branch} tidak ada di origin. Jalankan handoff di device asal dulu.`);
  // Diperiksa sebelum pindah branch, supaya penolakan tidak mengubah file apa pun.
  if (exists(local) && count(`${remote}..${local}`) > 0 && count(`${local}..${remote}`) > 0) {
    refuse(`Branch ${branch} bercabang dengan origin/${branch}. Selaraskan manual, lalu ulangi takeoff.`);
  }

  if (branch !== current) {
    if (exists(local)) git("switch", branch);
    else git("switch", "-c", branch, "--track", `origin/${branch}`);
  }
  git("pull", "--ff-only", "origin", branch);

  const lock = readLock();
  if (lock !== null && (lock !== lockBefore || !existsSync("node_modules"))) install();
  console.log(`Siap bekerja di branch ${branch}.`);
}

function main([command, ...rest]) {
  if (command === "handoff" && rest.length === 0) return handoff();
  if (command === "takeoff" && rest.length <= 1 && !rest[0]?.startsWith("-")) return takeoff(rest[0]);
  refuse(USAGE);
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Refusal ? error.message : `Perintah gagal: ${error.stderr || error.message}`);
  process.exitCode = 1;
}
