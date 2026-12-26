import fs from "node:fs";
import { parseActionMapsXml } from "../shared/actionmaps.ts";
import { lookupUexSell, UEX_COMMODITIES, type UexCommodityKey, type UexSellSnapshot } from "../shared/uexSell.ts";
import express, { type Express, type Request, type Response } from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { adviseMining, adviseWingForRock, analyzeFleetCapability, crackRock, crackRockWing } from "../shared/mining.ts";
import { compareMethods, refineOre } from "../shared/refinery.ts";
import { queryRoutes, type TradeQuery } from "../shared/trade.ts";
import { adviseFit, type FitRole } from "../shared/fit.ts";
import { finishPicks, rankCandidates, type AdvisorSystem } from "../shared/advisor.ts";
import { routeTerminalIds } from "../shared/trade.ts";
import { freightShips } from "../shared/ships.ts";
import { adviseOre, oreSignatures } from "../shared/ores.ts";
import { planRun, type RunMode } from "../shared/run.ts";
import { loadFit, loadMining, loadOres, loadRefinery, loadTradeShips, loadTradeSnapshot } from "./datasets.ts";
import { DiskCache } from "./cache.ts";
import { createTradeService, type TradePayload } from "./trade-service.ts";
import { adviseWithLlm } from "./llm.ts";

export interface AppOptions {
  fetchImpl?: typeof fetch;
  cacheFile?: string;
  clientDir?: string;
  uexBaseUrl?: string;
  llm?: { apiKey?: string; baseUrl?: string; model?: string; fetchImpl?: typeof fetch };
}

const ROLES = new Set<FitRole>(["pve", "pvp", "stealth", "cargo", "mining", "multicrew"]);

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const mining = loadMining();
  const refinery = loadRefinery();
  const fit = loadFit();
  const ores = loadOres();
  const tradeShips = freightShips(loadTradeShips());
  const snapshot = loadTradeSnapshot();
  const cache = new DiskCache(options.cacheFile ?? path.join(process.cwd(), "data", "cache", "orbita.sqlite"));
  const trade = createTradeService({
    fetchImpl: options.fetchImpl,
    cache,
    snapshot,
    baseUrl: options.uexBaseUrl ?? process.env.UEX_BASE_URL,
  });
  const llmFetch = options.llm?.fetchImpl;

  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  app.use((_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.use((req, res, next) => {
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "Orbita", patch: mining.patch });
  });

  app.get("/api/mining/catalog", (_req, res) => {
    res.json(mining);
  });

  app.post("/api/mining/crack", (req, res) => {
    const body = req.body ?? {};
    const result = crackRock(mining, {
      shipId: String(body.shipId ?? ""),
      laserId: String(body.laserId ?? ""),
      moduleIds: Array.isArray(body.moduleIds) ? body.moduleIds.map(String) : [],
      gadgetId: body.gadgetId ? String(body.gadgetId) : null,
      mass: Number(body.mass),
      resistance: Number(body.resistance),
      instability: Number(body.instability),
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/mining/advise", (req, res) => {
    const body = req.body ?? {};
    const mass = Number(body.mass);
    const resistance = Number(body.resistance);
    const instability = Number(body.instability);
    if (![mass, resistance, instability].every((n) => Number.isFinite(n))) {
      res.status(400).json({ ok: false, error: "bad-rock" });
      return;
    }
    const advice = adviseMining(mining, {
      mass,
      resistance,
      instability,
      shipId: body.shipId ? String(body.shipId) : null,
    });
    res.json({ ok: true, ...advice });
  });

  app.post("/api/mining/wing-crack", (req, res) => {
    const body = req.body ?? {};
    const result = crackRockWing(mining, {
      units: Array.isArray(body.units) ? body.units : [],
      gadgetId: body.gadgetId ? String(body.gadgetId) : null,
      mass: Number(body.mass),
      resistance: Number(body.resistance),
      instability: Number(body.instability),
      kind: body.kind === "deposit" ? "deposit" : "asteroid",
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/mining/wing-advise", (req, res) => {
    const body = req.body ?? {};
    const mass = Number(body.mass);
    const resistance = Number(body.resistance);
    const instability = Number(body.instability);
    if (![mass, resistance, instability].every((n) => Number.isFinite(n))) {
      res.status(400).json({ ok: false, error: "bad-rock" });
      return;
    }
    const result = adviseWingForRock(mining, {
      mass,
      resistance,
      instability,
      kind: body.kind === "deposit" ? "deposit" : "asteroid",
      fleet: Array.isArray(body.fleet) ? body.fleet : null,
    });
    res.json({ ok: true, ...result });
  });

  app.post("/api/mining/fleet-capability", (req, res) => {
    const body = req.body ?? {};
    const result = analyzeFleetCapability(mining, {
      fleet: Array.isArray(body.fleet) ? body.fleet : [],
      allowGadget: body.allowGadget !== false,
      gadgetId: body.gadgetId ? String(body.gadgetId) : undefined,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/mining/ores", (_req, res) => {
    res.json(ores);
  });

  app.get("/api/mining/ore-signatures", (req, res) => {
    const result = oreSignatures(ores, {
      oreId: String(req.query.oreId ?? ""),
      env: String(req.query.env ?? "space") as "space" | "surface",
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/mining/ore-advice", (req, res) => {
    const body = req.body ?? {};
    const result = adviseOre(ores, mining, { oreId: String(body.oreId ?? ""), shipId: String(body.shipId ?? "") });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post("/api/mining/run", (req, res) => {
    const body = req.body ?? {};
    const mode: RunMode = body.mode === "fast" ? "fast" : "slow";
    const result = planRun(ores, mining, refinery, {
      oreId: String(body.oreId ?? ""),
      shipId: String(body.shipId ?? ""),
      scu: Number(body.scu),
      mode,
      stationId: body.stationId ? String(body.stationId) : null,
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.get("/api/refinery/catalog", (_req, res) => {
    res.json(refinery);
  });

  app.post("/api/refinery/calculate", async (req, res) => {
    const body = req.body ?? {};
    const prices = trade.peekPrices();
    const ore = refinery.ores.find((item) => item.id === String(body.oreId ?? ""));
    const livePrice = ore ? prices[ore.name] : undefined;
    const result = refineOre(refinery, {
      oreId: String(body.oreId ?? ""),
      scu: Number(body.scu),
      stationId: String(body.stationId ?? ""),
      methodId: String(body.methodId ?? ""),
      sellPrice: livePrice,
    });
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    const comparisons = compareMethods(refinery, {
      oreId: result.oreId,
      scu: result.inputScu,
      stationId: result.stationId,
      sellPrice: livePrice,
    });
    res.json({
      ...result,
      priceSource: livePrice ? "uex" : result.priceSource,
      comparisons,
    });
  });

  app.get("/api/trade/ships", (_req, res) => {
    res.json({ ships: tradeShips });
  });

  app.get("/api/trade/routes", async (req, res) => {
    const query = parseTradeQuery(req, res);
    if (!query) return;
    const payload = await trade.load(req.query.refresh === "1");
    const routes = queryRoutes(payload.routes, query);
    res.json(presentTrade(payload, routes));
  });

  app.get("/api/trade/advise", async (req, res) => {
    const scu = Number(req.query.scu ?? 46);
    const budget = Number(req.query.budget ?? 1_000_000);
    const system = String(req.query.system ?? "stanton") as AdvisorSystem;
    const start = String(req.query.start ?? "").slice(0, 80);
    const allowIllegal = req.query.illegal === "1";
    if (!Number.isFinite(scu) || scu <= 0 || scu > 100000) {
      res.status(400).json({ ok: false, error: "bad-scu" });
      return;
    }
    if (!Number.isFinite(budget) || budget < 0 || budget > 1e12) {
      res.status(400).json({ ok: false, error: "bad-budget" });
      return;
    }
    if (!["stanton", "pyro", "nyx", "any"].includes(system)) {
      res.status(400).json({ ok: false, error: "bad-system" });
      return;
    }
    const payload = await trade.load(false);
    const ranked = rankCandidates(payload.routes, { scu, budget, system, start, allowIllegal }, payload.illegal, 5);
    const distances = await Promise.all(
      ranked.candidates.map(async (pick) => {
        const ids = routeTerminalIds(pick.route);
        return ids ? trade.distanceGm(ids[0], ids[1]) : null;
      }),
    );
    res.json({
      ok: true,
      source: payload.source,
      stale: payload.stale,
      notice: payload.notice,
      fetchedAt: payload.fetchedAt,
      gameVersion: payload.gameVersion,
      starts: ranked.starts,
      startFallback: ranked.startFallback,
      picks: finishPicks(ranked.candidates, distances),
    });
  });

  app.get("/api/fit/catalog", (_req, res) => {
    res.json(fit);
  });

  app.post("/api/fit/advise", async (req, res) => {
    const body = req.body ?? {};
    const shipId = String(body.shipId ?? "");
    const role = String(body.role ?? "") as FitRole;
    const budget = Number(body.budget);
    const lang = body.lang === "ru" ? "ru" : "en";
    if (!fit.ships.some((ship) => ship.id === shipId)) {
      res.status(400).json({ ok: false, error: "unknown-ship" });
      return;
    }
    if (!ROLES.has(role) || !Number.isFinite(budget) || budget < 0) {
      res.status(400).json({ ok: false, error: "bad-request" });
      return;
    }
    const llmResult = await adviseWithLlm(fit, { shipId, role, budget, lang }, {
      apiKey: options.llm?.apiKey ?? process.env.LLM_API_KEY,
      baseUrl: options.llm?.baseUrl ?? process.env.LLM_BASE_URL,
      model: options.llm?.model ?? process.env.LLM_MODEL,
      fetchImpl: llmFetch,
    });
    if (llmResult) {
      res.json(llmResult);
      return;
    }
    res.json(adviseFit(fit, { shipId, role, budget }));
  });

  const clientDir = options.clientDir ?? path.join(process.cwd(), "dist", "client");
  if (existsSync(clientDir)) {
    app.use(express.static(clientDir, { index: false, maxAge: "1h" }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDir, "index.html"), (error) => {
        if (error) next();
      });
    });
  }

  
  app.post("/api/bridge/actionmaps", (req, res) => {
    const xml = typeof req.body?.xml === "string" ? req.body.xml : "";
    if (!xml.trim()) {
      res.status(400).json({ error: "Missing actionmaps.xml content" });
      return;
    }
    res.json({ ok: true, ...parseActionMapsXml(xml) });
  });

  app.get("/api/uex/sell/:key", async (req, res) => {
    const key = String(req.params.key || "").toLowerCase() as UexCommodityKey;
    if (!UEX_COMMODITIES.some((c) => c.key === key)) {
      res.status(404).json({ error: "Unknown commodity key" });
      return;
    }
    const snapPath = path.resolve(process.cwd(), "data/uex-sell-snapshot.json");
    const snap = JSON.parse(fs.readFileSync(snapPath, "utf8")) as UexSellSnapshot;
    const result = await lookupUexSell(key, snap, { limit: 5 });
    res.json({ ok: true, ...result });
  });

  return app;
}

function parseTradeQuery(req: Request, res: Response): TradeQuery | null {
  const scu = Number(req.query.scu ?? 46);
  const budget = Number(req.query.budget ?? 500000);
  const systemRaw = String(req.query.system ?? "stanton");
  const maxJumps = Number(req.query.maxJumps ?? 3);
  const sortRaw = String(req.query.sort ?? "profit");
  if (!Number.isFinite(scu) || scu <= 0 || scu > 100000) {
    res.status(400).json({ ok: false, error: "bad-scu" });
    return null;
  }
  if (!Number.isFinite(budget) || budget < 0) {
    res.status(400).json({ ok: false, error: "bad-budget" });
    return null;
  }
  if (systemRaw !== "stanton" && systemRaw !== "pyro" && systemRaw !== "any") {
    res.status(400).json({ ok: false, error: "bad-system" });
    return null;
  }
  if (!Number.isFinite(maxJumps) || maxJumps < 0 || maxJumps > 3) {
    res.status(400).json({ ok: false, error: "bad-jumps" });
    return null;
  }
  if (sortRaw !== "profit" && sortRaw !== "profitPerScu") {
    res.status(400).json({ ok: false, error: "bad-sort" });
    return null;
  }
  return { scu, budget, system: systemRaw, maxJumps, sort: sortRaw };
}

function presentTrade(payload: TradePayload, routes: ReturnType<typeof queryRoutes>) {
  return {
    ok: true,
    source: payload.source,
    stale: payload.stale,
    notice: payload.notice,
    fetchedAt: payload.fetchedAt,
    gameVersion: payload.gameVersion,
    count: routes.length,
    routes: routes.slice(0, 80),
  };
}
