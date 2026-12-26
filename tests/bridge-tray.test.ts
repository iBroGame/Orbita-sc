import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { startBridge } from "../bridge/orbita-bridge/server.mjs";

const bridgeDir = path.resolve(__dirname, "../bridge/orbita-bridge");

function lanIp(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const addr of list || []) {
      if (addr.family === "IPv4" && !addr.internal) return addr.address;
    }
  }
  return null;
}

describe("Orbita Bridge tray endpoints (localhost-only)", () => {
  it("serves status + PNG QR to localhost and never leaks the passphrase", async () => {
    const bridge = await startBridge({ port: 0, demo: true, quiet: true, pin: "70CBA6", controlToken: "ctl-secret" });
    try {
      const base = "http://127.0.0.1:" + bridge.port;
      const res = await fetch(base + "/api/tray/status");
      expect(res.status).toBe(200);
      const s = await res.json();
      expect(s.service).toBe("orbita-sc50-bridge");
      expect(s.modeLabel).toBe("DEMO");
      expect(s.pin).toBe("70CBA6");
      expect(s.pairUrl).toContain("token=70CBA6");
      expect(s.port).toBe(bridge.port);
      expect(JSON.stringify(s).toLowerCase()).not.toContain("passphrase\":\"");

      const qr = await fetch(base + "/api/tray/qr.png");
      expect(qr.status).toBe(200);
      expect(qr.headers.get("content-type")).toBe("image/png");
      const buf = Buffer.from(await qr.arrayBuffer());
      expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      // PNG IHDR width: crisp, large QR (>= 200 px)
      expect(buf.readUInt32BE(16)).toBeGreaterThanOrEqual(200);

      // Existing pairing endpoints keep working
      expect((await fetch(base + "/health")).status).toBe(200);
      expect((await fetch(base + "/connect")).status).toBe(200);
    } finally {
      await bridge.close();
    }
  });

  it("refuses tray status / QR from non-loopback LAN peers", async () => {
    const ip = lanIp();
    if (!ip) return;
    const bridge = await startBridge({ port: 0, demo: true, quiet: true });
    try {
      for (const p of ["/api/tray/status", "/api/tray/qr.png"]) {
        const res = await fetch("http://" + ip + ":" + bridge.port + p);
        expect(res.status).toBe(403);
      }
    } finally {
      await bridge.close();
    }
  });

  it("shutdown requires the per-run control token and only works from localhost", async () => {
    const bridge = await startBridge({ port: 0, demo: true, quiet: true, controlToken: "ctl-secret" });
    const base = "http://127.0.0.1:" + bridge.port;
    try {
      expect((await fetch(base + "/api/tray/shutdown")).status).toBe(403);
      expect((await fetch(base + "/api/tray/shutdown", { headers: { "x-orbita-control": "wrong" } })).status).toBe(403);
      expect((await fetch(base + "/health")).status).toBe(200);
    } finally {
      await bridge.close();
    }
  });

  it("CLI bridge started by the tray exits when the tray closes its stdin pipe", async () => {
    const port = await new Promise<number>((resolve) => {
      const srv = net.createServer().listen(0, "127.0.0.1", () => {
        const p = (srv.address() as net.AddressInfo).port;
        srv.close(() => resolve(p));
      });
    });
    const child: ChildProcess = spawn(process.execPath, ["server.mjs", "--demo", "--quiet", "--port", String(port)], {
      cwd: bridgeDir,
      env: { ...process.env, ORBITA_TRAY_PARENT: "1", ORBITA_CONTROL_TOKEN: "tok123" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    try {
      let ok = false;
      for (let i = 0; i < 50 && !ok; i++) {
        await new Promise((r) => setTimeout(r, 100));
        try {
          ok = (await fetch("http://127.0.0.1:" + port + "/api/tray/status")).status === 200;
        } catch {}
      }
      expect(ok).toBe(true);
      const exited = new Promise<number | null>((resolve) => child.once("exit", (code) => resolve(code)));
      const bad = await fetch("http://127.0.0.1:" + port + "/api/tray/shutdown", { headers: { "x-orbita-control": "nope" } });
      expect(bad.status).toBe(403);
      child.stdin!.end();
      const code = await Promise.race([exited, new Promise<"timeout">((r) => setTimeout(() => r("timeout"), 5000))]);
      expect(code).toBe(0);
    } finally {
      if (child.exitCode === null) child.kill();
    }
  });
});

describe("Windows tray package launchers", () => {
  it("legacy .bat launchers start the GUI exe without leaving a console open", () => {
    for (const f of ["START_ORBITA_BRIDGE.bat", "START_ORBITA_DEMO.bat"]) {
      const txt = fs.readFileSync(path.join(bridgeDir, f), "utf8");
      expect(txt).toContain("OrbitaBridge.exe");
      expect(txt.toLowerCase()).not.toMatch(/\n\s*node server\.mjs/);
      expect(txt.toLowerCase()).not.toMatch(/\npause/);
    }
  });
});
