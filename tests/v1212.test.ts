import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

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
  it("v1.2.13: dead API power-distribution buttons removed from Systems", () => {
    const sys = systemsBlock();
    for (const id of ["pdist-weapons", "pdist-engines", "pdist-shields", "pdist-reset"]) expect(sys).not.toContain(id);
  });
  it("v1.2.13: repair is a key press of the player's binding, not an invented API action", () => {
    expect(flight).not.toContain('trigger("repair_all")');
    // v1.2.14: repair button hidden from UI until CIG exposes the binding in SC menu (bridge keeps repair_all).
    expect(flight).not.toContain('data-testid="pkey-repair"');
  });
});

