import { describe, expect, it } from "vitest";
import {
  MODE_SLIDER_MIN_DRAG_PX,
  MODE_SLIDER_THRESHOLD,
  masterModeCommand,
  resolveModeSliderRelease,
} from "../shared/mfd";
import { resolveSc50Action } from "../shared/telemetry50";
import { normalizeTelemetryFrame } from "../shared/telemetry50";
// @ts-expect-error bridge mirror is plain JS
import { resolveSc50Action as resolveBridgeAction } from "../bridge/orbita-bridge/telemetry-normalizer.mjs";
// @ts-expect-error bridge demo simulator is plain JS
import { Sc50DemoSimulator } from "../bridge/orbita-bridge/demo-sim.mjs";

describe("SCM <-> NAV drag toggle", () => {
  it("ignores a plain tap", () => {
    expect(resolveModeSliderRelease("SCM", 1, false)).toBe("SCM");
    expect(resolveModeSliderRelease("NAV", 0, false)).toBe("NAV");
  });

  it("switches only after the thumb crosses the drag threshold", () => {
    expect(MODE_SLIDER_THRESHOLD).toBeGreaterThanOrEqual(0.55);
    expect(MODE_SLIDER_THRESHOLD).toBeLessThanOrEqual(0.65);
    expect(MODE_SLIDER_MIN_DRAG_PX).toBeGreaterThan(0);
    expect(resolveModeSliderRelease("SCM", 0.59, true)).toBe("SCM");
    expect(resolveModeSliderRelease("SCM", 0.6, true)).toBe("NAV");
    expect(resolveModeSliderRelease("NAV", 0.41, true)).toBe("NAV");
    expect(resolveModeSliderRelease("NAV", 0.4, true)).toBe("SCM");
  });

  it("maps each mode to the direct SC 5.0 set action", () => {
    expect(masterModeCommand("NAV")).toBe("MASTER_MODE_NAV");
    expect(masterModeCommand("SCM")).toBe("MASTER_MODE_SCM");
    expect(resolveSc50Action("MASTER_MODE_NAV")).toEqual({ ok: true, actionName: "v_master_mode_set_nav", holdMs: undefined });
    expect(resolveSc50Action("MASTER_MODE_SCM")).toEqual({ ok: true, actionName: "v_master_mode_set_scm", holdMs: undefined });
  });
});

describe("autopilot and quantum jump commands", () => {
  it("resolves cruise toggle and quantum jump in the app and the bridge", () => {
    for (const resolve of [resolveSc50Action, resolveBridgeAction]) {
      expect(resolve("CRUISE_TOGGLE")).toMatchObject({ ok: true, actionName: "v_ifcs_throttle_swap_mode" });
      expect(resolve("v_cruise_toggle")).toMatchObject({ ok: true, actionName: "v_ifcs_throttle_swap_mode" });
      expect(resolve("QUANTUM_JUMP")).toMatchObject({ ok: true, actionName: "v_toggle_qdrive_engagement" });
      expect(resolve("v_set_quantum_mode")).toMatchObject({ ok: true, actionName: "v_set_quantum_mode" });
    }
  });

  it("demo bridge toggles cruise and reports it as ifcs_cruise_mode", () => {
    const sim = new Sc50DemoSimulator();
    const before = sim.nextFrame();
    expect(before.vehicle.cruiseOn).toBe(false);
    sim.triggerAction("v_ifcs_throttle_swap_mode");
    expect(sim.nextFrame().vehicle.cruiseOn).toBe(true);
    sim.triggerAction("v_master_mode_set_nav");
    const nav = sim.nextFrame();
    expect(nav.vehicle.masterMode).toBe("NAV");
    expect(nav.vehicle.cruiseOn).toBe(true);
    sim.triggerAction("v_ifcs_throttle_swap_mode");
    expect(sim.nextFrame().vehicle.cruiseOn).toBe(false);
  });

  it("reads cruise control from SC 5.0 flight settings", () => {
    const pkt = normalizeTelemetryFrame({
      vehicle: {
        state: {
          name: "Test",
          flight: { settings: { ifcs_cruise_mode: { enabled: true, active: true } } },
        },
      },
    });
    expect(pkt.vehicle?.cruiseOn).toBe(true);
    expect(pkt.vehicle?.cruiseAvailable).toBe(true);
  });
});

describe("lead/lag PIP and staggered fire", () => {
  it("keeps the SC 5.0 weapon actions whitelisted", () => {
    for (const resolve of [resolveSc50Action, resolveBridgeAction]) {
      expect(resolve("v_weapon_pip_toggle_lead_lag")).toMatchObject({ ok: true, actionName: "v_weapon_pip_toggle_lead_lag" });
      expect(resolve("v_weapon_staggered_fire_toggle")).toMatchObject({ ok: true, actionName: "v_weapon_staggered_fire_toggle" });
    }
  });

  it("reads lead/lag and staggered fire from weapons settings", () => {
    const pkt = normalizeTelemetryFrame({
      vehicle: { state: { name: "Test" } },
      weapons: { settings: { use_lag_pips: true, staggered_fire: true } },
    });
    expect(pkt.vehicle?.lagPips).toBe(true);
    expect(pkt.vehicle?.staggeredFire).toBe(true);
  });

  it("demo bridge toggles PIP and staggered fire", () => {
    const sim = new Sc50DemoSimulator();
    expect(sim.nextFrame().vehicle.lagPips).toBe(false);
    expect(sim.nextFrame().vehicle.staggeredFire).toBe(false);
    sim.triggerAction("v_weapon_pip_toggle_lead_lag");
    sim.triggerAction("v_weapon_staggered_fire_toggle");
    const after = sim.nextFrame();
    expect(after.vehicle.lagPips).toBe(true);
    expect(after.vehicle.staggeredFire).toBe(true);
  });
});

describe("remote turret", () => {
  it("whitelists enter 1-3 and remote exit", () => {
    for (const resolve of [resolveSc50Action, resolveBridgeAction]) {
      for (const action of ["v_enter_remote_turret_1", "v_enter_remote_turret_2", "v_enter_remote_turret_3", "turret_remote_exit"]) {
        expect(resolve(action)).toMatchObject({ ok: true, actionName: action });
      }
    }
  });

  it("demo bridge enters, cycles and exits remote turrets", () => {
    const sim = new Sc50DemoSimulator();
    expect(sim.nextFrame().actor.operatorMode).not.toBe("TURRET");
    sim.triggerAction("v_enter_remote_turret_1");
    expect(sim.nextFrame().actor.operatorMode).toBe("TURRET");
    sim.triggerAction("v_enter_remote_turret_2");
    expect(sim.nextFrame().actor.operatorMode).toBe("TURRET");
    sim.triggerAction("turret_remote_exit");
    expect(sim.nextFrame().actor.operatorMode).not.toBe("TURRET");
  });
});
