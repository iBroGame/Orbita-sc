#!/usr/bin/env node
// Build single-file self-updating orbita-bridge.exe (Node SEA + embedded tray).
//
// Works on Windows and Linux (cross-compiles the Windows exe). Requirements:
//   - Node.js 22 (the script that generates the SEA blob; tested with Node 22)
//   - Go (version in tray/go.mod) to build the tray launcher
//   - esbuild and postject: npm install --no-save esbuild@0.28.2 postject@1.0.0-alpha.6
//   - the official Node.js 22.24.0 Windows x64 binary (node.exe), which becomes the exe
//
// Configuration (environment variables, all optional):
//   ORBITA_SEA_DIR       working/output directory (default: <repo>/build-bridge, git-ignored)
//   ORBITA_NODE_WIN_EXE  path to node-v22.24.0-win-x64/node.exe
//                        (default: $ORBITA_SEA_DIR/node-v22.24.0-win-x64/node.exe)
//   ESBUILD_BIN          path to the esbuild binary (default: found in node_modules or PATH)
//   POSTJECT_BIN         path to the postject binary (default: found in node_modules or PATH)
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const bridge = path.resolve(here, "..");
const repo = path.resolve(bridge, "..", "..");
const seaDir = path.resolve(process.env.ORBITA_SEA_DIR || path.join(repo, "build-bridge"));
fs.mkdirSync(seaDir, { recursive: true });
const versionMatch = fs.readFileSync(path.join(bridge, "sea-entry.mjs"), "utf8").match(/BRIDGE_VERSION = "([^"]+)"/);
const version = versionMatch ? versionMatch[1] : "0.0.0";

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(cmd + " failed: " + r.status);
}

function findTool(name, envName) {
  if (process.env[envName]) return process.env[envName];
  const exts = process.platform === "win32" ? [".cmd", ".exe", ""] : [""];
  const dirs = [seaDir, bridge, repo].map((d) => path.join(d, "node_modules", ".bin"));
  for (const d of dirs) {
    for (const ext of exts) {
      const p = path.join(d, name + ext);
      if (fs.existsSync(p)) return p;
    }
  }
  return name; // rely on PATH
}

const nodeWinExe = path.resolve(
  process.env.ORBITA_NODE_WIN_EXE || path.join(seaDir, "node-v22.24.0-win-x64", "node.exe"),
);
if (!fs.existsSync(nodeWinExe)) {
  console.error(
    "Windows node.exe not found: " + nodeWinExe + "\n" +
      "Download https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip, extract it into " + seaDir +
      " or set ORBITA_NODE_WIN_EXE to the extracted node.exe.",
  );
  process.exit(1);
}

const trayOut = path.join(bridge, "tray", "OrbitaBridge.exe");
run("go", ["build", "-ldflags", "-H windowsgui -s -w", "-o", trayOut, "."], {
  cwd: path.join(bridge, "tray"),
  env: { ...process.env, GOOS: "windows", GOARCH: "amd64" },
});

const bundle = path.join(seaDir, "sea-bundle.cjs");
run(findTool("esbuild", "ESBUILD_BIN"), [
  path.join(bridge, "sea-entry.mjs"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--outfile=" + bundle,
  "--banner:js=globalThis.__ORBITA_SEA_ENTRY = true; const import_meta_url = require('node:url').pathToFileURL(__filename).href;",
  "--define:import.meta.url=import_meta_url",
], { shell: process.platform === "win32" });

const assets = {};
function addTree(relRoot) {
  const abs = path.join(bridge, relRoot);
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) walk(p);
      else {
        const rel = path.relative(bridge, p).split(path.sep).join("/");
        assets[rel] = p;
      }
    }
  };
  walk(abs);
}
addTree("public");
addTree("proto");
assets["tray/OrbitaBridge.exe"] = trayOut;

const config = {
  main: bundle,
  output: path.join(seaDir, "sea-prep.blob"),
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  assets,
};
const configPath = path.join(seaDir, "sea-config.json");
fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
run(process.execPath, ["--experimental-sea-config", configPath]);

const outExe = path.join(seaDir, "orbita-bridge.exe");
fs.copyFileSync(nodeWinExe, outExe);
run(findTool("postject", "POSTJECT_BIN"), [
  outExe,
  "NODE_SEA_BLOB",
  config.output,
  "--sentinel-fuse",
  "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
], { shell: process.platform === "win32" });

// GUI subsystem: no console window; the tray icon and QR window are the UI.
const buf = fs.readFileSync(outExe);
const pe = buf.readUInt32LE(0x3c);
const subsystemOff = pe + 24 + 68;
buf.writeUInt16LE(2, subsystemOff);
fs.writeFileSync(outExe, buf);

const sha = crypto.createHash("sha256").update(fs.readFileSync(outExe)).digest("hex");
const manifest = {
  version,
  url: "https://office.aibrogame.com/orbita-bridge.exe",
  sha256: sha,
};
fs.writeFileSync(path.join(seaDir, "orbita-bridge.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ outExe, version, sha256: sha, bytes: fs.statSync(outExe).size, subsystem: 2 }, null, 2));
