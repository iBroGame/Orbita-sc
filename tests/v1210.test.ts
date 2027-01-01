import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { normalizeTelemetryFrame } from "../shared/telemetry50";
import {
  contractTimeLeftSec,
  formatDistance,
  formatEta,
  missileWarningActive,
  pickCockpitAlert,
  quantumProgressVisible,
} from "../shared/flightAlerts";
import { Sc50DemoSimulator } from "../bridge/orbita-bridge/demo-sim.mjs";

const req = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const bridgeNorm = req("../orbita-bridge/telemetry-normalizer.mjs");

describe("v1.2.10 alerts", () => {
  it("missile annunciator states", () => {
    expect(missileWarningActive("MAJOR_FLASHING")).toBe(true);
    expect(missileWarningActive("MINOR_ON")).toBe(true);
    expect(missileWarningActive("NOMINAL")).toBe(false);
    expect(missileWarningActive(undefined)).toBe(false);
  });
  it("priority missile > fuel > door, unknown values never alert", () => {
    expect(pickCockpitAlert({ missile: "MAJOR_ON", hydroFuelPct: 5, doorsOpen: true, speedMs: 100 })).toBe("missile");
    expect(pickCockpitAlert({ hydroFuelPct: 15, doorsOpen: true, speedMs: 100 })).toBe("fuel");
    expect(pickCockpitAlert({ qtFuelPct: 10 })).toBe("fuel");
    // Aggregate doorsOpen counts interior doors: never a door alert by itself.
    expect(pickCockpitAlert({ hydroFuelPct: 80, doorsOpen: true, speedMs: 40 })).toBe(null);
    expect(pickCockpitAlert({ hydroFuelPct: 80, doorsOpen: true, exteriorDoorsOpen: true, speedMs: 40 }, true)).toBe("door");
    expect(pickCockpitAlert({ exteriorDoorsOpen: true, speedMs: 2 }, true)).toBe(null);
    expect(pickCockpitAlert({ doorsOpen: true, speedMs: null })).toBe(null);
    expect(pickCockpitAlert({})).toBe(null);
  });
});

describe("v1.2.10 contract objectives", () => {
  const details = {
    title: "Bounty",
    current_objective: { text: "Destroy hostile targets" },
    objectives_completed: 1,
    objectives_total: 3,
    ends_at_unix_ms: 1_800_000_600_000,
  };
  it("bridge tracker passes objective, counts and expiry, keeps them across revisions", () => {
    const tr = bridgeNorm.createContractTracker();
    const a = tr.update({ tracked_contract: { revision: 1, details } });
    expect(a).toMatchObject({ tracked: true, objective: "Destroy hostile targets", objectivesDone: 1, objectivesTotal: 3, endsAtMs: 1_800_000_600_000 });
    const b = tr.update({ tracked_contract: { revision: 1 } });
    expect(b.objectivesTotal).toBe(3);
    expect(tr.update({})).toEqual({ tracked: false, title: "" });
  });
  it("shared parser passes objective fields", () => {
    const pkt = normalizeTelemetryFrame({ actor: { state: { tracked_contract: { revision: 1, details } } } } as never);
    expect(pkt.actor?.contractObjective).toBe("Destroy hostile targets");
    expect(pkt.actor?.contractObjectivesDone).toBe(1);
    expect(pkt.actor?.contractObjectivesTotal).toBe(3);
    expect(pkt.actor?.contractEndsAtMs).toBe(1_800_000_600_000);
  });
  it("no expiry -> no timer", () => {
    expect(contractTimeLeftSec(undefined, Date.now())).toBe(null);
    expect(contractTimeLeftSec(1_000_000, 900_000)).toBe(100);
    expect(contractTimeLeftSec(1_000_000, 1_100_000)).toBe(null);
    expect(formatEta(125)).toBe("2:05");
  });
});

describe("v1.2.10 quantum progress", () => {
  const frame = (qt: Record<string, unknown>) => ({
    vehicle: { state: { name: "RSI Galaxy", quantum_travel: qt } },
  });
  it("both parsers pass remaining_distance_m", () => {
    const qt = { state: "QUANTUM_TRAVEL_STATE_TRAVELING", spool_ratio: 1, calibration_ratio: 1, remaining_distance_m: 32.4e9, eta_seconds: 162 };
    const b = bridgeNorm.normalizeTelemetryFrame(frame(qt), "sc50");
    expect(b.vehicle.quantumRemainingM).toBe(32.4e9);
    expect(b.vehicle.quantumState).toBe("TRAVELING");
    const s = normalizeTelemetryFrame(frame(qt) as never);
    expect(s.vehicle?.quantumRemainingM).toBe(32.4e9);
    const none = bridgeNorm.normalizeTelemetryFrame(frame({ state: "QUANTUM_TRAVEL_STATE_IDLE" }), "sc50");
    expect(none.vehicle.quantumRemainingM).toBeUndefined();
  });
  it("visible only while aligning or travelling", () => {
    expect(quantumProgressVisible("ALIGNING")).toBe(true);
    expect(quantumProgressVisible("TRAVELING")).toBe(true);
    expect(quantumProgressVisible("COOLDOWN")).toBe(false);
    expect(quantumProgressVisible("IDLE")).toBe(false);
    expect(quantumProgressVisible(undefined)).toBe(false);
  });
  it("distance formatting m / km / Mm / Gm", () => {
    expect(formatDistance(450)).toBe("450 m");
    expect(formatDistance(12_340)).toBe("12.3 km");
    expect(formatDistance(456_000)).toBe("456 km");
    expect(formatDistance(32.4e9)).toBe("32.40 Gm");
    expect(formatDistance(32.4e6)).toBe("32.4 Mm");
    expect(formatDistance(1.23e9)).toBe("1.23 Gm");
    expect(formatDistance(undefined)).toBe("—");
  });
});

describe("v1.2.10 demo simulator", () => {
  it("demo shows a missile warning and a quantum trip with distance", () => {
    const sim = new Sc50DemoSimulator();
    let missile = false;
    let travel = false;
    let align = false;
    for (let i = 0; i < 600; i++) {
      const p = sim.nextFrame();
      if (p.vehicle?.annunciators?.misl) missile = true;
      if (p.vehicle?.quantumState === "TRAVELING" && typeof p.vehicle?.quantumRemainingM === "number") travel = true;
      if (p.vehicle?.quantumState === "ALIGNING") align = true;
    }
    expect(missile).toBe(true);
    expect(align).toBe(true);
    expect(travel).toBe(true);
  });
  it("demo contract carries objectives", () => {
    const sim = new Sc50DemoSimulator();
    const p = sim.nextFrame();
    expect(p.actor?.contractObjectivesTotal).toBe(3);
    expect(p.actor?.contractObjective).toBe("Destroy hostile targets");
  });
});
