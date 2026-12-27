import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { applyPowerDistribution, masterModePower, POWER_DISTRIBUTION_ACTIONS } from "../shared/mfd";
import { resolveSc50Action } from "../shared/telemetry50";
import { createRequire } from "node:module";

const req = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const bridgeNorm = req("../orbita-bridge/telemetry-normalizer.mjs");
const flight = readFileSync(new URL("../client/src/pages/Flight.tsx", import.meta.url), "utf8");

function systemsBlock(): string {
  const start = flight.indexOf('{deckGroup === "systems" ? (');
  const end = flight.indexOf('{deckGroup === "luna" ? (');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return flight.slice(start, end);
}

describe("v1.2.12 Systems tab", () => {
  it("no autopilot / quantum jump duplicates in Systems", () => {
    const sys = systemsBlock();
    expect(sys).not.toContain("act-autopilot-systems");
    expect(sys).not.toContain("act-quantum-jump-systems");
    expect(sys).not.toContain("quantumJump");
    expect(sys).not.toContain("toggleCruise");
  });
  it("autopilot stays in SCM and NAV, quantum jump stays in NAV", () => {
    expect(flight).toContain('testId="act-autopilot-scm"');
    expect(flight).toContain('testId="act-autopilot-nav"');
    expect(flight).toContain('testId="act-quantum-jump"');
  });
  it("system rail toggles and hazard zone stay", () => {
    const sys = systemsBlock();
    for (const id of ["rail-toggle-shields", "rail-toggle-weapons", "rail-toggle-engines", "rail-toggle-coolers", "rail-toggle-radar", "rail-toggle-quantum", "act-power", "hazard-zone"]) {
      expect(sys).toContain(id);
    }
  });
  it("power distribution buttons are in Systems", () => {
    const sys = systemsBlock();
    for (const id of ["power-distribution", "pdist-weapons", "pdist-engines", "pdist-shields", "pdist-reset"]) {
      expect(sys).toContain(id);
    }
  });
  it("no invented auto-repair button", () => {
    expect(flight).not.toContain("repair_all");
  });
});

describe("v1.2.12 power distribution actions", () => {
  it("maps to the SC power triangle commands", () => {
    expect(POWER_DISTRIBUTION_ACTIONS).toEqual({
      weapons: "v_power_focus_weapons",
      engines: "v_power_focus_thrusters",
      shields: "v_power_focus_shields",
      reset: "v_power_reset_focus",
    });
  });
  it("bridge 1.2.11 whitelist rejects them unless the game lists them as triggerable", () => {
    for (const a of Object.values(POWER_DISTRIBUTION_ACTIONS)) {
      expect(resolveSc50Action(a).ok).toBe(false);
      expect(bridgeNorm.resolveSc50Action(a).ok).toBe(false);
      // If a future game build lists them in ListTriggerableActions, the bridge forwards them.
      expect(bridgeNorm.resolveSc50Action(a, undefined, new Set([a])).ok).toBe(true);
    }
  });
  it("demo preview moves one pip toward the chosen rail and reset balances the triangle", () => {
    const p0 = masterModePower("SCM");
    const w = applyPowerDistribution(p0, "weapons");
    expect(w.rails.weapons.pips).toBe(p0.rails.weapons.pips + 1);
    const sum = (p: typeof p0) => p.rails.weapons.pips + p.rails.engines.pips + p.rails.shields.pips;
    expect(sum(w)).toBe(sum(p0));
    const r = applyPowerDistribution(w, "reset");
    const vals = [r.rails.weapons.pips, r.rails.engines.pips, r.rails.shields.pips];
    expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
  });
});
