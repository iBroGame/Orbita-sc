import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { adviseMining, crackRock, type MiningCatalog } from "../shared/mining.ts";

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
