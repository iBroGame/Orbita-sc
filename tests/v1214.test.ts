import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shouldShowWifiHint, isPrivateLanHost, LUNA_VOICE_KEYS, lunaClipUrl } from "../shared/mfd";
import { BRIDGE_VERSION, selectLanIps, loadOrCreatePin } from "../bridge/orbita-bridge/server.mjs";

const flight = fs.readFileSync(new URL("../client/src/pages/Flight.tsx", import.meta.url), "utf8");
const seaEntry = fs.readFileSync(new URL("../bridge/orbita-bridge/sea-entry.mjs", import.meta.url), "utf8");

function shipBlock(): string {
  const start = flight.indexOf('{deckGroup === "ship" ? (');
  const end = flight.indexOf('{deckGroup === "systems" ? (');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return flight.slice(start, end);
}

function systemsBlock(): string {
  const start = flight.indexOf('{deckGroup === "systems" ? (');
  const end = flight.indexOf('{deckGroup === "luna" ? (');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return flight.slice(start, end);
}

describe("v1.2.14 Ship tab deduplication & shared Autopilot", () => {
  it("removes autopilot, quantum and ping duplicates from Ship tab", () => {
    const ship = shipBlock();
    expect(ship).not.toContain("act-autopilot-ship");
    expect(ship).not.toContain("act-quantum");
    expect(ship).not.toContain("act-ping");
    for (const id of ["act-gear", "act-doors", "act-lights", "act-exterior-lock", "act-atc", "act-vtol", "act-mobiglas"]) {
      expect(ship).toContain(`testId="${id}"`);
    }
  });

  it("keeps Autopilot in SCM and NAV driven by a single shared state", () => {
    expect(flight).toContain('state={autopilotState} on={autopilotOn} testId="act-autopilot-scm"');
    expect(flight).toContain('state={autopilotState} on={autopilotOn} testId="act-autopilot-nav"');
    expect(flight).toContain("setLiveSeen((prev) => (prev.cruiseOn ? prev : { ...prev, cruiseOn: true }))");
  });
});

describe("v1.2.14 Systems tab vertical spring-loaded power toggles", () => {
  it("renders 3 vertical momentary toggles + reset button without input[type=range]", () => {
    const sys = systemsBlock();
    expect(sys).toContain('testId="ptoggle-weapons"');
    expect(sys).toContain('testId="ptoggle-engines"');
    expect(sys).toContain('testId="ptoggle-shields"');
    expect(sys).toContain('data-testid="pkey-reset"');
    expect(sys).not.toContain('type="range"');
    expect(flight).toContain('data-pos={pos}');
  });

  it("hides Repair button from MFD UI", () => {
    expect(flight).not.toContain('data-testid="pkey-repair"');
  });
});

describe("v1.2.14 Missile countermeasure overlay & terminology", () => {
  it("renders big red missile overlay with ЛОВУШКИ and ПОМЕХИ (not диполи)", () => {
    expect(flight).toContain('data-testid="missile-cm-overlay"');
    expect(flight).toContain('data-testid="missile-btn-decoy"');
    expect(flight).toContain('data-testid="missile-btn-noise"');
    expect(flight).toContain('missileBtnDecoy: "ЛОВУШКИ"');
    expect(flight).toContain('missileBtnNoise: "ПОМЕХИ"');
    expect(flight.toLowerCase()).not.toContain("дипол");
  });
});

describe("v1.2.14 Offline Luna voice pack", () => {
  it("has all 43 RU and EN MP3 files present and non-empty", () => {
    expect(LUNA_VOICE_KEYS.length).toBe(43);
    expect(LUNA_VOICE_KEYS).toContain("ship_destroyed");
    expect(LUNA_VOICE_KEYS).toContain("missile_incoming");
    expect(LUNA_VOICE_KEYS).toContain("cm_decoy");
    expect(lunaClipUrl("ru", "voice_on")).toBe("./audio/luna/ru/voice_on.mp3");
    expect(lunaClipUrl("en", "voice_on")).toBe("./audio/luna/en/voice_on.mp3");
    const root = new URL("../client/public/audio/luna/", import.meta.url);
    for (const lang of ["ru", "en"]) {
      for (const key of LUNA_VOICE_KEYS) {
        const p = new URL(`${lang}/${key}.mp3`, root);
        const st = fs.statSync(p);
        expect(st.size, `${lang}/${key}.mp3`).toBeGreaterThan(1000);
      }
    }
  });
});

describe("v1.2.14 Wi-Fi hint logic", () => {
  it("detects private LAN hosts and shows Wi-Fi hint on cellular or failed LAN connect", () => {
    expect(isPrivateLanHost("192.168.1.42:2943")).toBe(true);
    expect(isPrivateLanHost("10.0.0.5:2943")).toBe(true);
    expect(isPrivateLanHost("172.16.4.1:2943")).toBe(true);
    expect(isPrivateLanHost("example.com:2943")).toBe(false);

    expect(shouldShowWifiHint({ mode: "demo", status: "demo", wsUrl: "192.168.1.5:2943", connectionType: "cellular", failedAttempts: 2 })).toBe(false);
    expect(shouldShowWifiHint({ mode: "bridge", status: "connected", wsUrl: "192.168.1.5:2943", connectionType: "cellular", failedAttempts: 2 })).toBe(false);
    expect(shouldShowWifiHint({ mode: "bridge", status: "disconnected", wsUrl: "192.168.1.5:2943", connectionType: "cellular", failedAttempts: 0 })).toBe(true);
    expect(shouldShowWifiHint({ mode: "bridge", status: "disconnected", wsUrl: "192.168.1.5:2943", connectionType: "wifi", failedAttempts: 1 })).toBe(true);
    expect(shouldShowWifiHint({ mode: "bridge", status: "connecting", wsUrl: "192.168.1.5:2943", connectionType: "wifi", failedAttempts: 0 })).toBe(false);
  });
});

describe("v1.2.14 Bridge persistent PIN & smart LAN IP selection", () => {
  it("bumps bridge version to 1.2.14", () => {
    expect(BRIDGE_VERSION).toBe("1.2.14");
    expect(seaEntry).toContain('BRIDGE_VERSION = "1.2.14"');
  });

  it("prioritizes real 192.168.x.x Wi-Fi/Ethernet over WSL/Docker/Tailscale/WireGuard/Radmin", () => {
    const ips = selectLanIps({
      "vEthernet (WSL)": [{ address: "172.24.16.1", family: "IPv4", internal: false }],
      "Tailscale": [{ address: "100.88.12.4", family: "IPv4", internal: false }],
      "Radmin VPN": [{ address: "26.14.88.9", family: "IPv4", internal: false }],
      "WireGuard Tunnel": [{ address: "10.7.0.2", family: "IPv4", internal: false }],
      "DockerNAT": [{ address: "192.168.65.1", family: "IPv4", internal: false }],
      "Ethernet": [{ address: "192.168.1.55", family: "IPv4", internal: false }],
      "Loopback": [{ address: "127.0.0.1", family: "IPv4", internal: true }],
    });
    expect(ips[0]).toBe("192.168.1.55");
    expect(ips.indexOf("192.168.1.55")).toBeLessThan(ips.indexOf("192.168.65.1"));
    expect(ips.indexOf("192.168.1.55")).toBeLessThan(ips.indexOf("100.88.12.4"));
  });

  it("persists PIN across restarts and supports --reset-pin", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbita-pin-"));
    const pinFile = path.join(tmpDir, "pin.txt");
    try {
      const p1 = loadOrCreatePin({ pinFile });
      expect(p1).toMatch(/^[A-F0-9]{6}$/);
      const p2 = loadOrCreatePin({ pinFile });
      expect(p2).toBe(p1);
      expect(loadOrCreatePin({ explicitPin: "CUSTOM", pinFile })).toBe("CUSTOM");
      expect(loadOrCreatePin({ pinFile })).toBe(p1);
      const p3 = loadOrCreatePin({ pinFile, resetPin: true });
      expect(p3).toMatch(/^[A-F0-9]{6}$/);
      expect(loadOrCreatePin({ pinFile })).toBe(p3);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
