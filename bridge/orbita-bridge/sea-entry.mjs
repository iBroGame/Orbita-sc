/**
 * Orbita bridge single-file Windows build (Node SEA) entry — v1.2.11.
 * Bundled with esbuild into one CJS file and injected into node.exe together
 * with proto/ and public/ as SEA assets. At start the assets are unpacked into
 * %LOCALAPPDATA%\OrbitaBridge\assets-<version> and the normal bridge runs.
 * Self-update: checks https://office.aibrogame.com/orbita-bridge.json on start
 * and every 6 hours; downloads, verifies sha256, swaps the exe and restarts.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const BRIDGE_VERSION = "1.2.14";
const MANIFEST_URL = process.env.ORBITA_UPDATE_MANIFEST || "https://office.aibrogame.com/orbita-bridge.json";
const ALLOWED_HOSTS = new Set(["office.aibrogame.com"]);
const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

let sea = null;
try {
  sea = require("node:sea");
} catch {
  sea = null;
}
const isSea = Boolean(sea && sea.isSea && sea.isSea());
const exePath = process.execPath;
const exeDir = path.dirname(exePath);

function dataDir() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), ".orbita-bridge");
  return path.join(base, "OrbitaBridge");
}

function log(line) {
  const text = "[" + new Date().toISOString() + "] " + line + "\n";
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.appendFileSync(path.join(dataDir(), "bridge.log"), text);
  } catch {
    /* ignore */
  }
  if (!process.argv.includes("--quiet")) {
    try { process.stdout.write(text); } catch { /* ignore */ }
  }
}

function unpackAssets() {
  if (!isSea) return;
  const root = path.join(dataDir(), "assets-" + BRIDGE_VERSION);
  const marker = path.join(root, ".complete");
  if (!fs.existsSync(marker)) {
    fs.rmSync(root, { recursive: true, force: true });
    for (const key of sea.getAssetKeys()) {
      const dest = path.join(root, key);
      if (!dest.startsWith(root + path.sep)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(sea.getAsset(key)));
    }
    fs.writeFileSync(marker, BRIDGE_VERSION);
  }
  process.env.ORBITA_PUBLIC_DIR = path.join(root, "public");
  process.env.ORBITA_PROTO_ROOT = path.join(root, "proto");
  process.env.ORBITA_CONFIG_PATH = path.join(exeDir, "bridge.config.json");
}

function cmpVersion(a, b) {
  const pa = String(a).replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/, "").split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function allowedUrl(u) {
  try {
    const url = new URL(u);
    if (process.env.ORBITA_UPDATE_ALLOW_LOCAL === "1" && url.hostname === "127.0.0.1") return true;
    return url.protocol === "https:" && ALLOWED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal, redirect: "follow", cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

function noticeFile() {
  return path.join(dataDir(), "updated.json");
}

function loadUpdateNotice() {
  try {
    const j = JSON.parse(fs.readFileSync(noticeFile(), "utf8"));
    fs.rmSync(noticeFile(), { force: true });
    if (j && j.version) {
      process.env.ORBITA_UPDATE_NOTICE = "Мост обновлён до v" + BRIDGE_VERSION;
      log(process.env.ORBITA_UPDATE_NOTICE);
    }
  } catch {
    /* none */
  }
  try { fs.rmSync(exePath + ".old", { force: true }); } catch { /* locked until old process exits */ }
  try { fs.rmSync(exePath + ".new", { force: true }); } catch { /* ignore */ }
}

let updating = false;
async function checkForUpdate() {
  if (!isSea || updating || process.env.ORBITA_NO_UPDATE === "1") return;
  updating = true;
  try {
    if (!allowedUrl(MANIFEST_URL)) return;
    const res = await fetchWithTimeout(MANIFEST_URL, 15000);
    if (!res.ok) return;
    const m = await res.json();
    if (!m || typeof m.version !== "string" || typeof m.url !== "string" || typeof m.sha256 !== "string") return;
    if (cmpVersion(m.version, BRIDGE_VERSION) <= 0) return;
    if (!allowedUrl(m.url)) {
      log("update skipped: untrusted url");
      return;
    }
    log("update available: v" + m.version);
    const dl = await fetchWithTimeout(m.url, 10 * 60 * 1000);
    if (!dl.ok) return;
    const buf = Buffer.from(await dl.arrayBuffer());
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    if (sha !== String(m.sha256).toLowerCase()) {
      log("update rejected: sha256 mismatch");
      return;
    }
    // Never re-install the file that is already running (a manifest newer than its exe would loop).
    try {
      const own = crypto.createHash("sha256").update(fs.readFileSync(exePath)).digest("hex");
      if (own === sha) {
        log("update skipped: downloaded exe is identical to the running one");
        return;
      }
    } catch {
      /* ignore */
    }
    if (buf.length < 1024 * 1024 || buf[0] !== 0x4d || buf[1] !== 0x5a) {
      log("update rejected: not a Windows executable");
      return;
    }
    const staged = exePath + ".new";
    fs.writeFileSync(staged, buf);
    const old = exePath + ".old";
    try { fs.rmSync(old, { force: true }); } catch { /* ignore */ }
    fs.renameSync(exePath, old);
    try {
      fs.renameSync(staged, exePath);
    } catch (err) {
      fs.renameSync(old, exePath);
      throw err;
    }
    fs.writeFileSync(noticeFile(), JSON.stringify({ version: m.version, at: Date.now() }));
    log("updated to v" + m.version + ", restarting");
    stopTray();
    const child = spawn(exePath, process.argv.slice(1), {
      detached: true,
      stdio: "ignore",
      cwd: exeDir,
      windowsHide: false,
    });
    child.unref();
    setTimeout(() => process.exit(0), 300);
  } catch (err) {
    log("update check failed: " + (err && err.message ? err.message : err));
  } finally {
    updating = false;
  }
}


let trayProc = null;
let trayStopping = false;

function unpackTray() {
  if (!isSea) return null;
  let keys = [];
  try { keys = sea.getAssetKeys(); } catch { return null; }
  if (!keys.includes("tray/OrbitaBridge.exe")) return null;
  const destDir = path.join(dataDir(), "tray-" + BRIDGE_VERSION);
  const dest = path.join(destDir, "OrbitaBridge.exe");
  const bytes = Buffer.from(sea.getAsset("tray/OrbitaBridge.exe"));
  let same = false;
  try {
    const cur = fs.readFileSync(dest);
    same = cur.length === bytes.length && crypto.createHash("sha256").update(cur).digest("hex") === crypto.createHash("sha256").update(bytes).digest("hex");
  } catch { same = false; }
  if (!same) {
    fs.mkdirSync(destDir, { recursive: true });
    const tmp = dest + ".tmp";
    fs.writeFileSync(tmp, bytes);
    try { fs.rmSync(dest, { force: true }); } catch { /* locked by previous tray */ }
    try { fs.renameSync(tmp, dest); } catch {
      fs.writeFileSync(dest, bytes);
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
    }
  }
  return dest;
}

function launchTray(opts, controlToken) {
  if (process.env.ORBITA_NO_TRAY === "1") return;
  const trayPath = unpackTray();
  if (!trayPath) {
    log("tray asset missing");
    return;
  }
  const args = [];
  if (opts.demo) args.push("--demo");
  if (opts.port) args.push("--port", String(opts.port));
  const child = spawn(trayPath, args, {
    detached: false,
    stdio: "ignore",
    cwd: path.dirname(trayPath),
    windowsHide: true,
    env: {
      ...process.env,
      ORBITA_SEA_ATTACH: "1",
      ORBITA_CONTROL_TOKEN: controlToken,
      ORBITA_PARENT_PID: String(process.pid),
      ORBITA_SELF_EXE: exePath,
    },
  });
  trayProc = child;
  child.on("exit", () => {
    if (trayStopping) return;
    log("tray closed, stopping bridge");
    process.exit(0);
  });
  child.on("error", (err) => {
    log("tray failed: " + (err && err.message ? err.message : err));
  });
}

function stopTray() {
  trayStopping = true;
  if (!trayProc || trayProc.killed) return;
  try { trayProc.kill(); } catch { /* ignore */ }
}

async function main() {
  unpackAssets();
  loadUpdateNotice();
  const server = await import("./server.mjs");
  const args = process.argv.slice(1);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]).toLowerCase() === "/demo" ? "--demo" : args[i];
    if (a === "--demo") opts.demo = true;
    else if (a === "--port" && args[i + 1]) opts.port = Number(args[++i]);
    else if (a === "--hz" && args[i + 1]) opts.hz = Number(args[++i]);
    else if (a === "--pin" && args[i + 1]) opts.pin = args[++i];
    else if (a === "--reset-pin") opts.resetPin = true;
    else if (a === "--grpc-target" && args[i + 1]) opts.grpcTarget = args[++i];
    else if (a === "--passphrase" && args[i + 1]) opts.passphrase = args[++i];
    else if (a === "--sc-dir" && args[i + 1]) opts.scRoots = [args[++i]];
    else if (a === "--quiet" || a === "--tray") opts.quiet = true;
  }
  const controlToken = crypto.randomBytes(24).toString("hex");
  opts.controlToken = controlToken;
  opts.quiet = true;
  const bridge = await server.startBridge(opts);
  launchTray(opts, controlToken);
  const stop = () => {
    stopTray();
    Promise.resolve(bridge.close()).finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setTimeout(() => void checkForUpdate(), 4000);
  setInterval(() => void checkForUpdate(), UPDATE_INTERVAL_MS).unref();
}

main().catch((err) => {
  log("failed to start: " + (err && err.stack ? err.stack : err));
  process.exit(1);
});
