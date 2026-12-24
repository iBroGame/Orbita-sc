import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { compareMethods, refineOre, type RefineryCatalog } from "../shared/refinery.ts";

const catalog = JSON.parse(
  readFileSync(path.join(process.cwd(), "data", "refinery.json"), "utf8"),
) as RefineryCatalog;

describe("refinery yield", () => {
  it("gives Dinyx a higher yield and a longer job than XCR", () => {
    const dinyx = refineOre(catalog, { oreId: "quantainium", scu: 100, stationId: "arc-l1", methodId: "dinyx" });
    const xcr = refineOre(catalog, { oreId: "quantainium", scu: 100, stationId: "arc-l1", methodId: "xcr" });
    expect(dinyx.ok && xcr.ok).toBe(true);
    expect(dinyx.yieldScu).toBeGreaterThan(xcr.yieldScu);
    expect(dinyx.minutes).toBeGreaterThan(xcr.minutes);
    expect(dinyx.net).toBe(dinyx.gross - dinyx.fee);
    expect(dinyx.volatile).toBe(true);
  });

  it("scales yield with SCU and applies the station fee modifier", () => {
    const small = refineOre(catalog, { oreId: "gold", scu: 10, stationId: "arc-l1", methodId: "ferron" });
    const large = refineOre(catalog, { oreId: "gold", scu: 40, stationId: "arc-l1", methodId: "ferron" });
    expect(large.yieldScu).toBeCloseTo(small.yieldScu * 4, 1);
    const ruin = refineOre(catalog, { oreId: "gold", scu: 40, stationId: "ruin", methodId: "ferron" });
    expect(ruin.station.feeMul).toBeLessThan(1);
    expect(ruin.fee / ruin.gross).toBeLessThan(small.fee / small.gross);
  });

  it("compares every method for the same order", () => {
    const rows = compareMethods(catalog, { oreId: "bexalite", scu: 16, stationId: "cru-l1" });
    expect(rows).toHaveLength(catalog.methods.length);
    expect(rows.every((row) => row.yieldScu > 0 && row.minutes > 0)).toBe(true);
  });

  it("uses an explicit sell price when one is supplied", () => {
    const result = refineOre(catalog, {
      oreId: "laranite",
      scu: 20,
      stationId: "hur-l1",
      methodId: "cormack",
      sellPrice: 10000,
    });
    expect(result.priceSource).toBe("input");
    expect(result.sellPrice).toBe(10000);
    expect(result.gross).toBe(Math.round(result.yieldScu * 10000));
  });
});
