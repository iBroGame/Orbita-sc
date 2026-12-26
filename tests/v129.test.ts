import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { normalizeTelemetryFrame } from "../shared/telemetry50";
import {
  applyCmSample,
  cmDisplay,
  demoCmDisplay,
  EMPTY_CM_PEAK,
} from "../shared/countermeasures";
import { DEMO_PLACEHOLDER_VALUES, LIVE_DASH, markSeen, showNum } from "../shared/liveView";
import { INITIAL_MFD_SHIP } from "../shared/mfd";

const req = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const bridgeNorm = req("../orbita-bridge/telemetry-normalizer.mjs");

function frame(pods: Array<{ type: number | string; amount: number }>, name = "RSI_GALAXY") {
  return {
    header: { sequence: 1, game_time_unix_ms: 1 },
    game: { state: "GAME_STATE_IN_GAME", menu_open: false },
    vehicle: { state: { name: "RSI Galaxy", class_name: name } },
    weapons: { countermeasures: pods },
  };
}

const GALAXY_PODS = [
  { type: "COUNTERMEASURE_TYPE_DECOY", amount: 30 },
  { type: 1, amount: 20 },
  { type: "COUNTERMEASURE_TYPE_NOISE", amount: 12 },
  { type: 2, amount: 8 },
];

describe("v1.2.9 countermeasure counters", () => {
  it("bridge parser sums all pods of each type", () => {
    const pkt = bridgeNorm.normalizeTelemetryFrame(frame(GALAXY_PODS), "sc50");
    expect(pkt.vehicle.decoy).toBe(50);
    expect(pkt.vehicle.noise).toBe(20);
    expect(pkt.vehicle.weaponsSummary).toBeUndefined();
  });

  it("shared parser sums all pods of each type", () => {
    const pkt = normalizeTelemetryFrame(frame(GALAXY_PODS) as never);
    expect(pkt.vehicle?.decoy).toBe(50);
    expect(pkt.vehicle?.noise).toBe(20);
  });

  it("single pod still works and missing pods stay undefined", () => {
    const one = normalizeTelemetryFrame(frame([{ type: 1, amount: 24 }]) as never);
    expect(one.vehicle?.decoy).toBe(24);
    expect(one.vehicle?.noise).toBeUndefined();
    const none = bridgeNorm.normalizeTelemetryFrame(frame([]), "sc50");
    expect(none.vehicle.decoy).toBeUndefined();
  });

  it("peak max: full ship reads 50/50, after firing 46/50, never current > max", () => {
    let st = applyCmSample(EMPTY_CM_PEAK, { shipKey: "RSI_GALAXY", decoy: 50, noise: 20 });
    expect(cmDisplay(st.decoy, st.decoyPeak).text).toBe("50/50");
    expect(cmDisplay(st.noise, st.noisePeak).text).toBe("20/20");
    st = applyCmSample(st, { shipKey: "RSI_GALAXY", decoy: 46, noise: 19 });
    expect(cmDisplay(st.decoy, st.decoyPeak).text).toBe("46/50");
    expect(cmDisplay(st.noise, st.noisePeak).text).toBe("19/20");
    // Restock above the previous peak raises the max.
    st = applyCmSample(st, { shipKey: "RSI_GALAXY", decoy: 52 });
    const d = cmDisplay(st.decoy, st.decoyPeak);
    expect(d.text).toBe("52/52");
    expect(d.current!).toBeLessThanOrEqual(d.max!);
  });

  it("peak resets when the ship changes", () => {
    let st = applyCmSample(EMPTY_CM_PEAK, { shipKey: "RSI_GALAXY", decoy: 50, noise: 20 });
    st = applyCmSample(st, { shipKey: "RSI_GALAXY", decoy: 40 });
    st = applyCmSample(st, { shipKey: "DRAKE_GOLEM", decoy: 12, noise: 4 });
    expect(cmDisplay(st.decoy, st.decoyPeak).text).toBe("12/12");
    expect(cmDisplay(st.noise, st.noisePeak).text).toBe("4/4");
  });

  it("no live countermeasure telemetry shows a dash, not demo 48/8", () => {
    expect(cmDisplay(EMPTY_CM_PEAK.decoy, EMPTY_CM_PEAK.decoyPeak).text).toBe("—");
    expect(cmDisplay(null, null).text).toBe("—");
  });

  it("warn threshold is relative (<= 25% of observed max)", () => {
    expect(cmDisplay(13, 50).warn).toBe(false);
    expect(cmDisplay(12, 50).warn).toBe(true);
    expect(cmDisplay(2, 20).warn).toBe(true);
    expect(cmDisplay(6, 20).warn).toBe(false);
  });

  it("demo display never shows current > max", () => {
    expect(demoCmDisplay(32, 48).text).toBe("32/48");
    expect(demoCmDisplay(60, 48).text).toBe("48/48");
    expect(INITIAL_MFD_SHIP.decoy).toBeLessThanOrEqual(INITIAL_MFD_SHIP.decoyMax);
    expect(INITIAL_MFD_SHIP.noise).toBeLessThanOrEqual(INITIAL_MFD_SHIP.noiseMax);
  });
});

describe("v1.2.9 live mode has no demo placeholders", () => {
  it("live initial view shows dashes for every telemetry field", () => {
    const seen = markSeen({}, []);
    const shown = [
      showNum(true, seen, "balance", "2 485 600"),
      showNum(true, seen, "hp", 100, "%"),
      showNum(true, seen, "water", 82, "%"),
      showNum(true, seen, "food", 76, "%"),
      showNum(true, seen, "clientFps", 78),
      showNum(true, seen, "hullPct", INITIAL_MFD_SHIP.hullPct, "%"),
      showNum(true, seen, "hydroFuelPct", INITIAL_MFD_SHIP.hydroFuelPct, "%"),
      cmDisplay(null, null).text,
    ];
    for (const v of shown) expect(v).toBe(LIVE_DASH);
    for (const demo of DEMO_PLACEHOLDER_VALUES) expect(shown.join(" ")).not.toContain(demo);
    // Demo mode keeps its own values.
    expect(showNum(false, seen, "hp", 100, "%")).toBe("100%");
  });

  it("Flight source no longer renders demo countermeasure maxima or session profit", () => {
    const src = readFileSync(new URL("../client/src/pages/Flight.tsx", import.meta.url), "utf8");
    expect(src).not.toContain("ship.decoyMax}");
    expect(src).not.toContain("actor.sessionProfit");
    expect(src).not.toContain("ship.decoy <= 4");
    expect(src).not.toContain("ship.noise <= 1");
  });
});

describe("v1.2.9 ATC tile is takeoff / landing", () => {
  it("labels and same ATC action", () => {
    const src = readFileSync(new URL("../client/src/pages/Flight.tsx", import.meta.url), "utf8");
    expect(src).toContain('atc: "Взлёт / посадка"');
    expect(src).toContain('atc: "Takeoff / landing"');
    expect(src).not.toContain("Запрос посадки");
    expect(src).toContain('testId="act-atc" onClick={requestAtc}');
    expect(src).toContain('trigger("v_atc_request")');
    expect(src).toContain("L.atcTakeoff");
    expect(src).toContain("L.atcLanding");
    expect(src).toContain("L.atcSent");
  });
});
