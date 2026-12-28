import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { keyResultText } from "../shared/mfd";

const mining = readFileSync(new URL("../client/src/components/MiningControlDeck.tsx", import.meta.url), "utf8");
const flight = readFileSync(new URL("../client/src/pages/Flight.tsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../bridge/orbita-bridge/server.mjs", import.meta.url), "utf8");

describe("v1.2.13 scan <-> mining toggle", () => {
  it("sends scan mode when in mining, mining mode otherwise", () => {
    expect(mining).toContain('miningActive ? "v_set_scan_mode" : "v_set_mining_mode"');
    expect(mining).toContain("onClick={toggleMiningScan}");
    expect(mining).toContain('liveOperatorMode === "MINING"');
  });
});

describe("v1.2.13 key presses", () => {
  it("systems tab has key-based power distribution and on/off toggles stay", () => {
    for (const id of ["pkey-weapons", "pkey-engines", "pkey-shields", "pkey-reset", "rail-toggle-shields", "rail-toggle-engines"]) {
      expect(flight).toContain(id);
    }
    // v1.2.14: repair button hidden from UI; bridge keeps repair_all whitelisted.
    expect(server).toContain('"repair_all"');
  });
  it("bridge accepts only whitelisted key commands", () => {
    expect(server).toContain('msg?.type === "PressKey"');
    expect(server).toContain("KEY_COMMANDS.has(command)");
  });
  it("explains missing repair binding", () => {
    expect(keyResultText("repair_all", "NOT_BOUND", "ru")).toContain("Repair All");
  });
});
