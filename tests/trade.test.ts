import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildRoutesFromUex, queryRoutes, routeJumps } from "../shared/trade.ts";
import { DiskCache } from "../server/cache.ts";
import { createTradeService } from "../server/trade-service.ts";
import { loadTradeSnapshot } from "../server/datasets.ts";

describe("trade routes", () => {
  it("counts a cross-system haul as three jumps and a same-planet hop as one", () => {
    expect(
      routeJumps(
        { system: "Stanton", planet: "Hurston", cluster: "Lorville" },
        { system: "Pyro", planet: "Pyro V", cluster: "Ruin Station" },
      ),
    ).toBe(3);
    expect(
      routeJumps(
        { system: "Stanton", planet: "Hurston", cluster: "HDMS-Lathan" },
        { system: "Stanton", planet: "Hurston", cluster: "Lorville" },
      ),
    ).toBe(1);
  });

  it("builds routes from a UEX-shaped payload and filters them", () => {
    const terminals = [
      {
        id: 1,
        displayname: "HDMS-Lathan",
        star_system_name: "Stanton",
        planet_name: "Hurston",
        outpost_name: "HDMS-Lathan",
        is_available_live: 1,
      },
      {
        id: 2,
        displayname: "TDD Area 18",
        star_system_name: "Stanton",
        planet_name: "ArcCorp",
        city_name: "Area18",
        is_available_live: 1,
      },
      {
        id: 3,
        displayname: "Checkmate",
        star_system_name: "Pyro",
        planet_name: "Pyro V",
        space_station_name: "Checkmate",
        is_available_live: 1,
      },
    ];
    const prices = [
      { commodity_name: "Taranite", id_terminal: 1, price_buy: 20000, price_sell: 0, scu_buy: 50, scu_sell: 0, status_buy: 3 },
      { commodity_name: "Taranite", id_terminal: 2, price_buy: 0, price_sell: 26000, scu_buy: 0, scu_sell: 80, status_buy: 0 },
      { commodity_name: "Beryl", id_terminal: 3, price_buy: 15000, price_sell: 18000, scu_buy: 40, scu_sell: 10, status_buy: 2 },
      { commodity_name: "Beryl", id_terminal: 2, price_buy: 0, price_sell: 20000, scu_buy: 0, scu_sell: 30, status_buy: 0 },
    ];
    const routes = buildRoutesFromUex(prices, terminals);
    expect(routes.map((route) => route.commodity).sort()).toEqual(["Beryl", "Taranite"]);
    const stanton = queryRoutes(routes, { scu: 100, budget: 2_000_000, system: "stanton", maxJumps: 3, sort: "profit" });
    expect(stanton.every((route) => route.originSystem === "Stanton" && route.destinationSystem === "Stanton")).toBe(true);
    const tight = queryRoutes(routes, { scu: 100, budget: 1000, system: "any", maxJumps: 3, sort: "profit" });
    expect(tight).toHaveLength(0);
    const scaled = queryRoutes(routes, { scu: 10, budget: 500_000, system: "stanton", maxJumps: 3, sort: "profitPerScu" });
    expect(scaled[0]?.scuUsed).toBeLessThanOrEqual(10);
    expect(scaled[0]?.profit).toBe(scaled[0]!.scuUsed * scaled[0]!.profitPerScu);
  });

  it("falls back to the built-in snapshot when UEX is unreachable", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "orbita-cache-"));
    const service = createTradeService({
      cache: new DiskCache(path.join(dir, "cache.sqlite")),
      snapshot: loadTradeSnapshot(),
      fetchImpl: async () => {
        throw new Error("offline");
      },
    });
    const payload = await service.load(true);
    expect(payload.source).toBe("snapshot");
    expect(payload.stale).toBe(true);
    expect(payload.notice).toBe("upstream-unavailable");
    expect(payload.routes.length).toBeGreaterThan(0);
    const visible = queryRoutes(payload.routes, {
      scu: 46,
      budget: 5_000_000,
      system: "stanton",
      maxJumps: 2,
      sort: "profit",
    });
    expect(visible.every((route) => route.jumps <= 2 && route.originSystem === "Stanton")).toBe(true);
    expect(visible.some((route) => route.profit > 0)).toBe(true);
  });

  it("uses a live payload and then serves it from cache", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "orbita-cache-"));
    let calls = 0;
    const service = createTradeService({
      cache: new DiskCache(path.join(dir, "cache.sqlite")),
      snapshot: loadTradeSnapshot(),
      ttlMs: 60_000,
      fetchImpl: async (input) => {
        calls += 1;
        const url = String(input);
        const body = url.includes("terminals")
          ? {
              status: "ok",
              data: [
                {
                  id: 10,
                  displayname: "Everus Harbor",
                  star_system_name: "Stanton",
                  planet_name: "Hurston",
                  space_station_name: "Everus Harbor",
                  is_available_live: 1,
                },
                {
                  id: 11,
                  displayname: "TDD Area 18",
                  star_system_name: "Stanton",
                  planet_name: "ArcCorp",
                  city_name: "Area18",
                  is_available_live: 1,
                },
              ],
            }
          : {
              status: "ok",
              data: [
                { commodity_name: "Agricium", id_terminal: 10, price_buy: 8000, price_sell: 1000, scu_buy: 100, scu_sell: 0, status_buy: 4 },
                { commodity_name: "Agricium", id_terminal: 11, price_buy: 0, price_sell: 11000, scu_buy: 0, scu_sell: 90, status_buy: 0 },
              ],
            };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const live = await service.load(true);
    expect(live.source).toBe("live");
    expect(live.routes.some((route) => route.commodity === "Agricium")).toBe(true);
    expect(live.prices.Agricium).toBeGreaterThan(0);
    const again = await service.load(false);
    expect(again.source).toBe("cache");
    // prices + terminals + commodities (illegal flags), then nothing more while the cache is fresh
    expect(calls).toBe(3);
  });
});
