import { describe, expect, it } from "vitest";
import { loadMining, loadOres, loadRefinery } from "../server/datasets.ts";
import { refineOre } from "../shared/refinery.ts";
import { pickRefine, planRock, planRun } from "../shared/run.ts";

const mining = loadMining();
const ores = loadOres();
const refinery = loadRefinery();

describe("run screen: refinery auto-pick", () => {
  it("fast mode takes the quickest-earning method that keeps at least 70% of the ore", () => {
    for (const oreId of ["quantainium", "gold", "iron", "ice"]) {
      const fast = pickRefine(refinery, ores, { oreId, scu: 32, mode: "fast" });
      expect(fast.ok).toBe(true);
      expect(fast.methodId).toBe("gaskin");
      const method = refinery.methods.find((item) => item.id === fast.methodId);
      expect(method?.yield).toBeGreaterThanOrEqual(0.7);
    }
  });

  it("never lets fast mode choose a wasteful method, and beats every other eligible method per hour", () => {
    const fast = pickRefine(refinery, ores, { oreId: "gold", scu: 50, mode: "fast", stationId: "arc-l1" });
    const others = refinery.methods
      .filter((method) => method.yield >= 0.7)
      .map((method) => refineOre(refinery, { oreId: "gold", scu: 50, stationId: "arc-l1", methodId: method.id }));
    expect(fast.profitPerHour).toBe(Math.max(...others.map((item) => item.profitPerHour)));
    expect(["xcr", "kazen", "cormack"]).not.toContain(fast.methodId);
  });

  it("slow mode takes the method with the highest net profit (Dinyx)", () => {
    const slow = pickRefine(refinery, ores, { oreId: "quantainium", scu: 32, mode: "slow" });
    expect(slow.methodId).toBe("dinyx");
    const everything = refinery.stations.flatMap((station) =>
      refinery.methods.map((method) => refineOre(refinery, { oreId: "quantainium", scu: 32, stationId: station.id, methodId: method.id })),
    );
    expect(slow.net).toBe(Math.max(...everything.map((item) => item.net)));
    const fast = pickRefine(refinery, ores, { oreId: "quantainium", scu: 32, mode: "fast" });
    expect(slow.net).toBeGreaterThan(fast.net);
    expect(slow.minutes).toBeGreaterThan(fast.minutes);
    expect(slow.yieldScu).toBeGreaterThan(fast.yieldScu);
  });

  it("computes output SCU and net profit exactly as the refinery model does", () => {
    const pick = pickRefine(refinery, ores, { oreId: "bexalite", scu: 40, mode: "slow", stationId: "cru-l1" });
    const direct = refineOre(refinery, { oreId: "bexalite", scu: 40, stationId: "cru-l1", methodId: pick.methodId as string });
    expect(pick.yieldScu).toBe(direct.yieldScu);
    expect(pick.net).toBe(direct.net);
    expect(pick.gross - pick.fee).toBeCloseTo(pick.net, -1);
    const bigger = pickRefine(refinery, ores, { oreId: "bexalite", scu: 80, mode: "slow", stationId: "cru-l1" });
    expect(bigger.net).toBeGreaterThan(pick.net * 1.9);
  });

  it("sells ROC gems raw: no method, no fee, all SCU", () => {
    const gems = pickRefine(refinery, ores, { oreId: "hadanite", scu: 2, mode: "fast" });
    expect(gems).toMatchObject({ ok: true, noRefine: true, methodId: null, fee: 0, yieldScu: 2, minutes: 0 });
    expect(gems.net).toBe(2 * 564500);
    expect(pickRefine(refinery, ores, { oreId: "carinite", scu: 2, mode: "fast" }).ok).toBe(false);
  });

  it("rejects a bad amount and prices every ship ore", () => {
    expect(pickRefine(refinery, ores, { oreId: "gold", scu: 0, mode: "fast" }).error).toBe("bad-scu");
    for (const ore of ores.shipOres) {
      expect(pickRefine(refinery, ores, { oreId: ore.id, scu: 10, mode: "slow" }).ok, ore.id).toBe(true);
    }
  });
});

describe("run screen: max rock", () => {
  it("caps the rock at the ship mass limit and finds a build for Quantainium on the Prospector and the MOLE", () => {
    const prospector = planRock(ores, mining, { oreId: "quantainium", shipId: "prospector" });
    const mole = planRock(ores, mining, { oreId: "quantainium", shipId: "mole" });
    const proShip = mining.ships.find((ship) => ship.id === "prospector");
    const moleShip = mining.ships.find((ship) => ship.id === "mole");
    expect(prospector.ok && mole.ok).toBe(true);
    expect(prospector.withGadget?.mass).toBe(proShip?.maxMass);
    expect(mole.withGadget?.mass).toBe(moleShip?.maxMass);
    expect(mole.withGadget?.mass).toBeGreaterThan(prospector.withGadget?.mass ?? 0);
    expect(prospector.withGadget?.verdict).not.toBe("impossible");
    expect(prospector.build?.laserId).toBeTruthy();
  });

  it("keeps the no-gadget build free of active modules and says when a gadget helps", () => {
    const plan = planRock(ores, mining, { oreId: "gold", shipId: "golem" });
    const actives = new Set(mining.modules.filter((mod) => mod.kind === "active").map((mod) => mod.id));
    expect(plan.noGadget?.advice?.gadgetId).toBeNull();
    expect(plan.noGadget?.advice?.moduleIds.some((id) => actives.has(id))).toBe(false);
    expect(plan.withGadget?.advice?.gadgetId).toBeTruthy();
    expect(plan.gadgetHelps).toBe(true);
    expect(plan.withGadget?.verdict).toBe("easy");
  });

  it("matches the Crack tab: the build really works on a rock at the ship cap", () => {
    const plan = planRock(ores, mining, { oreId: "iron", shipId: "prospector" });
    expect(plan.withGadget?.verdict).toBe("easy");
    expect(plan.withGadget?.advice?.crack.massOk).toBe(true);
  });

  it("reports ROC ground ores, and rejects mismatched ship and ore", () => {
    const hadanite = planRock(ores, mining, { oreId: "hadanite", shipId: "roc" });
    expect(hadanite.ok).toBe(true);
    expect(hadanite.rs).toBe(4000);
    expect(hadanite.withGadget?.mass).toBe(25);
    expect(planRock(ores, mining, { oreId: "hadanite", shipId: "prospector" }).error).toBe("ore-not-for-ship");
    expect(planRock(ores, mining, { oreId: "gold", shipId: "roc" }).error).toBe("ore-not-for-ship");
    expect(planRock(ores, mining, { oreId: "carinite", shipId: "roc" }).error).toBe("no-rock-data");
  });

  it("bundles cluster signatures for both environments with the 1-6, 8 sizes", () => {
    const plan = planRun(ores, mining, refinery, { oreId: "gold", shipId: "prospector", scu: 16, mode: "fast" });
    expect(plan.rock.signatures.space.rows[0].clusters.map((cell) => cell.n)).toEqual([1, 2, 3, 4, 5, 6, 8]);
    expect(plan.rock.signatures.space.rows[0].clusters[1].rs).toBe(7170);
    expect(plan.rock.signatures.surface.notes).toContain("ship-ore-surface");
    const roc = planRun(ores, mining, refinery, { oreId: "feynmaline", shipId: "roc", scu: 1, mode: "slow" });
    expect(roc.rock.signatures.surface.rows[0].clusters[0].rs).toBe(4000);
    expect(roc.rock.signatures.surface.rows[0].clusters[6].rs).toBe(32000);
  });

  it("holds are set for every mining ship", () => {
    for (const ship of mining.ships) expect(ship.holdScu, ship.id).toBeGreaterThan(0);
    expect(mining.ships.find((ship) => ship.id === "prospector")?.holdScu).toBe(32);
    expect(mining.ships.find((ship) => ship.id === "mole")?.holdScu).toBe(96);
  });
});

import { holdOptions } from "../shared/mining.ts";
import miningPods from "../data/mining.json" with { type: "json" };

describe("ore pods (4.10 crafted 15 SCU pods)", () => {
  const ships = (miningPods as unknown as { ships: Parameters<typeof holdOptions>[0][] }).ships;
  const byId = (id: string) => ships.find((ship) => ship.id === id)!;
  it("Prospector runs 32 / 48 / 60 SCU", () => {
    expect(holdOptions(byId("prospector")).map((o) => o.scu)).toEqual([32, 48, 60]);
  });
  it("MOLE runs 96 / 120 SCU", () => {
    expect(holdOptions(byId("mole")).map((o) => o.scu)).toEqual([96, 120]);
  });
  it("Golem runs 32 / 40 SCU and the ROC keeps its fixed hold", () => {
    expect(holdOptions(byId("golem")).map((o) => o.scu)).toEqual([32, 40]);
    expect(holdOptions(byId("roc")).map((o) => o.scu)).toEqual([1]);
  });
  it("stock option matches holdScu", () => {
    for (const ship of ships) expect(holdOptions(ship)[0].scu, ship.id).toBe(ship.holdScu);
  });
});
