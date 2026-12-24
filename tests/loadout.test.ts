import { describe, expect, it } from "vitest";
import loadout from "../data/loadout.json" with { type: "json" };
import shipsJson from "../data/ships.json" with { type: "json" };
import type { FitShip } from "../shared/fit.ts";
import {
  adviseLoadout,
  applyToSameSize,
  computeSignature,
  computeStats,
  mfdCaps,
  presetPips,
  SEGMENTS,
  slotsOf,
  type LoadoutData,
} from "../shared/loadout.ts";

const data = loadout as unknown as LoadoutData;
const ships = (shipsJson as unknown as { ships: FitShip[] }).ships;
const ship = (id: string) => ships.find((s) => s.id === id)!;
const comp = (id: string | null | undefined) => data.components.find((c) => c.id === id);
const pilotWeapons = (s: FitShip, picks: Record<string, string | null>) =>
  slotsOf(s, "weapon", "pilot").map((h) => comp(picks[h.id])!).filter(Boolean);

describe("loadout data", () => {
  it("carries real damage type, projectile speed and shop prices", () => {
    const weapons = data.components.filter((c) => c.type === "weapon");
    expect(weapons.length).toBeGreaterThan(100);
    for (const w of weapons) {
      expect(["energy", "ballistic", "distortion"]).toContain(w.damage);
      expect(w.speed).toBeGreaterThan(0);
    }
    const panther = weapons.find((w) => w.name === "CF-337 Panther Repeater")!;
    expect(panther.damage).toBe("energy");
    expect(panther.price).toBeGreaterThan(0);
    expect(panther.shops.length).toBeGreaterThan(0);
    expect(weapons.find((w) => w.name.startsWith("Revenant"))?.damage).toBe("ballistic");
  });

  it("knows where ships are sold and says so honestly when they are not", () => {
    expect(data.ships.gladius.purchase[0].p).toBeGreaterThan(1_000_000);
    expect(data.ships.galaxy.purchase).toEqual([]);
    expect(data.ships["f7a-mk2"].purchase).toEqual([]);
  });
});

describe("MFD-aware advisor", () => {
  it("does not default to ballistics for PvE", () => {
    for (const id of ["gladius", "f7a-mk2", "arrow", "cutlass-black"]) {
      const r = adviseLoadout(data, ship(id), { role: "pve", profile: "energy", preset: "balance", budget: 3_000_000 });
      const ws = slotsOf(ship(id), "weapon").map((h) => comp(r.picks[h.id])).filter(Boolean);
      expect(ws.length, id).toBeGreaterThan(0);
      expect(ws.every((w) => w!.damage === "energy"), id).toBe(true);
    }
  });

  it("mixes energy and ballistic with matched projectile speeds for the combo profile", () => {
    for (const id of ["gladius", "f7a-mk2"]) {
      const r = adviseLoadout(data, ship(id), { role: "pvp", profile: "combo", preset: "attack", budget: 3_000_000 });
      const ws = pilotWeapons(ship(id), r.picks);
      const kinds = new Set(ws.map((w) => w.damage));
      expect(kinds.has("energy"), id).toBe(true);
      expect(kinds.has("ballistic"), id).toBe(true);
      expect(r.stats.matched, id).toBe(true);
      expect(r.stats.speedSpread).toBeLessThanOrEqual(0.1);
    }
  });

  it("never spends more pips than the power plant leaves free", () => {
    for (const s of ships) {
      for (const preset of ["attack", "balance", "survival", "stealth"] as const) {
        const r = adviseLoadout(data, s, { role: "pve", profile: "energy", preset, budget: 20_000_000 });
        const p = r.pips;
        expect(SEGMENTS.reduce((sum, seg) => sum + p[seg], 0), s.id + preset).toBeLessThanOrEqual(Math.max(0, Math.floor(r.stats.caps.free + 1e-9)));
        expect(r.stats.used, s.id).toBeLessThanOrEqual(Math.max(r.stats.caps.generation, r.stats.caps.fixed) + 1e-9);
        expect(r.stats.cost, s.id).toBeLessThanOrEqual(20_000_000);
      }
    }
  });

  it("presets move power where they say", () => {
    const r = adviseLoadout(data, ship("gladius"), { role: "pvp", profile: "energy", preset: "balance", budget: 2_000_000 });
    const caps = mfdCaps(data, ship("gladius"), r.picks);
    const attack = presetPips(caps, "attack");
    const survive = presetPips(caps, "survival");
    expect(attack.weapons).toBeGreaterThanOrEqual(survive.weapons);
    expect(survive.shields).toBeGreaterThanOrEqual(attack.shields);
    expect(attack.weapons).toBe(caps.max.weapons);
  });

  it("warns when the power plant cannot feed everything instead of hiding it", () => {
    const r = adviseLoadout(data, ship("gladius"), { role: "pve", profile: "energy", preset: "balance", budget: 2_000_000 });
    const caps = r.stats.caps;
    const short = caps.fixed + caps.max.life + caps.max.radar + caps.max.coolers + caps.energyNeed + caps.shieldsOn + Math.ceil(caps.max.engines / 2) > caps.generation;
    expect(r.warnings.includes("power-short")).toBe(short);
  });

  it("flags pure ballistics as off-meta", () => {
    const r = adviseLoadout(data, ship("gladius"), { role: "pvp", profile: "ballistic", preset: "attack", budget: 2_000_000 });
    expect(pilotWeapons(ship("gladius"), r.picks).every((w) => w.damage === "ballistic")).toBe(true);
    expect(r.warnings).toContain("ballistic-meta");
  });
});

describe("manual fit recalculation", () => {
  const g = ship("gladius");
  const base = adviseLoadout(data, g, { role: "pvp", profile: "combo", preset: "attack", budget: 3_000_000 });

  it("lasers lose damage without WEP pips, ballistics keep firing on one pip", () => {
    const caps = mfdCaps(data, g, base.picks);
    const full = computeStats(data, g, base.picks, { weapons: caps.max.weapons, shields: 0, engines: 0 });
    const one = computeStats(data, g, base.picks, { weapons: 1, shields: 0, engines: 0 });
    const none = computeStats(data, g, base.picks, { weapons: 0, shields: 0, engines: 0 });
    expect(one.dps.ballistic).toBe(full.dps.ballistic);
    expect(one.dps.energy).toBeLessThan(full.dps.energy);
    expect(none.dps.total).toBe(0);
  });

  it("swapping a module and 'apply to all' recompute DPS and price exactly", () => {
    const panther = data.components.find((c) => c.name === "CF-337 Panther Repeater")!;
    const picks = applyToSameSize(g, base.picks, "w1", panther.id);
    expect(slotsOf(g, "weapon").every((h) => picks[h.id] === panther.id)).toBe(true);
    const pips = { weapons: 4, shields: 2, engines: 0 };
    const s = computeStats(data, g, picks, pips);
    expect(s.rawDps.energy).toBe(Math.round(3 * panther.burstDps!));
    expect(s.rawDps.ballistic).toBe(0);
    const expectedCost = g.hardpoints.reduce((sum, h) => sum + (comp(picks[h.id])?.price ?? 0), 0);
    expect(s.cost).toBe(expectedCost);
    const shopsTotal = s.shops.reduce((sum, x) => sum + x.total, 0);
    expect(shopsTotal).toBe(expectedCost);
    expect(s.speeds).toEqual([panther.speed, panther.speed, panther.speed]);
  });

  it("an empty fit has no damage and no cost", () => {
    const s = computeStats(data, g, {}, { weapons: 4, shields: 4, engines: 4 });
    expect(s.dps.total).toBe(0);
    expect(s.cost).toBe(0);
    expect(s.caps.generation).toBe(0);
  });
});

describe("MFD rows, thermal balance and flight data", () => {
  const ids = ["f7a-mk2", "gladius", "paladin", "prospector", "mole", "cutlass-black"];

  it("every system gets its own MFD row sized from game data", () => {
    for (const id of ids) {
      const s = ship(id);
      const sp = data.ships[id]!;
      const r = adviseLoadout(data, s, { role: "pve", profile: "combo", preset: "balance", budget: 20_000_000 });
      const caps = r.stats.caps;
      expect(caps.max.weapons, id).toBe(Math.min(caps.max.weapons, sp.weaponPool));
      expect(caps.max.engines, id).toBe(sp.engines);
      expect(caps.max.radar, id).toBe(sp.radar);
      expect(caps.max.life, id).toBe(sp.lifeSupport);
      expect(caps.max.coolers, id).toBeGreaterThan(0);
      expect(caps.max.shields, id).toBeGreaterThanOrEqual(0);
      // presets keep life support powered and QT off in combat
      for (const preset of ["attack", "balance", "survival"] as const) {
        const p = presetPips(caps, preset);
        expect(p.quantum, id + preset).toBe(0);
        expect(SEGMENTS.reduce((sum, seg) => sum + p[seg], 0)).toBeLessThanOrEqual(Math.max(0, Math.floor(caps.free + 1e-9)));
      }
    }
  });

  it("the Gladius MFD shows radar, life support and coolers as separate rows, not a fixed lump", () => {
    const g = ship("gladius");
    const r = adviseLoadout(data, g, { role: "pvp", profile: "energy", preset: "balance", budget: 3_000_000 });
    const caps = r.stats.caps;
    expect(caps.max.radar).toBeGreaterThan(0);
    expect(caps.max.life).toBeGreaterThan(0);
    expect(caps.fixed).toBe(data.ships.gladius!.other);
  });

  it("thermal: no coolers means overheat, full coolers is not worse", () => {
    for (const id of ids) {
      const s = ship(id);
      const r = adviseLoadout(data, s, { role: "pve", profile: "combo", preset: "balance", budget: 20_000_000 });
      const cold = computeStats(data, s, r.picks, { ...r.pips, coolers: 0 });
      expect(cold.coolantGen, id).toBe(0);
      expect(cold.thermal, id).toBe("overheat");
      const full = computeStats(data, s, r.picks, { ...r.pips, coolers: r.stats.caps.max.coolers });
      expect(full.coolantGen, id).toBeCloseTo(full.coolantMax, 5);
      expect(full.thermalRatio, id).toBeLessThan(cold.thermalRatio);
      const expected = full.thermalRatio <= 0.85 ? "stable" : full.thermalRatio <= 1 ? "tight" : "overheat";
      expect(full.thermal, id).toBe(expected);
    }
  });

  it("powering the quantum drive adds its heat and marks it ready", () => {
    const s = ship("cutlass-black");
    const r = adviseLoadout(data, s, { role: "pve", profile: "combo", preset: "balance", budget: 20_000_000 });
    const caps = r.stats.caps;
    expect(caps.max.quantum).toBeGreaterThan(0);
    const nav = computeStats(data, s, r.picks, { weapons: 0, shields: 0, engines: 0, quantum: caps.max.quantum });
    expect(nav.quantum?.ready).toBe(true);
    expect(nav.coolantParts.quantum).toBeGreaterThanOrEqual(0);
    expect(r.stats.quantum?.ready).toBe(false);
  });

  it("carries real SCM / boost / NAV and pitch/yaw/roll for every fit ship", () => {
    const known: Record<string, [number, number, number, number, number, number]> = {
      "f7a-mk2": [220, 479, 1146, 50, 40, 143],
      gladius: [226, 520, 1193, 68, 52, 200],
      paladin: [175, 340, 950, 23, 19, 45],
      prospector: [156, 371, 994, 35, 35, 75],
      mole: [140, 340, 960, 30, 30, 75],
      "cutlass-black": [217, 465, 1150, 39, 35, 110],
    };
    for (const [id, v] of Object.entries(known)) {
      const f = data.ships[id]!.flight!;
      expect([f.scm, f.boost, f.nav, f.pitch, f.yaw, f.roll], id).toEqual(v);
    }
    for (const s of ships) {
      const f = data.ships[s.id]?.flight;
      expect(f?.scm, s.id).toBeGreaterThan(0);
      expect(f?.nav, s.id).toBeGreaterThan(f?.scm ?? 0);
      expect(f?.pitch, s.id).toBeGreaterThan(0);
    }
  });
});

describe("build signature and missile threat", () => {
  const ids = ["f7a-mk2", "gladius", "paladin", "prospector", "mole", "cutlass-black"];
  const build = (id: string, preset: "balance" | "stealth" | "attack" = "balance") => {
    const s = ship(id);
    const r = adviseLoadout(data, s, { role: "pve", profile: "combo", preset, budget: 20_000_000 });
    const stats = computeStats(data, s, r.picks, r.pips);
    return { s, r, stats, sig: computeSignature(data, s, r.picks, stats)! };
  };

  it("every fit ship has real IR / EM / CS from game data", () => {
    for (const s of ships) {
      const sig = data.ships[s.id]?.sig;
      expect(sig?.ir, s.id).toBeGreaterThan(0);
      expect(sig?.em, s.id).toBeGreaterThan(0);
      if (["hull-a", "starlancer-max", "starlancer-tac"].includes(s.id)) expect(sig?.cs, s.id).toBeNull(); // missing in source, shown as "—"
      else expect(sig?.cs, s.id).toBeGreaterThan(0);
      // game emission is the sum of per-system EM groups
      const sum = Object.values(sig!.emGroups).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - sig!.em), s.id).toBeLessThanOrEqual(2);
    }
  });

  it("names the dominant signature as the missile threat and its detection range", () => {
    for (const id of ids) {
      const { sig } = build(id);
      expect(["ir", "em", "cs"]).toContain(sig.dominant);
      for (const k of ["ir", "em", "cs"] as const) expect(sig.index[sig.dominant]!, id).toBeGreaterThanOrEqual(sig.index[k] ?? 0);
      expect(sig.detectKm, id).toBe(sig.km[sig.dominant]);
      expect(sig.detectKm, id).toBeCloseTo(10 * Math.sqrt(sig.index[sig.dominant]!), 0);
    }
  });

  it("MFD pips move EM and IR, never CS", () => {
    for (const id of ids) {
      const { s, r, stats, sig } = build(id);
      const quiet = computeStats(data, s, r.picks, { weapons: 0, shields: 0, engines: 0, coolers: stats.caps.max.coolers, radar: 0, life: stats.caps.max.life, quantum: 0 });
      const q = computeSignature(data, s, r.picks, quiet)!;
      expect(q.em, id).toBeLessThan(sig.em);
      expect(q.ir, id).toBeLessThanOrEqual(sig.ir);
      expect(q.cs, id).toBe(sig.cs);
    }
  });

  it("a hull without CS in the source is flagged, not invented", () => {
    const s = ship("starlancer-max");
    const r = adviseLoadout(data, s, { role: "pve", profile: "combo", preset: "balance", budget: 20_000_000 });
    const g = computeSignature(data, s, r.picks, computeStats(data, s, r.picks, r.pips))!;
    expect(g.cs).toBeNull();
    expect(g.km.cs).toBeNull();
    expect(g.dominant).not.toBe("cs");
  });

  it("stealth hulls apply their armour multiplier to CS", () => {
    for (const id of ["eclipse", "sabre"]) {
      const sp = data.ships[id];
      if (!sp?.sig) continue;
      expect(sp.sig.hull.cs).toBeLessThan(1);
      const s = ships.find((x) => x.id === id)!;
      const r = adviseLoadout(data, s, { role: "pvp", profile: "combo", preset: "stealth", budget: 20_000_000 });
      const g = computeSignature(data, s, r.picks, computeStats(data, s, r.picks, r.pips))!;
      expect(g.cs).toBe(Math.round(sp.sig.cs! * sp.sig.hull.cs));
    }
  });

  it("the Paladin's big hull makes CS its threat, a quiet Gladius build is not EM-led", () => {
    expect(build("paladin", "stealth").sig.dominant).toBe("cs");
    expect(build("gladius", "stealth").sig.dominant).not.toBe("em");
  });
});
