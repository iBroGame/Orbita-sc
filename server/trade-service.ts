import type { RouteTemplate } from "../shared/trade.ts";
import {
  buildRoutesFromUex,
  commoditySellPrices,
  ILLEGAL_COMMODITIES_FALLBACK,
  illegalCommodities,
} from "../shared/trade.ts";
import type { DiskCache } from "./cache.ts";
import type { TradeSnapshot } from "./datasets.ts";

export interface TradePayload {
  routes: RouteTemplate[];
  prices: Record<string, number>;
  /** Commodity names flagged illegal by UEX (live list, or the built-in fallback). */
  illegal: string[];
  fetchedAt: string | null;
  source: "live" | "cache" | "snapshot";
  stale: boolean;
  notice: string | null;
  gameVersion: string | null;
}

interface CachedBody {
  routes: RouteTemplate[];
  prices: Record<string, number>;
  illegal?: string[];
  fetchedAt: string;
}

export interface TradeServiceOptions {
  fetchImpl?: typeof fetch;
  cache: DiskCache;
  snapshot: TradeSnapshot;
  ttlMs?: number;
  baseUrl?: string;
  timeoutMs?: number;
}

const CACHE_KEY = "uex:trade";
const DIST_PREFIX = "uex:dist:";
/** Distances between terminals do not move between patches; keep them a week. */
const DIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function createTradeService(options: TradeServiceOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const ttlMs = options.ttlMs ?? 30 * 60 * 1000;
  const baseUrl = (options.baseUrl ?? "https://api.uexcorp.uk/2.0").replace(/\/$/, "");
  const timeoutMs = options.timeoutMs ?? 20000;
  let inflight: Promise<TradePayload> | null = null;

  async function pullLive(): Promise<CachedBody> {
    const headers = { accept: "application/json", "user-agent": "Orbita/0.1 (+https://orbitasc.com)" };
    const [pricesRes, terminalsRes, commoditiesRes] = await Promise.all([
      fetchImpl(`${baseUrl}/commodities_prices_all`, { headers, signal: AbortSignal.timeout(timeoutMs) }),
      fetchImpl(`${baseUrl}/terminals`, { headers, signal: AbortSignal.timeout(timeoutMs) }),
      fetchImpl(`${baseUrl}/commodities`, { headers, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null),
    ]);
    if (!pricesRes.ok || !terminalsRes.ok) {
      throw new Error(`uex ${pricesRes.status}/${terminalsRes.status}`);
    }
    const pricesJson = (await pricesRes.json()) as { status?: string; data?: unknown[] };
    const terminalsJson = (await terminalsRes.json()) as { status?: string; data?: unknown[] };
    if (pricesJson.status !== "ok" || terminalsJson.status !== "ok" || !pricesJson.data || !terminalsJson.data) {
      throw new Error("uex payload");
    }
    const routes = buildRoutesFromUex(pricesJson.data, terminalsJson.data);
    if (routes.length === 0) throw new Error("uex empty");
    let illegal = ILLEGAL_COMMODITIES_FALLBACK;
    try {
      if (commoditiesRes?.ok) {
        const json = (await commoditiesRes.json()) as { status?: string; data?: unknown[] };
        const live = json.status === "ok" && json.data ? illegalCommodities(json.data) : [];
        if (live.length > 0) illegal = live;
      }
    } catch {
      /* keep the fallback list */
    }
    return {
      routes,
      prices: commoditySellPrices(pricesJson.data),
      illegal,
      fetchedAt: new Date().toISOString(),
    };
  }

  function fromCache(entryBody: string, stale: boolean): TradePayload {
    const parsed = JSON.parse(entryBody) as CachedBody;
    return {
      routes: parsed.routes,
      prices: parsed.prices ?? {},
      illegal: parsed.illegal ?? ILLEGAL_COMMODITIES_FALLBACK,
      fetchedAt: parsed.fetchedAt,
      source: "cache",
      stale,
      notice: stale ? "stale-cache" : null,
      gameVersion: options.snapshot.gameVersion,
    };
  }

  function fromSnapshot(): TradePayload {
    return {
      routes: options.snapshot.routes,
      prices: {},
      illegal: ILLEGAL_COMMODITIES_FALLBACK,
      fetchedAt: options.snapshot.generatedAt,
      source: "snapshot",
      stale: true,
      notice: "upstream-unavailable",
      gameVersion: options.snapshot.gameVersion,
    };
  }

  async function load(force = false): Promise<TradePayload> {
    const cached = options.cache.get(CACHE_KEY);
    if (!force && cached && Date.now() - cached.fetchedAt < ttlMs) {
      return fromCache(cached.body, false);
    }
    if (inflight) return inflight;
    inflight = (async () => {
      try {
        const live = await pullLive();
        options.cache.set(CACHE_KEY, JSON.stringify(live), Date.parse(live.fetchedAt));
        return {
          routes: live.routes,
          prices: live.prices,
          illegal: live.illegal ?? ILLEGAL_COMMODITIES_FALLBACK,
          fetchedAt: live.fetchedAt,
          source: "live" as const,
          stale: false,
          notice: null,
          gameVersion: options.snapshot.gameVersion,
        };
      } catch {
        if (cached) return fromCache(cached.body, true);
        return fromSnapshot();
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  function peekPrices(): Record<string, number> {
    const entry = options.cache.get(CACHE_KEY);
    if (!entry) return {};
    try {
      const parsed = JSON.parse(entry.body) as CachedBody;
      return parsed.prices ?? {};
    } catch {
      return {};
    }
  }

  /**
   * Real quantum distance (Gm) between two terminals from UEX /terminals_distances, cached on disk.
   * Returns null when UEX does not know the pair or does not answer; callers then show no per-hour figure.
   */
  async function distanceGm(origin: number, destination: number): Promise<number | null> {
    const key = `${DIST_PREFIX}${origin}-${destination}`;
    const cached = options.cache.get(key);
    if (cached && Date.now() - cached.fetchedAt < DIST_TTL_MS) {
      const value = Number(cached.body);
      return Number.isFinite(value) && value > 0 ? value : null;
    }
    try {
      const res = await fetchImpl(
        `${baseUrl}/terminals_distances?id_terminal_origin=${origin}&id_terminal_destination=${destination}`,
        { headers: { accept: "application/json", "user-agent": "Orbita/0.1 (+https://orbitasc.com)" }, signal: AbortSignal.timeout(8000) },
      );
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { status?: string; data?: { distance?: unknown } | null };
      const value = Number(json.data?.distance);
      const ok = json.status === "ok" && Number.isFinite(value) && value > 0;
      options.cache.set(key, ok ? String(value) : "0");
      return ok ? value : null;
    } catch {
      return cached ? Number(cached.body) || null : null;
    }
  }

  return { load, peekPrices, distanceGm };
}
