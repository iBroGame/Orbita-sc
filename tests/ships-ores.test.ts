import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../server/app.ts";
import { loadFit, loadMining, loadOres, loadTradeShips } from "../server/datasets.ts";
import { adviseFit } from "../shared/fit.ts";
import { adviseOre, oreSignatures } from "../shared/ores.ts";
import { en } from "../client/src/i18n/en";
import { ru } from "../client/src/i18n/ru";

const mining = loadMining();
const ores = loadOres();

describe("ship catalogs", () => {
  it("lists the full trade catalog with makers, roles and real SCU", () => {
    const ships = loadTradeShips();
    expect(ships.length).toBeGreaterThanOrEqual(150);
    expect(new Set(ships.map((ship) => ship.id)).size).toBe(ships.length);
    const byName = (name: string) => ships.find((ship) => ship.name === name);
    expect(byName("MISC Hull C")?.scu).toBe(4608);
    expect(byName("Argo RAFT")?.scu).toBe(192);
    expect(byName("Drake Caterpillar")?.scu).toBe(576);
    expect(ships.every((ship) => ship.maker && ship.role)).toBe(true);
  });

  it("gives the RSI Galaxy a hangar-only hold and a Cargo Module hold of 720 SCU", () => {
    const galaxy = loadTradeShips().find((ship) => ship.id === "rsi-galaxy");
    expect(galaxy?.scu).toBe(64);
    expect(galaxy?.modules?.map((mod) => [mod.id, mod.scu])).toEqual([
      ["base", 64],
      ["cargo", 720],
    ]);
    const fitGalaxy = loadFit().ships.find((ship) => ship.id === "galaxy");
    expect(fitGalaxy?.modules?.find((mod) => mod.id === "cargo")?.scu).toBe(720);
    expect(fitGalaxy?.hardpoints.filter((slot) => slot.type === "weapon" && slot.size === 5)).toHaveLength(6);
  });

  it("has at least 40 fit ships and every one fits inside the component catalog", () => {
    const fit = loadFit();
    expect(fit.ships.length).toBeGreaterThanOrEqual(40);
    const ids = fit.ships.map((ship) => ship.id);
    expect(ids).toEqual(
      expect.arrayContaining(["avenger-titan", "caterpillar", "hull-a", "starlancer-max", "zeus-mk2-cl", "vulture", "redeemer", "carrack", "400i", "raft", "hammerhead"]),
    );
    for (const ship of fit.ships) {
      for (const slot of ship.hardpoints) {
        const ok = fit.components.some((item) => item.type === slot.type && item.size === slot.size);
        expect(ok, `${ship.id}:${slot.id}`).toBe(true);
      }
      expect(adviseFit(fit, { shipId: ship.id, role: "pve", budget: 8_000_000 }).ok).toBe(true);
    }
  });
});

describe("ore signatures and clusters", () => {
  it("scans Quantainium as the Primary rock with 3170 x n clusters in open space", () => {
    const result = oreSignatures(ores, { oreId: "quantainium", env: "space" });
    expect(result.ok).toBe(true);
    const primary = result.rows.find((row) => row.role === "primary");
    expect(primary?.base).toBe(3170);
    expect(primary?.clusters.map((cell) => [cell.n, cell.rs])).toEqual([
      [1, 3170],
      [2, 6340],
      [3, 9510],
      [4, 12680],
      [5, 15850],
      [6, 19020],
      [8, 25360],
    ]);
    expect(primary?.clusters.find((cell) => cell.n === 3)?.rare).toBe(true);
    expect(primary?.clusters.find((cell) => cell.n === 2)?.rare).toBe(false);
  });

  it("lists the rocks where an ore is Secondary", () => {
    const gold = oreSignatures(ores, { oreId: "gold", env: "space" });
    const secondary = gold.rows.filter((row) => row.role === "secondary").map((row) => row.rockName);
    expect(secondary).toEqual(expect.arrayContaining(["Savrilium", "Borase", "Bexalite"]));
    const beryl = oreSignatures(ores, { oreId: "beryl", env: "space" });
    expect(beryl.rows.filter((row) => row.role === "secondary").map((row) => row.rockName)).toContain("Quantainium");
  });

  it("uses size-only ground deposits on planets and moons", () => {
    const hadanite = oreSignatures(ores, { oreId: "hadanite", env: "surface" });
    expect(hadanite.rows[0].base).toBe(3000);
    expect(hadanite.rows[0].clusters.at(-1)?.rs).toBe(24000);
    const feynmaline = oreSignatures(ores, { oreId: "feynmaline", env: "surface" });
    expect(feynmaline.rows[0].base).toBe(4000);
    const gold = oreSignatures(ores, { oreId: "gold", env: "surface" });
    expect(gold.rows.map((row) => row.base)).toEqual([3000, 4000]);
    expect(oreSignatures(ores, { oreId: "hadanite", env: "space" }).notes).toContain("ground-only");
    expect(oreSignatures(ores, { oreId: "nope", env: "space" }).ok).toBe(false);
  });

  it("advises a loadout and a tactic for every ore on every mining ship", () => {
    for (const ship of mining.ships) {
      const list = ship.role === "deposit" ? mining.signatures.filter((row) => row.kind === "deposit" && row.oreId === null).map((row) => row.id) : ores.shipOres.map((ore) => ore.id);
      for (const oreId of list) {
        const advice = adviseOre(ores, mining, { oreId, shipId: ship.id });
        expect(advice.ok, `${ship.id}:${oreId}`).toBe(true);
        expect(advice.tips.length).toBeGreaterThan(0);
        expect(advice.typical || advice.hard || advice.closest, `${ship.id}:${oreId}`).toBeTruthy();
      }
    }
    const iron = adviseOre(ores, mining, { oreId: "iron", shipId: "prospector" });
    expect(iron.typical?.crack.verdict).toBe("easy");
    expect(adviseOre(ores, mining, { oreId: "iron", shipId: "roc" }).error).toBe("ore-not-for-ship");
    const quant = adviseOre(ores, mining, { oreId: "quantainium", shipId: "mole" });
    expect(quant.tips.map((tip) => tip.key)).toEqual(expect.arrayContaining(["veryUnstable", "quantainium", "secondary", "mole"]));
  });

  it("translates every tactic tip and cluster note in both languages", () => {
    const keys = Object.keys(en.mining.ore.tips);
    expect(Object.keys(ru.mining.ore.tips)).toEqual(keys);
    for (const dict of [en, ru]) {
      expect(dict.mining.clusters.env.space).toBeTruthy();
      expect(dict.mining.clusters.env.surface).toBeTruthy();
    }
    expect(ru.mining.clusters.role.primary).toBe("Основная");
    expect(ru.mining.clusters.role.secondary).toBe("Дополнительная");
  });
});

describe("ship and ore HTTP routes", () => {
  it("serves the ship list, the Galaxy modules and the ore endpoints", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "orbita-ships-"));
    const app = createApp({
      fetchImpl: async () => {
        throw new Error("offline");
      },
      cacheFile: path.join(dir, "cache.sqlite"),
      llm: { apiKey: "", fetchImpl: async () => new Response("no", { status: 500 }) },
    });
    const server: Server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const ships = (await (await fetch(`${base}/api/trade/ships`)).json()) as { ships: Array<{ id: string; scu: number; modules?: Array<{ scu: number }> }> };
      // Trade tab lists only declared haulers (CIG Freight/Cargo role), not every ship with a hold.
      expect(ships.ships.length).toBeGreaterThanOrEqual(30);
      expect(ships.ships.find((ship) => ship.id === "rsi-galaxy")?.modules?.map((mod) => mod.scu)).toEqual([64, 720]);

      const sig = await fetch(`${base}/api/mining/ore-signatures?oreId=bexalite&env=space`);
      expect(sig.status).toBe(200);
      const sigBody = (await sig.json()) as { rows: Array<{ role: string; base: number }> };
      expect(sigBody.rows[0]).toMatchObject({ role: "primary", base: 3600 });

      const advice = await fetch(`${base}/api/mining/ore-advice`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ oreId: "taranite", shipId: "golem" }),
      });
      expect(advice.status).toBe(200);
      const bad = await fetch(`${base}/api/mining/ore-advice`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ oreId: "taranite", shipId: "roc" }),
      });
      expect(bad.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
