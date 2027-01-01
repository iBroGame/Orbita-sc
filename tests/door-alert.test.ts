import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { normalizeTelemetryFrame, readExteriorDoorsOpen } from "../shared/telemetry50";
import {
  DOOR_ALERT_DEBOUNCE_MS,
  DOOR_ALERT_EVENT_GAP_MS,
  EMPTY_DOOR_ALERT,
  doorAlertCondition,
  doorAlertVisible,
  pickCockpitAlert,
  stepDoorAlert,
  takeDoorAnnouncement,
  type DoorAlertState,
} from "../shared/flightAlerts";

const req = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const bridgeNorm = req("../orbita-bridge/telemetry-normalizer.mjs");

function frame(open: unknown, speed = 120) {
  return {
    header: { sequence: 1, game_time_unix_ms: 1 },
    game: { state: "GAME_STATE_PLAYING" },
    vehicle: {
      state: {
        name: "Drake Cutlass Black",
        doors: { open_state: open, lock_state: "DOOR_LOCK_STATE_UNLOCKED" },
        flight: { instruments: { speed, hydrogen_fuel: 0.8, quantum_fuel: 0.8 } },
      },
    },
  };
}

describe("door alert: aggregate doors.open_state counts interior doors", () => {
  it("enum mapping matches the proto: 1/OPENED = open, 2/CLOSED = closed, 0 = unknown", () => {
    for (const norm of [normalizeTelemetryFrame, bridgeNorm.normalizeTelemetryFrame]) {
      expect(norm(frame("DOOR_OPEN_STATE_OPENED"), "sc50").vehicle?.doorsOpen).toBe(true);
      expect(norm(frame(1), "sc50").vehicle?.doorsOpen).toBe(true);
      expect(norm(frame("DOOR_OPEN_STATE_CLOSED"), "sc50").vehicle?.doorsOpen).toBe(false);
      expect(norm(frame(2), "sc50").vehicle?.doorsOpen).toBe(false);
      expect(norm(frame("DOOR_OPEN_STATE_UNSPECIFIED"), "sc50").vehicle?.doorsOpen).toBeUndefined();
      expect(norm(frame(0), "sc50").vehicle?.doorsOpen).toBeUndefined();
    }
  });

  it("aggregate OPENED (interior door open, exterior closed) raises no door alert", () => {
    const v = bridgeNorm.normalizeTelemetryFrame(frame("DOOR_OPEN_STATE_OPENED"), "sc50").vehicle;
    expect(v.doorsOpen).toBe(true); // tile still shows the aggregate
    expect(v.exteriorDoorsOpen).toBeUndefined(); // no exterior-only field in SC 5.0
    expect(doorAlertCondition({ exteriorDoorsOpen: v.exteriorDoorsOpen ?? null, speedMs: v.speedMs })).toBe(false);
    expect(pickCockpitAlert({ doorsOpen: v.doorsOpen, speedMs: v.speedMs }, true)).toBe(null);
  });

  it("exterior field, if a future schema adds one, is read with the same enum", () => {
    expect(readExteriorDoorsOpen({ open_state: 1, exterior_open_state: 2 })).toBe(false);
    expect(readExteriorDoorsOpen({ open_state: 2, exterior_open_state: "DOOR_OPEN_STATE_OPENED" })).toBe(true);
    expect(readExteriorDoorsOpen({ exterior: { open_state: 1 } })).toBe(true);
    expect(readExteriorDoorsOpen({ open_state: 1, lock_state: 1 })).toBeUndefined();
    expect(bridgeNorm.readExteriorDoorsOpen({ exterior_open_state: 2 })).toBe(false);
  });

  it("unknown exterior or unknown speed never alerts", () => {
    expect(doorAlertCondition({ exteriorDoorsOpen: null, speedMs: 100 })).toBe(false);
    expect(doorAlertCondition({ exteriorDoorsOpen: undefined, speedMs: 100 })).toBe(false);
    expect(doorAlertCondition({ exteriorDoorsOpen: false, speedMs: 100 })).toBe(false);
    expect(doorAlertCondition({ exteriorDoorsOpen: true, speedMs: null })).toBe(false);
    expect(doorAlertCondition({ exteriorDoorsOpen: true, speedMs: 3 })).toBe(false);
    expect(doorAlertCondition({ exteriorDoorsOpen: true, speedMs: -40 })).toBe(true);
  });

  it("missile and fuel keep priority over a ready door alert", () => {
    const door = { exteriorDoorsOpen: true, speedMs: 50 };
    expect(pickCockpitAlert(door, true)).toBe("door");
    expect(pickCockpitAlert(door, false)).toBe(null);
    expect(pickCockpitAlert({ ...door, hydroFuelPct: 10 }, true)).toBe("fuel");
    expect(pickCockpitAlert({ ...door, missile: "MINOR_ON" }, true)).toBe("missile");
  });
});

describe("door alert debounce and say-once", () => {
  function run(samples: Array<[number, boolean]>) {
    let s: DoorAlertState = EMPTY_DOOR_ALERT;
    const out: Array<{ t: number; visible: boolean; announce: boolean }> = [];
    for (const [t, cond] of samples) {
      s = stepDoorAlert(s, cond, t);
      const visible = doorAlertVisible(s, cond, t);
      const taken = takeDoorAnnouncement(s, visible);
      s = taken.state;
      out.push({ t, visible, announce: taken.announce });
    }
    return out;
  }

  it("shows only after the condition holds >= 3 s", () => {
    const out = run([[0, true], [1000, true], [2999, true], [3000, true], [4000, true]]);
    expect(out.map((o) => o.visible)).toEqual([false, false, false, true, true]);
    expect(DOOR_ALERT_DEBOUNCE_MS).toBe(3000);
  });

  it("a short blip under 3 s never shows", () => {
    const out = run([[0, true], [1500, true], [2000, false], [5000, false]]);
    expect(out.some((o) => o.visible)).toBe(false);
    expect(out.some((o) => o.announce)).toBe(false);
  });

  it("announces at most once per open event, again only after a new event", () => {
    const out = run([
      [0, true], [3000, true], [4000, true], [9000, true],
      [10000, false], [10000 + DOOR_ALERT_EVENT_GAP_MS, false],
      [20000, true], [23000, true], [24000, true],
    ]);
    expect(out.filter((o) => o.announce).map((o) => o.t)).toEqual([3000, 23000]);
  });

  it("a brief telemetry gap does not start a new event or re-announce", () => {
    const out = run([[0, true], [3000, true], [3500, false], [4000, true], [5000, true], [6000, false], [6500, true], [7000, true]]);
    expect(out.filter((o) => o.announce).length).toBe(1);
    expect(out.find((o) => o.t === 4000)?.visible).toBe(true);
  });
});
