import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  getCommoditiesByCategory,
  lookupUexSell,
  normalizeUexPriceRows,
  uexDemandLevel,
  type UexSellSnapshot,
} from "../shared/uexSell.ts";

const snapshot = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "data/uex-sell-snapshot.json"), "utf8"),
) as UexSellSnapshot;

describe("UEX Where to Sell lookup", () => {
  it("has populated snapshot terminals for all mining and salvage commodities", () => {
    const mining = getCommoditiesByCategory("mining");
    const salvage = getCommoditiesByCategory("salvage");
    expect(mining.length).toBeGreaterThanOrEqual(7);
    expect(salvage.map((c) => c.key)).toEqual(["rmc", "cmat"]);
    for (const c of [...mining, ...salvage]) {
      const entry = snapshot.commodities[c.key];
      expect(entry, c.key).toBeDefined();
      expect(entry.terminals.length, c.key).toBeGreaterThan(0);
      expect(entry.terminals[0].priceSell).toBeGreaterThan(0);
    }
  });

  it("sorts sell terminals by price descending and deduplicates terminal codes", () => {
    const rows = normalizeUexPriceRows([
      { terminal_name: "Low TDD", terminal_code: "LOW", star_system_name: "Stanton", planet_name: "Hurston", price_sell: 5000, status_sell: 3 },
      { terminal_name: "Zero", terminal_code: "ZERO", price_sell: 0 },
      { terminal_name: "Top TDD", terminal_code: "TOP", star_system_name: "Stanton", planet_name: "Crusader", city_name: "Orison", price_sell: 170000, status_sell: 1, scu_sell_stock: 13 },
      { terminal_name: "Top TDD Dup", terminal_code: "TOP", star_system_name: "Stanton", planet_name: "Crusader", price_sell: 160000, status_sell: 1 },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].terminalName).toBe("Top TDD");
    expect(rows[0].location).toBe("Stanton · Crusader · Orison");
    expect(uexDemandLevel(rows[0].statusSell)).toBe("high");
    expect(uexDemandLevel(4)).toBe("normal");
    expect(uexDemandLevel(6)).toBe("low");
  });

  it("returns live data when UEX responds and falls back to snapshot on network error", async () => {
    const liveRes = await lookupUexSell("rmc", snapshot, {
      fetcher: async () => ({
        ok: true,
        json: async () => ({
          data: [
            {
              terminal_name: "Live TDD Orison",
              terminal_code: "TDORI",
              star_system_name: "Stanton",
              planet_name: "Crusader",
              city_name: "Orison",
              price_sell: 14250,
              status_sell: 1,
              scu_sell_stock: 20,
            },
          ],
        }),
      }),
    });
    expect(liveRes.source).toBe("live");
    expect(liveRes.terminals[0].terminalName).toBe("Live TDD Orison");
    expect(liveRes.terminals[0].priceSell).toBe(14250);

    const fallbackRes = await lookupUexSell("quantainium", snapshot, {
      fetcher: async () => {
        throw new Error("offline");
      },
    });
    expect(fallbackRes.source).toBe("snapshot");
    expect(fallbackRes.terminals.length).toBeGreaterThan(0);
    expect(fallbackRes.terminals[0].priceSell).toBeGreaterThan(0);
  });
});
