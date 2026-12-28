import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { WebSocketServer } from "ws";
import { discoverPassphrase } from "./passphrase.mjs";
import { chooseDirectionalAction, resolveSc50Action } from "./telemetry-normalizer.mjs";

const TRANSIENT_ACTION_ERRORS = new Set(["UNAVAILABLE", "DEADLINE_EXCEEDED", "INTERNAL", "UNKNOWN", "CANCELLED"]);
import { Sc50GrpcClient } from "./grpc-client.mjs";
import { Sc50DemoSimulator } from "./demo-sim.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BRIDGE_VERSION = "1.2.14";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
};

const VIRTUAL_IFACE_RE = /(wsl|hyper-?v|vethernet|docker|wireguard|\bwg\d*\b|tailscale|zerotier|\btap\b|\btun\b|radmin|hamachi|virtualbox|vbox|vmware|vmnet|loopback|nordlynx|proton|mullvad|openvpn|cisco|anyconnect|outline|v2ray|sing-box|clash|\butun)/i;
const PHYSICAL_IFACE_RE = /(wi-?fi|wlan|ethernet|беспроводн)/i;

function isCgnat100(ip) {
  const p = ip.split(".").map(Number);
  return p[0] === 100 && p[1] >= 64 && p[1] <= 127;
}

function isRfc1918_172(ip) {
  const p = ip.split(".").map(Number);
  return p[0] === 172 && p[1] >= 16 && p[1] <= 31;
}

/**
 * Prioritize real home Wi-Fi/Ethernet LAN IPs (192.168.x.x first) and push
 * virtual/VPN adapters (WSL, Hyper-V, Docker, WireGuard, Tailscale, Radmin, etc.) to the end.
 */
export function selectLanIps(ifaces) {
  const scored = [];
  for (const [name, list] of Object.entries(ifaces || {})) {
    if (!list) continue;
    const isVirtual = VIRTUAL_IFACE_RE.test(name);
    const isPhysical = !isVirtual && PHYSICAL_IFACE_RE.test(name);
    for (const addr of list) {
      if (!addr || (addr.family !== "IPv4" && addr.family !== 4) || addr.internal) continue;
      const ip = String(addr.address || "");
      if (!ip) continue;
      let score;
      if (ip.startsWith("169.254.")) score = 50;
      else if (isCgnat100(ip)) score = 40;
      else if (isVirtual) score = ip.startsWith("192.168.") ? 30 : 35;
      else if (ip.startsWith("192.168.")) score = 0;
      else if (ip.startsWith("10.")) score = 10;
      else if (isRfc1918_172(ip)) score = 15;
      else score = 20;
      if (isPhysical && score < 30) score -= 2;
      scored.push({ ip, score });
    }
  }
  scored.sort((a, b) => a.score - b.score);
  const out = [];
  for (const item of scored) {
    if (!out.includes(item.ip)) out.push(item.ip);
  }
  return out.length > 0 ? out : ["127.0.0.1"];
}

function getLanIps() {
  return selectLanIps(os.networkInterfaces());
}

export function defaultPinPath() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), ".orbita-bridge");
  return path.join(base, "OrbitaBridge", "pin.txt");
}

/**
 * Load persistent PIN from %LOCALAPPDATA%\OrbitaBridge\pin.txt or generate & save once.
 * Explicit --pin overrides without overwriting pin.txt; --reset-pin rotates pin.txt.
 */
export function loadOrCreatePin({ explicitPin, pinFile, resetPin } = {}) {
  if (explicitPin && String(explicitPin).trim()) {
    return String(explicitPin).trim().toUpperCase();
  }
  const target = pinFile || process.env.ORBITA_PIN_FILE || defaultPinPath();
  if (!resetPin) {
    try {
      const existing = fs.readFileSync(target, "utf8").trim().toUpperCase();
      if (/^[A-Z0-9]{4,16}$/.test(existing)) return existing;
    } catch {
      // not created yet
    }
  }
  const fresh = crypto.randomBytes(3).toString("hex").toUpperCase();
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, fresh + "\n", "utf8");
  } catch {
    // read-only environment fallback
  }
  return fresh;
}

function isLoopback(remoteAddress) {
  if (!remoteAddress) return false;
  return remoteAddress === "127.0.0.1" || remoteAddress === "::1" || remoteAddress === "::ffff:127.0.0.1";
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export async function startBridge(options = {}) {
  const port = Number(options.port ?? 2943);
  const host = options.host ?? "0.0.0.0";
  const grpcTarget = options.grpcTarget ?? "127.0.0.1:2942";
  const demoMode = Boolean(options.demo);
  const hz = Math.max(1, Math.min(20, Number(options.hz ?? 10)));
  const minIntervalMs = Math.floor(1000 / hz);
  const pin = loadOrCreatePin({ explicitPin: options.pin, pinFile: options.pinFile, resetPin: Boolean(options.resetPin) });
  const publicDir = options.publicDir || process.env.ORBITA_PUBLIC_DIR || path.join(__dirname, "public");
  const configPath = options.configPath || process.env.ORBITA_CONFIG_PATH || path.join(__dirname, "bridge.config.json");
  const quiet = Boolean(options.quiet);
  // Random per-run token that lets the tray launcher stop this bridge gracefully (never sent to LAN clients).
  const controlToken = options.controlToken
    ? String(options.controlToken)
    : process.env.ORBITA_CONTROL_TOKEN
      ? String(process.env.ORBITA_CONTROL_TOKEN)
      : null;
  let bridgeHandle = null;

  let lastPassDiscovery = discoverPassphrase({
    explicit: options.passphrase,
    configPath,
    scRoots: options.scRoots,
  });

  const getPassphrase = () => {
    // Re-check disk if we haven't found one yet or if auth failed (user might regenerate in-game)
    if (!lastPassDiscovery.passphrase || grpcState.status === "auth_error") {
      lastPassDiscovery = discoverPassphrase({
        explicit: options.passphrase,
        configPath,
        scRoots: options.scRoots,
      });
    }
    return lastPassDiscovery.passphrase;
  };

  const grpcState = {
    status: demoMode ? "demo" : "waiting_for_game",
    authError: null,
  };

  let latestFrame = null;
  let lastBroadcastAt = 0;
  let liveActionSet = new Set();
  let liveHoldableSet = new Set();

  const clients = new Set();

  function broadcast(payload) {
    const raw = JSON.stringify(payload);
    for (const ws of clients) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }

  function handleIncomingFrame(frame, force = false) {
    latestFrame = frame;
    const now = Date.now();
    if (!force && now - lastBroadcastAt < minIntervalMs) return;
    lastBroadcastAt = now;
    broadcast(frame);
  }

  let demoSim = null;
  let demoTimer = null;
  let grpcClient = null;

  if (demoMode) {
    demoSim = new Sc50DemoSimulator();
    for (const a of demoSim.listActions()) {
      liveActionSet.add(a.action_name);
      if (a.holdable) liveHoldableSet.add(a.action_name);
    }
    demoTimer = setInterval(() => {
      handleIncomingFrame(demoSim.nextFrame(), true);
    }, minIntervalMs);
  } else {
    grpcClient = new Sc50GrpcClient({
      target: grpcTarget,
      getPassphrase,
      onFrame: (frame) => handleIncomingFrame(frame, false),
      onStatus: ({ status, authError }) => {
        grpcState.status = status;
        grpcState.authError = authError;
        broadcast({ type: "bridgeStatus", mode: "sc50", gameStatus: status, authError });
      },
      onActions: (actions) => {
        liveActionSet = new Set(actions.map((a) => a.action_name));
        liveHoldableSet = new Set(actions.filter((a) => a.holdable).map((a) => a.action_name));
        broadcast({ type: "actions", count: actions.length, actions });
      },
    });
    grpcClient.start();
  }

  const server = http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = reqUrl.pathname;

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    if (pathname === "/health") {
      const actualPort = server.address()?.port || port;
      const lanIps = getLanIps();
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "orbita-sc50-bridge",
          version: BRIDGE_VERSION,
          mode: demoMode ? "demo" : "sc50",
          gameConnected: demoMode ? true : grpcState.status === "connected",
          gameStatus: grpcState.status,
          authError: grpcState.authError,
          passphraseSource: demoMode ? "demo" : lastPassDiscovery.source,
          hz,
          clients: clients.size,
          lanUrls: lanIps.map((ip) => `http://${ip}:${actualPort}`),
        }),
      );
      return;
    }

    // Pairing QR page — strictly localhost-only so LAN peers cannot read the session PIN
    if (pathname === "/connect") {
      if (!isLoopback(req.socket.remoteAddress)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Open http://127.0.0.1:" + port + "/connect on the host PC to view the pairing QR code.");
        return;
      }
      const actualPort = server.address()?.port || port;
      const primaryIp = getLanIps()[0];
      const pairUrl = `http://${primaryIp}:${actualPort}/?token=${encodeURIComponent(pin)}`;
      const qrSvg = await QRCode.toString(pairUrl, { type: "svg", margin: 2, width: 280 });
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:;",
      });
      res.end(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Orbita Bridge · Pairing</title>
<style>body{background:#090d14;color:#e6f0ff;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}
.card{background:#101826;border:1px solid #1f334d;border-radius:14px;padding:24px 28px;text-align:center;max-width:420px}
.qr{background:#fff;padding:12px;border-radius:10px;display:inline-block;margin:14px 0}
code{background:#090d14;border:1px solid #243b59;padding:4px 8px;border-radius:6px;color:#38d6f5;font-size:15px}
p{color:#9db2cc;font-size:14px;line-height:1.45}</style></head>
<body><div class="card">
<h2>ORBITA · SC 5.0 BRIDGE</h2>
<p>Отсканируй QR-код камерой телефона (в домашнем Wi-Fi):</p>
<div class="qr">${qrSvg}</div>
<p>Адрес: <code>${escapeHtml(primaryIp)}:${actualPort}</code></p>
<p>PIN: <code>${escapeHtml(pin)}</code></p>
<p>Режим: <b>${demoMode ? "DEMO" : "SC 5.0 LIVE"}</b> · Статус игры: <b>${escapeHtml(grpcState.status)}</b> · v${BRIDGE_VERSION}</p>
${process.env.ORBITA_UPDATE_NOTICE ? `<p><b>${escapeHtml(process.env.ORBITA_UPDATE_NOTICE)}</b></p>` : ""}
</div></body></html>`);
      return;
    }

    // Tray launcher status (QR window + tray tooltip) — strictly localhost-only, like /connect,
    // because it carries the session PIN. Never includes the Star Citizen passphrase.
    if (pathname === "/api/tray/status") {
      if (!isLoopback(req.socket.remoteAddress)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "localhost_only" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(trayStatus()));
      return;
    }

    if (pathname === "/api/tray/qr.png") {
      if (!isLoopback(req.socket.remoteAddress)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("localhost only");
        return;
      }
      const png = await QRCode.toBuffer(trayStatus().pairUrl, {
        type: "png",
        errorCorrectionLevel: "M",
        margin: 4,
        scale: 10,
        color: { dark: "#000000", light: "#ffffff" },
      });
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store", "Content-Length": png.length });
      res.end(req.method === "HEAD" ? undefined : png);
      return;
    }

    // Graceful shutdown requested by the tray launcher's "Выход" (localhost + per-run control token).
    if (pathname === "/api/tray/shutdown") {
      const headerToken = req.headers["x-orbita-control"];
      const token = typeof headerToken === "string" ? headerToken : "";
      if (!isLoopback(req.socket.remoteAddress) || !controlToken || !safeEqual(token, controlToken)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ ok: true }));
      setTimeout(() => {
        Promise.resolve(bridgeHandle?.close()).finally(() => process.exit(0));
      }, 50);
      return;
    }

    // Serve built Orbita web UI from public/
    if (fs.existsSync(publicDir)) {
      const safeRel = path.normalize(pathname === "/" ? "/index.html" : pathname).replace(/^(\.\.[/\\])+/, "");
      let filePath = path.join(publicDir, safeRel);
      if (!filePath.startsWith(path.resolve(publicDir))) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(publicDir, "index.html");
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || "application/octet-stream";
        res.writeHead(200, {
          "Content-Type": mime,
          "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600",
        });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Orbita Bridge running. Build UI into public/ or connect via WebSocket /ws?token=<PIN>.");
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (reqUrl.pathname !== "/ws" && reqUrl.pathname !== "/") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }
    const token = reqUrl.searchParams.get("token") || "";
    if (!safeEqual(token, pin)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws) => {
    clients.add(ws);
    // Per-client action rate limit: max 8 actions per 1000ms
    const actionTimestamps = [];

    ws.send(
      JSON.stringify({
        type: "bridgeStatus",
        mode: demoMode ? "demo" : "sc50",
        gameStatus: grpcState.status,
        authError: grpcState.authError,
        hz,
        version: BRIDGE_VERSION,
        updateNotice: process.env.ORBITA_UPDATE_NOTICE || undefined,
      }),
    );

    if (latestFrame) {
      ws.send(JSON.stringify(latestFrame));
    }

    ws.on("message", async (data) => {
      let msg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        ws.send(JSON.stringify({ type: "actionResult", ok: false, status: "BAD_JSON" }));
        return;
      }

      if (msg?.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
        return;
      }

      // v1.2.13: one key press per user tap (stream-deck style). Only whitelisted commands; the Go tray
      // resolves the player's key from actionmaps.xml and presses it only while Star Citizen is focused.
      if (msg?.type === "PressKey") {
        const command = String(msg.command || "");
        if (!KEY_COMMANDS.has(command)) {
          ws.send(JSON.stringify({ type: "keyResult", command, ok: false, status: "UNKNOWN_COMMAND" }));
          return;
        }
        const now = Date.now();
        while (actionTimestamps.length > 0 && now - actionTimestamps[0] > 1000) actionTimestamps.shift();
        if (actionTimestamps.length >= 8) {
          ws.send(JSON.stringify({ type: "keyResult", command, ok: false, status: "RATE_LIMITED" }));
          return;
        }
        actionTimestamps.push(now);
        if (!controlToken) {
          ws.send(JSON.stringify({ type: "keyResult", command, ok: false, status: "KEYS_UNAVAILABLE", message: "bridge runs without tray" }));
          return;
        }
        try {
          const resp = await fetch(`http://127.0.0.1:${port + 1}/press`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Orbita-Control": controlToken },
            body: JSON.stringify({ command }),
            signal: AbortSignal.timeout(3000),
          });
          const result = await resp.json();
          ws.send(JSON.stringify({ type: "keyResult", command, ...result }));
        } catch {
          ws.send(JSON.stringify({ type: "keyResult", command, ok: false, status: "KEYS_UNAVAILABLE", message: "tray key endpoint not reachable" }));
        }
        return;
      }

      if (msg?.type === "TriggerGameAction") {
        const now = Date.now();
        while (actionTimestamps.length > 0 && now - actionTimestamps[0] > 1000) {
          actionTimestamps.shift();
        }
        if (actionTimestamps.length >= 8) {
          ws.send(JSON.stringify({ type: "actionResult", action: msg.action, ok: false, status: "RATE_LIMITED", message: "Bridge rate limit" }));
          return;
        }
        actionTimestamps.push(now);

        const resolved = resolveSc50Action(msg.action, msg.holdMs, liveActionSet, liveHoldableSet);
        if (!resolved.ok) {
          ws.send(JSON.stringify({ type: "actionResult", action: String(msg.action || ""), ok: false, status: "REJECTED", message: resolved.error }));
          return;
        }

        const choice = chooseDirectionalAction(resolved.actionName, latestFrame?.vehicle, liveActionSet);
        const actionName = choice.action;

        if (demoMode && demoSim) {
          const result = demoSim.triggerAction(actionName, resolved.holdMs);
          ws.send(JSON.stringify({ type: "actionResult", action: actionName, ok: true, status: "OK", message: result.message }));
          handleIncomingFrame(demoSim.nextFrame(), true);
          return;
        }

        if (grpcClient) {
          let result = await grpcClient.triggerAction(actionName, resolved.holdMs);
          let sentAction = actionName;
          // Explicit command unknown to this game build: fall back to the native toggle once.
          if (!result.ok && choice.fallback && result.status === "UNKNOWN_ACTION") {
            result = await grpcClient.triggerAction(choice.fallback, resolved.holdMs);
            sentAction = choice.fallback;
          } else if (!result.ok && TRANSIENT_ACTION_ERRORS.has(result.status)) {
            // One retry for a transient transport error (first call after idle / reconnect).
            await new Promise((r) => setTimeout(r, 150));
            result = await grpcClient.triggerAction(actionName, resolved.holdMs);
          }
          ws.send(JSON.stringify({ type: "actionResult", action: sentAction, ...result }));
        }
      }
    });

    ws.on("close", () => {
      clients.delete(ws);
    });
  });

  // Retry briefly on EADDRINUSE: after a self-update restart the previous exe may still be closing.
  for (let attempt = 0; ; attempt++) {
    try {
      await new Promise((resolve, reject) => {
        const onErr = (err) => reject(err);
        server.once("error", onErr);
        server.listen(port, host, () => {
          server.off("error", onErr);
          resolve();
        });
      });
      break;
    } catch (err) {
      if (err && err.code === "EADDRINUSE" && attempt < 20) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      throw err;
    }
  }

  const actualPort = server.address().port;
  const lanIps = getLanIps();
  const primaryPairUrl = `http://${lanIps[0]}:${actualPort}/?token=${encodeURIComponent(pin)}`;

  function trayStatus() {
    const actualPort = server.address()?.port || port;
    const lanIps = getLanIps();
    const lanIp = lanIps[0];
    return {
      ok: true,
      service: "orbita-sc50-bridge",
      version: BRIDGE_VERSION,
      updateNotice: process.env.ORBITA_UPDATE_NOTICE || undefined,
      mode: demoMode ? "demo" : "sc50",
      modeLabel: demoMode ? "DEMO" : "LIVE",
      gameStatus: grpcState.status,
      gameConnected: demoMode ? true : grpcState.status === "connected",
      passphraseLoaded: demoMode ? true : Boolean(lastPassDiscovery.passphrase),
      hz,
      port: actualPort,
      lanIp,
      lanIps,
      address: `${lanIp}:${actualPort}`,
      pin,
      pairUrl: `http://${lanIp}:${actualPort}/?token=${encodeURIComponent(pin)}`,
      clients: clients.size,
      pid: process.pid,
    };
  }

  if (!quiet) {
    console.log("============================================================");
    console.log("  ORBITA · Star Citizen 5.0 Telemetry Bridge v" + BRIDGE_VERSION + "");
    console.log("============================================================");
    console.log(`  Mode       : ${demoMode ? "DEMO SIMULATOR" : `SC 5.0 LIVE gRPC (${grpcTarget})`}`);
    if (!demoMode) {
      console.log(`  Passphrase : ${lastPassDiscovery.passphrase ? `loaded from ${lastPassDiscovery.source}` : "NOT FOUND (set in SC Options > Comms or pass --passphrase)"}`);
    }
    console.log(`  Rate       : ${hz} Hz`);
    console.log(`  Session PIN: ${pin}`);
    console.log(`  Phone URL  : ${primaryPairUrl}`);
    console.log(`  PC QR Page : http://127.0.0.1:${actualPort}/connect`);
    console.log("============================================================");
    try {
      const asciiQr = await QRCode.toString(primaryPairUrl, { type: "terminal", small: true });
      console.log(asciiQr);
    } catch {
      // ignore terminal QR error
    }
  }

  bridgeHandle = {
    port: actualPort,
    pin,
    lanIps,
    pairUrl: primaryPairUrl,
    trayStatus,
    async close() {
      if (demoTimer) clearInterval(demoTimer);
      if (grpcClient) grpcClient.stop();
      for (const ws of clients) {
        try { ws.close(); } catch {}
      }
      await new Promise((resolve) => wss.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
  return bridgeHandle;
}

// CLI execution
const KEY_COMMANDS = new Set([
  "power_weapons",
  "power_engines",
  "power_shields",
  "power_reset",
  "power_weapons_dec",
  "power_engines_dec",
  "power_shields_dec",
  "cm_decoy",
  "cm_noise",
  "repair_all",
]);

const isMain = !globalThis.__ORBITA_SEA_ENTRY && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--demo") opts.demo = true;
    else if (a === "--port" && args[i + 1]) opts.port = Number(args[++i]);
    else if (a === "--hz" && args[i + 1]) opts.hz = Number(args[++i]);
    else if (a === "--pin" && args[i + 1]) opts.pin = args[++i];
    else if (a === "--reset-pin") opts.resetPin = true;
    else if (a === "--grpc-target" && args[i + 1]) opts.grpcTarget = args[++i];
    else if (a === "--passphrase" && args[i + 1]) opts.passphrase = args[++i];
    else if (a === "--sc-dir" && args[i + 1]) opts.scRoots = [args[++i]];
    else if (a === "--quiet" || a === "--tray") opts.quiet = true;
    else if (a === "--console") opts.quiet = false;
    else if (a === "--control-token" && args[i + 1]) opts.controlToken = args[++i];
  }
  startBridge(opts)
    .then((bridge) => {
      const stop = () => {
        Promise.resolve(bridge.close()).finally(() => process.exit(0));
      };
      process.on("SIGINT", stop);
      process.on("SIGTERM", stop);
      // When launched hidden by the tray app, exit if the launcher disappears (stdin pipe closes).
      if (process.env.ORBITA_TRAY_PARENT === "1") {
        process.stdin.on("end", stop);
        process.stdin.on("close", stop);
        process.stdin.on("error", stop);
        process.stdin.resume();
      }
    })
    .catch((err) => {
      console.error("Failed to start Orbita Bridge:", err.message);
      process.exit(1);
    });
}
