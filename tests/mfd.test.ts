import { describe, expect, it } from "vitest";
import { adjustPowerPip, applyMfdAction, INITIAL_MFD_SHIP, MFD_PAGES } from "../shared/mfd";

describe("cockpit MFD state & controls", () => {
  it("exposes the 4 clean cockpit MFD pages", () => {
    expect(MFD_PAGES).toEqual(["shields", "systems", "ship", "luna"]);
  });

  it("controls exterior doors open/close, exterior lock, and headlights", () => {
    const opened = applyMfdAction(INITIAL_MFD_SHIP, "v_doors_open_all").next;
    expect(opened.doorsOpen).toBe(true);
    expect(opened.exteriorLocked).toBe(false);

    const closed = applyMfdAction(opened, "v_doors_close_all").next;
    expect(closed.doorsOpen).toBe(false);

    const locked = applyMfdAction(closed, "v_doors_lock_toggle").next;
    expect(locked.exteriorLocked).toBe(true);

    const lightsOff = applyMfdAction(locked, "v_lights_toggle").next;
    expect(lightsOff.lightsOn).toBe(false);
  });

  it("adjusts power pips within total pool and balances shields", () => {
    const boosted = adjustPowerPip(INITIAL_MFD_SHIP, "wep", 1);
    expect(boosted.pips.wep).toBe(9);

    const fwd = applyMfdAction(
      { ...INITIAL_MFD_SHIP, shields: { front: 50, rear: 100, left: 80, right: 80 } },
      "v_shield_focus_fwd",
    ).next;
    expect(fwd.shields.front).toBe(70);
    expect(fwd.shields.rear).toBe(85);

    const balanced = applyMfdAction(fwd, "v_shield_reset").next;
    expect(balanced.shields.front).toBe(balanced.shields.rear);
    expect(balanced.shields.left).toBe(balanced.shields.right);
  });

  it("warns when landing gear is deployed at high speed and handles power cutoff", () => {
    const gear = applyMfdAction(INITIAL_MFD_SHIP, "v_toggle_landing_gear");
    expect(gear.next.gearDown).toBe(true);
    expect(gear.alertKind).toBe("gearWarn");

    const poweredDown = applyMfdAction(INITIAL_MFD_SHIP, "v_power_toggle").next;
    expect(poweredDown.powerOn).toBe(false);
    expect(poweredDown.enginesOn).toBe(false);
    expect(poweredDown.lightsOn).toBe(false);
  });
});

import { adjustRail, INITIAL_POWER, POWER_RAILS, powerCommand, powerPreset, powerSignature, powerUsed, setRailPips, toggleRail } from "../shared/mfd";
describe("SC 4.0 power network", () => {
  it("has all 7 subsystems in one reactor pool", () => {
    expect(POWER_RAILS).toEqual(["weapons", "engines", "shields", "coolers", "radar", "lifeSupport", "quantum"]);
    expect(powerUsed(INITIAL_POWER)).toBeLessThanOrEqual(INITIAL_POWER.pool);
  });
  it("never exceeds the reactor pool", () => {
    let p = powerPreset("combat");
    for (let i = 0; i < 20; i++) p = adjustRail(adjustRail(p, "radar", 1), "quantum", 1);
    expect(powerUsed(p)).toBeLessThanOrEqual(p.pool);
    p = setRailPips(p, "coolers", 99);
    expect(p.rails.coolers.pips).toBeLessThanOrEqual(p.rails.coolers.max);
  });
  it("toggling radar off lowers EM; stealth preset is quieter than combat", () => {
    const base = powerSignature(INITIAL_POWER);
    const off = toggleRail(INITIAL_POWER, "radar");
    expect(off.rails.radar.on).toBe(false);
    expect(powerSignature(off).em).toBeLessThan(base.em);
    expect(powerSignature(powerPreset("stealth")).em).toBeLessThan(powerSignature(powerPreset("combat")).em);
    expect(powerSignature(powerPreset("stealth")).ir).toBeLessThan(powerSignature(powerPreset("combat")).ir);
  });
  it("more cooler pips lower node temps; travel preset maxes engines/quantum", () => {
    const hot = powerSignature(setRailPips(INITIAL_POWER, "coolers", 0)).temps.weapons;
    const cold = powerSignature(setRailPips(INITIAL_POWER, "coolers", 6)).temps.weapons;
    expect(cold).toBeLessThan(hot);
    const tr = powerPreset("travel");
    expect(tr.rails.quantum.pips).toBe(4);
    expect(tr.rails.weapons.on).toBe(false);
    expect(powerCommand("lifeSupport", "INC")).toBe("POWER_LIFE_SUPPORT_INC");
    expect(powerCommand("radar", "TOGGLE")).toBe("POWER_RADAR_TOGGLE");
  });
});

import { applyMasterMode } from "../shared/mfd";
describe("two SC master modes", () => {
  it("SCM: weapons+shields on, quantum off, header SCM", () => {
    const r = applyMasterMode({ ...INITIAL_MFD_SHIP, masterMode: "NAV" }, "SCM");
    expect(r.ship.masterMode).toBe("SCM");
    expect(r.ship.speedMs).toBe(186);
    expect(r.power.rails.weapons.on && r.power.rails.shields.on).toBe(true);
    expect(r.power.rails.quantum.on).toBe(false);
    expect(r.command).toBe("MASTER_MODE_SCM");
    expect(powerUsed(r.power)).toBeLessThanOrEqual(r.power.pool);
  });
  it("NAV: weapons+shields off, quantum+engines high, header NAV", () => {
    const r = applyMasterMode(INITIAL_MFD_SHIP, "NAV");
    expect(r.ship.masterMode).toBe("NAV");
    expect(r.ship.speedMs).toBe(1150);
    expect(r.power.rails.weapons.on || r.power.rails.shields.on).toBe(false);
    expect(r.power.rails.quantum.pips).toBe(r.power.rails.quantum.max);
    expect(r.power.rails.engines.pips).toBe(r.power.rails.engines.max);
    expect(r.command).toBe("MASTER_MODE_NAV");
    expect(powerUsed(r.power)).toBeLessThanOrEqual(r.power.pool);
  });
});

import { HAZARD_ACTIONS, HAZARD_HOLD_MS, shouldTriggerHold } from "../shared/mfd";
describe("hazard hold-to-confirm protection", () => {
  it("blocks short taps and only triggers after 1500ms hold", () => {
    expect(HAZARD_HOLD_MS).toBe(1500);
    expect(HAZARD_ACTIONS).toEqual(["QT_ABORT", "SHIP_EJECT", "SHIP_SELF_DESTRUCT"]);
    expect(shouldTriggerHold(0)).toBe(false);
    expect(shouldTriggerHold(400)).toBe(false);
    expect(shouldTriggerHold(1499)).toBe(false);
    expect(shouldTriggerHold(1500)).toBe(true);
    expect(shouldTriggerHold(2000)).toBe(true);
  });
});

describe("left/right shield focus (v1.2 polish)", () => {
  it("shifts demo shields to the left face", () => {
    const next = applyMfdAction({ ...INITIAL_MFD_SHIP, shields: { front: 80, rear: 80, left: 50, right: 80 } }, "v_shield_focus_left").next;
    expect(next.shields.left).toBe(70);
    expect(next.shields.right).toBe(65);
    expect(next.shields.front).toBe(80);
  });
  it("shifts demo shields to the right face", () => {
    const next = applyMfdAction({ ...INITIAL_MFD_SHIP, shields: { front: 80, rear: 80, left: 80, right: 50 } }, "v_shield_focus_right").next;
    expect(next.shields.right).toBe(70);
    expect(next.shields.left).toBe(65);
  });
});
