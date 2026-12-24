import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { createApp } from "../server/app.ts";

let server: Server | null = null;

afterEach(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => {
    server?.close((error) => (error ? reject(error) : resolve()));
  });
  server = null;
});

async function listen(fetchImpl?: typeof fetch): Promise<string> {
  const dir = mkdtempSync(path.join(tmpdir(), "orbita-api-"));
  const app = createApp({
    fetchImpl:
      fetchImpl ??
      (async () => {
        throw new Error("offline");
      }),
    cacheFile: path.join(dir, "cache.sqlite"),
    llm: { apiKey: "", fetchImpl: async () => new Response("no", { status: 500 }) },
  });
  server = app.listen(0);
  await new Promise<void>((resolve) => server?.once("listening", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  return `http://127.0.0.1:${address.port}`;
}

describe("HTTP API", () => {
  it("serves calculators, the trade fallback, and the fit optimizer", async () => {
    const base = await listen();
    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);

    const crack = await fetch(`${base}/api/mining/crack`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        shipId: "prospector",
        laserId: "arbor-mh1",
        moduleIds: [],
        gadgetId: null,
        mass: 1800,
        resistance: 22,
        instability: 12,
      }),
    });
    expect(crack.status).toBe(200);
    const crackBody = (await crack.json()) as { verdict: string };
    expect(crackBody.verdict).toBe("easy");

    const advise = await fetch(`${base}/api/mining/advise`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mass: 2200, resistance: 64, instability: 30, shipId: "mole" }),
    });
    expect(advise.status).toBe(200);
    const adviseBody = (await advise.json()) as { recommendations: Array<{ crack: { verdict: string } }> };
    expect(adviseBody.recommendations.length).toBeGreaterThan(0);

    const refine = await fetch(`${base}/api/refinery/calculate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ oreId: "quantainium", scu: 32, stationId: "hur-l2", methodId: "ferron" }),
    });
    expect(refine.status).toBe(200);
    const refineBody = (await refine.json()) as { net: number; comparisons: unknown[] };
    expect(refineBody.net).toBeGreaterThan(0);
    expect(refineBody.comparisons.length).toBe(9);

    const trade = await fetch(`${base}/api/trade/routes?scu=46&budget=5000000&system=stanton&maxJumps=3&sort=profit`);
    expect(trade.status).toBe(200);
    const tradeBody = (await trade.json()) as { source: string; routes: Array<{ profit: number }> };
    expect(tradeBody.source).toBe("snapshot");
    expect(tradeBody.routes.length).toBeGreaterThan(0);
    expect(tradeBody.routes[0].profit).toBeGreaterThan(0);

    const fit = await fetch(`${base}/api/fit/advise`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shipId: "f7a-mk2", role: "pvp", budget: 4000000, lang: "ru" }),
    });
    expect(fit.status).toBe(200);
    const fitBody = (await fit.json()) as { source: string; stats: { cost: number; burstDps: number } };
    expect(fitBody.source).toBe("optimizer");
    expect(fitBody.stats.cost).toBeLessThanOrEqual(4_000_000);
    expect(fitBody.stats.burstDps).toBeGreaterThan(0);
  });
});
