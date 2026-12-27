#!/usr/bin/env node
// Build single-file self-updating orbita-bridge.exe (Node SEA + embedded tray).
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const bridge = path.resolve(here, "..");
const seaDir = process.env.ORBITA_SEA_DIR || "/workspace/orbita-sea";
const versionMatch = fs.readFileSync(path.join(bridge, "sea-entry.mjs"), "utf8").match(/BRIDGE_VERSION = "([^"]+)"/);
const version = versionMatch ? versionMatch[1] : "0.0.0";

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(cmd + " failed: " + r.status);
}

const trayOut = path.join(bridge, "tray", "OrbitaBridge.exe");
run("go", ["build", "-ldflags", "-H windowsgui -s -w", "-o", trayOut, "."], {
  cwd: path.join(bridge, "tray"),
  env: { ...process.env, GOOS: "windows", GOARCH: "amd64" },
});

const bundle = path.join(seaDir, "sea-bundle.cjs");
run(path.join(seaDir, "node_modules", ".bin", "esbuild"), [
  path.join(bridge, "sea-entry.mjs"),
  "--bundle",
  "--platform=node",
  "--format=cjs",
  "--outfile=" + bundle,
  "--banner:js=globalThis.__ORBITA_SEA_ENTRY = true; const import_meta_url = require('node:url').pathToFileURL(__filename).href;",
  "--define:import.meta.url=import_meta_url",
]);

const assets = {};
function addTree(relRoot) {
  const abs = path.join(bridge, relRoot);
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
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
fs.copyFileSync(path.join(seaDir, "node-v22.24.0-win-x64", "node.exe"), outExe);
run(path.join(seaDir, "node_modules", ".bin", "postject"), [
  outExe,
  "NODE_SEA_BLOB",
  config.output,
  "--sentinel-fuse",
  "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
]);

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
