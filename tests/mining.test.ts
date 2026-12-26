import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { adviseMining, adviseWingForRock, analyzeFleetCapability, compatibleLasers, crackRock, crackRockWing, type MiningCatalog } from "../shared/mining.ts";

const catalog = JSON.parse(readFileSync(path.join(process.cwd(), "data", "mining.json"), "utf8")) as MiningCatalog;

describe("rock cracking", () => {
  it("cracks a modest rock easily with a stock Arbor on a Prospector", () => {
    const result = crackRock(catalog, {
      shipId: "prospector",
      laserId: "arbor-mh1",
      moduleIds: [],
      gadgetId: null,
      mass: 2000,
      resistance: 20,
      instability: 10,
    });
    expect(result.ok).toBe(true);
    expect(result.verdict).toBe("easy");
    expect(result.effectivePower).toBeGreaterThan(result.effectiveResistance);
    expect(result.massOk).toBe(true);
  });

  it("marks an extreme rock impossible on a stock Lancet", () => {
    const result = crackRock(catalog, {
      shipId: "prospector",
      laserId: "lancet-mh1",
      moduleIds: [],
      gadgetId: null,
      mass: 3000,
      resistance: 92,
      instability: 80,
    });
    expect(result.verdict).toBe("impossible");
    expect(result.reachable).toBe(false);
  });

  it("rejects a ship-sized rock on the ROC", () => {
    const result = crackRock(catalog, {
      shipId: "roc",
      laserId: "impact-roc",
      moduleIds: [],
      gadgetId: null,
      mass: 400,
      resistance: 10,
      instability: 5,
    });
    expect(result.verdict).toBe("impossible");
    expect(result.massOk).toBe(false);
  });

  it("improves a stubborn rock when Surge and Focus are fitted", () => {
    const stock = crackRock(catalog, {
      shipId: "prospector",
      laserId: "helix-i",
      moduleIds: [],
      gadgetId: null,
      mass: 2500,
      resistance: 78,
      instability: 28,
    });
    const fitted = crackRock(catalog, {
      shipId: "prospector",
      laserId: "helix-i",
      moduleIds: ["focus-3"],
      gadgetId: "surge",
      mass: 2500,
      resistance: 78,
      instability: 28,
    });
    expect(stock.verdict).not.toBe("easy");
    expect(fitted.ok).toBe(true);
    expect(fitted.effectiveResistance).toBeLessThan(stock.effectiveResistance);
    expect(fitted.effectivePower).toBeGreaterThan(stock.effectivePower);
    expect(fitted.verdict).not.toBe("impossible");
  });

  it("refuses a size-2 laser on a Prospector", () => {
    const result = crackRock(catalog, {
      shipId: "prospector",
      laserId: "helix-ii",
      moduleIds: [],
      gadgetId: null,
      mass: 1000,
      resistance: 20,
      instability: 10,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe("laser-size");
  });
});

describe("reverse loadout advisor", () => {
  it("recommends a loadout that the forward calculator can crack", () => {
    const rock = { mass: 2800, resistance: 70, instability: 34, shipId: "prospector" };
    const advice = adviseMining(catalog, rock);
    expect(advice.recommendations.length).toBeGreaterThan(0);
    const best = advice.recommendations[0];
    const forward = crackRock(catalog, {
      shipId: best.shipId,
      laserId: best.laserId,
      moduleIds: best.moduleIds,
      gadgetId: best.gadgetId,
      mass: rock.mass,
      resistance: rock.resistance,
      instability: rock.instability,
    });
    expect(forward.verdict).not.toBe("impossible");
    expect(forward.verdict).toBe(best.crack.verdict);
    expect(best.moduleIds.length).toBeLessThanOrEqual(
      catalog.lasers.find((laser) => laser.id === best.laserId)?.moduleSlots ?? 0,
    );
  });

  it("keeps an easy recommendation ahead of a borderline one", () => {
    const advice = adviseMining(catalog, { mass: 800, resistance: 18, instability: 8, shipId: "prospector" });
    expect(advice.recommendations[0]?.crack.verdict).toBe("easy");
  });
});

describe("Drake Golem confirmed Pitman S1 stats", () => {
  it("locks Drake Golem to bespoke Pitman S1 (3900 power, 2 slots, 32/40 SCU) and blocks cross-mounting", () => {
    const golem = catalog.ships.find((s) => s.id === "golem")!;
    const prospector = catalog.ships.find((s) => s.id === "prospector")!;
    expect(golem.fixedLaserId).toBe("pitman-s1");
    expect(golem.holdScu).toBe(32);

    const golemLasers = compatibleLasers(catalog, golem);
    expect(golemLasers.map((l) => l.id)).toEqual(["pitman-s1"]);
    expect(golemLasers[0].rawPowerMax).toBe(3900);
    expect(golemLasers[0].moduleSlots).toBe(2);
    expect(golemLasers[0].inertReduction).toBe(40);

    expect(compatibleLasers(catalog, prospector).some((l) => l.id === "pitman-s1")).toBe(false);

    const badGolem = crackRock(catalog, {
      shipId: "golem",
      laserId: "helix-i",
      moduleIds: [],
      gadgetId: null,
      mass: 2000,
      resistance: 25,
      instability: 15,
    });
    expect(badGolem.ok).toBe(false);
    expect(badGolem.error).toBe("laser-fixed");

    const badProspector = crackRock(catalog, {
      shipId: "prospector",
      laserId: "pitman-s1",
      moduleIds: [],
      gadgetId: null,
      mass: 2000,
      resistance: 25,
      instability: 15,
    });
    expect(badProspector.ok).toBe(false);
    expect(badProspector.error).toBe("laser-bespoke");
  });
});

describe("multi-ship wing rock cracking (Mode 1: Under the Rock)", () => {
  it("cracks a 14,000 kg MOLE-class rock with 2x Golem while 1x Golem cannot", () => {
    const rock = { mass: 14000, resistance: 52, instability: 42, kind: "asteroid" as const };

    const solo = adviseWingForRock(catalog, { ...rock, fleet: [{ shipId: "golem", count: 1 }] });
    expect(solo.rockClass).toBe("mole-class");
    expect(solo.selected?.verdict).toBe("impossible");

    const duo = adviseWingForRock(catalog, { ...rock, fleet: [{ shipId: "golem", count: 2 }] });
    expect(duo.selected?.ok).toBe(true);
    expect(duo.selected?.verdict).not.toBe("impossible");
    expect(duo.selected?.units.length).toBe(2);
    expect(duo.selected?.totalHoldScu).toBe(64);
    expect(duo.selected?.maxHoldScu).toBe(80);
    // Auto-pick alternatives highlight 2x Golem as MOLE-equivalent
    const duoAlt = duo.alternatives.find((a) => a.label === "2× Golem");
    expect(duoAlt).toBeTruthy();
    expect(duoAlt?.moleEquivalent).toBe(true);
  });

  it("scales further with 3x Golem on a 22,000 kg heavy Quantainium boulder (96 / 120 SCU)", () => {
    const trio = adviseWingForRock(catalog, {
      mass: 22000,
      resistance: 58,
      instability: 55,
      kind: "asteroid",
      fleet: [{ shipId: "golem", count: 3 }],
    });
    expect(trio.selected?.ok).toBe(true);
    expect(trio.selected?.verdict).not.toBe("impossible");
    expect(trio.selected?.totalHoldScu).toBe(96);
    expect(trio.selected?.maxHoldScu).toBe(120);
  });

  it("applies rock gadget ONCE to the rock (not duplicated per ship) and keeps MOLE hold at 96 SCU across 3 turrets", () => {
    const oneShip = crackRockWing(catalog, {
      units: [{ shipId: "golem", laserId: "pitman-s1", moduleIds: [], hullKey: "g-1" }],
      gadgetId: "sabir",
      mass: 5000,
      resistance: 60,
      instability: 20,
    });
    const twoShips = crackRockWing(catalog, {
      units: [
        { shipId: "golem", laserId: "pitman-s1", moduleIds: [], hullKey: "g-1" },
        { shipId: "golem", laserId: "pitman-s1", moduleIds: [], hullKey: "g-2" },
      ],
      gadgetId: "sabir",
      mass: 5000,
      resistance: 60,
      instability: 20,
    });
    // Power doubles, gadget Sabir (-50% resistance) is NOT applied twice (effectiveResistance stays ~32-35%, not 15%)
    expect(twoShips.totalPower).toBeCloseTo(oneShip.totalPower * 2, 1);
    expect(twoShips.effectiveResistance).toBeGreaterThan(25);

    const mole3Heads = crackRockWing(catalog, {
      units: [
        { shipId: "mole", laserId: "helix-ii", moduleIds: [], hullKey: "mole-0" },
        { shipId: "mole", laserId: "helix-ii", moduleIds: [], hullKey: "mole-0" },
        { shipId: "mole", laserId: "lancet-mh2", moduleIds: [], hullKey: "mole-0" },
      ],
      gadgetId: null,
      mass: 20000,
      resistance: 50,
      instability: 30,
    });
    expect(mole3Heads.ok).toBe(true);
    expect(mole3Heads.totalHoldScu).toBe(96);
    expect(mole3Heads.maxHoldScu).toBe(120);
  });
});

describe("reverse fleet capability analyzer (Mode 2: From Our Fleet)", () => {
  it("increases max crackable mass from 1x Golem -> 2x Golem -> 3x Golem and lists available ores", () => {
    const solo = analyzeFleetCapability(catalog, { fleet: [{ shipId: "golem", count: 1 }] });
    const duo = analyzeFleetCapability(catalog, { fleet: [{ shipId: "golem", count: 2 }] });
    const trio = analyzeFleetCapability(catalog, { fleet: [{ shipId: "golem", count: 3 }] });

    expect(solo.ok && duo.ok && trio.ok).toBe(true);
    expect(duo.easyMass).toBeGreaterThan(solo.easyMass);
    expect(duo.limitMass).toBeGreaterThan(solo.limitMass);
    expect(trio.limitMass).toBeGreaterThan(duo.limitMass);
    expect(duo.totalHoldScu).toBe(64);
    expect(trio.totalHoldScu).toBe(96);

    const quant = duo.ores.find((o) => o.id === "quantainium");
    expect(quant).toBeTruthy();
    expect(quant?.status).not.toBe("impossible");
    expect(quant?.maxMassWithGadget).toBeGreaterThan(5000);
  });

  it("evaluates surface deposits for ROC fleet", () => {
    const roc = analyzeFleetCapability(catalog, { fleet: [{ shipId: "roc", count: 1 }] });
    expect(roc.ok).toBe(true);
    expect(roc.ores.every((o) => o.kind === "deposit")).toBe(true);
    expect(roc.ores.some((o) => o.id === "hadanite")).toBe(true);
  });
});

describe("all mining ships in catalog (MOLE 3-turret, Prospector, Golem, ROC, ROC-DS)", () => {
  it("gives per-turret laser & module breakdown for ARGO MOLE (3 turrets) and works for every ship in both modes", () => {
    const mole3 = adviseWingForRock(catalog, {
      mass: 24000,
      resistance: 55,
      instability: 48,
      kind: "asteroid",
      fleet: [{ shipId: "mole", count: 1, headsPerShip: 3 }],
    });
    expect(mole3.selected?.ok).toBe(true);
    expect(mole3.selected?.verdict).not.toBe("impossible");
    expect(mole3.selected?.units.length).toBe(3);
    expect(mole3.selected?.units.map((u) => u.turretIndex)).toEqual([1, 2, 3]);
    expect(mole3.selected?.units.every((u) => u.turretTotal === 3)).toBe(true);
    expect(mole3.selected?.totalHoldScu).toBe(96);

    // Mixed wing MOLE (2 heads) + Golem -> 96 + 32 = 128 SCU
    const mixed = adviseWingForRock(catalog, {
      mass: 22000,
      resistance: 50,
      instability: 40,
      kind: "asteroid",
      fleet: [{ shipId: "mole", count: 1, headsPerShip: 2 }, { shipId: "golem", count: 1 }],
    });
    expect(mixed.selected?.ok).toBe(true);
    expect(mixed.selected?.totalHoldScu).toBe(128);

    // Every ship in data/mining.json produces valid Mode 2 capability
    for (const ship of catalog.ships) {
      const cap = analyzeFleetCapability(catalog, {
        fleet: [{ shipId: ship.id, count: 1, headsPerShip: ship.laserCount ?? 1 }],
      });
      expect(cap.ok, ship.id).toBe(true);
      expect(cap.limitMass, ship.id).toBeGreaterThan(0);
      expect(cap.ores.length, ship.id).toBeGreaterThan(0);
    }
  });
});
