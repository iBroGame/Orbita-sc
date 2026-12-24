import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { adviceHint, adviseTrade, estimateMinutes, finishPicks, rankCandidates } from "../shared/advisor.ts";
import { annotateFreight, freightClass, freightShips, isFreightRole, type TradeShip, type UexVehicle } from "../shared/ships.ts";
import { routeTerminalIds, type RouteTemplate } from "../shared/trade.ts";
import { loadTradeShips } from "../server/datasets.ts";
import { createApp } from "../server/app.ts";

function route(partial: Partial<RouteTemplate>): RouteTemplate {
  return {
    id: "x-1-2",
    commodity: "Laranite",
    originName: "HDMS-Lathan",
    originSystem: "Stanton",
    originPlanet: "Hurston",
    destinationName: "Area18",
    destinationSystem: "Stanton",
    destinationPlanet: "ArcCorp",
    priceBuy: 10_000,
    priceSell: 13_000,
    scuAvailable: 500,
    jumps: 2,
    distanceGm: 40,
    ...partial,
  };
}

describe("freight ships for the Trade tab", () => {
  it("keeps declared haulers and drops fighters with a hold", () => {
    expect(isFreightRole("Light Freight / Medium Fighter")).toBe(true);
    expect(isFreightRole("Medium Freight / Gun Ship")).toBe(true);
    expect(isFreightRole("Heavy Fighter")).toBe(false);
    expect(isFreightRole("Medium Mining")).toBe(false);

    const base = (id: string, name: string, scu: number): TradeShip => ({ id, name, maker: "", scu, role: "multi" });
    const uex = [
      { name_full: "Drake Cutlass Black", uuid: "c", is_cargo: 0, is_military: 1 },
      { name_full: "Aegis Retaliator", uuid: "r", is_cargo: 1, is_military: 1 },
      { name_full: "MISC Hull D", uuid: "", is_cargo: 1, is_concept: 1 },
      { name_full: "Esperia Stinger", uuid: "", is_cargo: 0 },
    ] as unknown as UexVehicle[];
    const wiki = [
      { uuid: "c", name: "Cutlass Black", game_name: "Drake Cutlass Black", role: "Light Freight / Medium Fighter" },
      { uuid: "r", name: "Retaliator", game_name: "Aegis Retaliator", role: "Modular" },
    ];
    const out = annotateFreight(
      [
        base("drake-cutlass-black", "Drake Cutlass Black", 46),
        base("aegis-retaliator", "Aegis Retaliator", 74),
        base("misc-hull-d", "MISC Hull D", 6912),
        base("esperia-stinger", "Esperia Stinger", 0),
      ],
      uex,
      wiki,
    );
    expect(freightShips(out).map((s) => s.id)).toEqual(["drake-cutlass-black", "misc-hull-d"]);
    expect(out[0].cigRole).toBe("Light Freight / Medium Fighter");
    expect(freightClass(out[0])).toBe("light");
  });

  it("ships a freight-only list with the usual haulers in it", () => {
    const ships = freightShips(loadTradeShips());
    const ids = new Set(ships.map((s) => s.id));
    for (const id of ["drake-cutlass-black", "crusader-c2-hercules-starlifter", "misc-freelancer-max", "drake-caterpillar", "misc-hull-a", "rsi-galaxy"]) {
      expect(ids.has(id), id).toBe(true);
    }
    for (const id of ["anvil-f7a-hornet-mk-ii", "aegis-gladius", "misc-prospector", "anvil-paladin"]) expect(ids.has(id), id).toBe(false);
    expect(ships.every((s) => s.scu > 0)).toBe(true);
  });
});

describe("trade advisor", () => {
  it("fills by cargo, budget or stock and never invents a price", () => {
    const routes = [
      route({ id: "a-1-2", commodity: "Laranite", priceBuy: 10_000, priceSell: 13_000 }),
      route({ id: "b-3-4", commodity: "Gold", priceBuy: 50_000, priceSell: 56_000 }),
      route({ id: "c-5-6", commodity: "Agricium", priceBuy: 2_000, priceSell: 2_900, scuAvailable: 10 }),
    ];
    const res = adviseTrade(routes, { scu: 46, budget: 1_000_000, system: "stanton" }, []);
    const by = Object.fromEntries(res.picks.map((p) => [p.route.commodity, p]));
    expect(by.Laranite.scuUsed).toBe(46);
    expect(by.Laranite.limitedBy).toBe("cargo");
    expect(by.Laranite.profit).toBe(46 * 3000);
    expect(by.Gold.scuUsed).toBe(20);
    expect(by.Gold.limitedBy).toBe("budget");
    expect(by.Agricium.limitedBy).toBe("stock");
    expect(res.picks[0].route.commodity).toBe("Laranite");
    expect(res.picks.every((p) => p.minutes === null && p.profitPerHour === null)).toBe(true);
  });

  it("hides illegal goods unless asked and flags Pyro", () => {
    const routes = [
      route({ id: "w-1-2", commodity: "WiDoW", priceBuy: 1000, priceSell: 9000 }),
      route({ id: "p-3-4", commodity: "Bexalite", originSystem: "Pyro", destinationSystem: "Pyro", originPlanet: "Bloom", destinationPlanet: "Pyro V" }),
    ];
    const safe = adviseTrade(routes, { scu: 46, budget: 1_000_000, system: "any" }, ["WiDoW"]);
    expect(safe.picks.map((p) => p.route.commodity)).toEqual(["Bexalite"]);
    expect(safe.picks[0].risks).toContain("pyro");
    const all = adviseTrade(routes, { scu: 46, budget: 1_000_000, system: "any", allowIllegal: true }, ["WiDoW"]);
    expect(all.picks[0].route.commodity).toBe("WiDoW");
    expect(all.picks[0].risks).toContain("illegal");
  });

  it("prefers routes from the chosen start and falls back when none", () => {
    const routes = [
      route({ id: "a-1-2", commodity: "Laranite", originPlanet: "Hurston", priceSell: 15_000 }),
      route({ id: "b-3-4", commodity: "Titanium", originPlanet: "microTech", priceSell: 11_000 }),
    ];
    const local = rankCandidates(routes, { scu: 46, budget: 1e6, system: "stanton", start: "microTech" }, []);
    expect(local.candidates.map((c) => c.route.commodity)).toEqual(["Titanium"]);
    expect(local.starts).toEqual(["Hurston", "microTech"]);
    const none = rankCandidates(routes, { scu: 46, budget: 1e6, system: "stanton", start: "Crusader" }, []);
    expect(none.startFallback).toBe(true);
    expect(none.candidates).toHaveLength(2);
  });

  it("estimates time only from a real distance and writes a Russian hint", () => {
    const ranked = rankCandidates([route({})], { scu: 46, budget: 1_000_000, system: "stanton" }, []);
    const [pick] = finishPicks(ranked.candidates, [30]);
    expect(pick.minutes).toBe(estimateMinutes(30, 46, false));
    expect(pick.profitPerHour).toBe(Math.round((pick.profit * 60) / pick.minutes!));
    const hint = adviceHint(pick, "Cutlass Black", 1_000_000, "ru");
    expect(hint).toMatch(/^С Cutlass Black и 1\s000\s000 aUEC: возьми 46 SCU Laranite на HDMS-Lathan \(Hurston\), продай на Area18 \(ArcCorp\) — ~138\s000 aUEC за рейс/);
    expect(adviceHint(pick, "Cutlass Black", 1_000_000, "en")).toContain("per run");
  });

  it("reads terminal ids from new and old route ids", () => {
    expect(routeTerminalIds(route({ id: "gold-12-34" }))).toEqual([12, 34]);
    expect(routeTerminalIds(route({ id: "gold-12-34", originTerminalId: 5, destinationTerminalId: 6 }))).toEqual([5, 6]);
  });
});

let server: Server | null = null;
afterEach(async () => {
  if (!server) return;
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = null;
});

describe("advisor API", () => {
  it("answers from the snapshot when UEX is down, with no time estimate", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "orbita-adv-"));
    const app = createApp({
      fetchImpl: async () => {
        throw new Error("offline");
      },
      cacheFile: path.join(dir, "cache.sqlite"),
    });
    server = app.listen(0);
    await new Promise<void>((resolve) => server?.once("listening", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    const base = `http://127.0.0.1:${address.port}`;
    const res = await fetch(`${base}/api/trade/advise?scu=46&budget=1000000&system=stanton`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: string; picks: Array<{ scuUsed: number; profit: number; minutes: number | null }> };
    expect(body.source).toBe("snapshot");
    expect(body.picks.length).toBeGreaterThan(0);
    expect(body.picks.length).toBeLessThanOrEqual(5);
    for (const pick of body.picks) {
      expect(pick.scuUsed).toBeLessThanOrEqual(46);
      expect(pick.profit).toBeGreaterThan(0);
      expect(pick.minutes).toBeNull();
    }
    const bad = await fetch(`${base}/api/trade/advise?scu=0`);
    expect(bad.status).toBe(400);
    const ships = (await (await fetch(`${base}/api/trade/ships`)).json()) as { ships: Array<{ freight?: boolean }> };
    expect(ships.ships.length).toBe(39);
    expect(ships.ships.every((s) => s.freight)).toBe(true);
  });
});
