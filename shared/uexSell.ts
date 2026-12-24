export type UexCommodityCategory = "mining" | "salvage";

export type UexCommodityKey =
  | "quantainium"
  | "bexalite"
  | "gold"
  | "borase"
  | "taranite"
  | "agricium"
  | "laranite"
  | "rmc"
  | "cmat";

export interface UexCommodityDef {
  key: UexCommodityKey;
  id: number;
  code: string;
  name: string;
  nameRu: string;
  category: UexCommodityCategory;
}

export const UEX_COMMODITIES: readonly UexCommodityDef[] = [
  { key: "quantainium", id: 58, code: "QUAN", name: "Quantainium", nameRu: "Квантаниум", category: "mining" },
  { key: "bexalite", id: 13, code: "BEXA", name: "Bexalite", nameRu: "Бексалит", category: "mining" },
  { key: "gold", id: 33, code: "GOLD", name: "Gold", nameRu: "Золото", category: "mining" },
  { key: "borase", id: 15, code: "BORA", name: "Borase", nameRu: "Бораз", category: "mining" },
  { key: "taranite", id: 73, code: "TARA", name: "Taranite", nameRu: "Таранит", category: "mining" },
  { key: "agricium", id: 1, code: "AGRI", name: "Agricium", nameRu: "Агрициум", category: "mining" },
  { key: "laranite", id: 47, code: "LARA", name: "Laranite", nameRu: "Ларанит", category: "mining" },
  { key: "rmc", id: 63, code: "RMC", name: "Recycled Material Composite", nameRu: "RMC (обшивка)", category: "salvage" },
  { key: "cmat", id: 19, code: "CMAT", name: "Construction Materials", nameRu: "Стройматериалы (CMAT)", category: "salvage" },
] as const;

export interface UexSellTerminal {
  terminalName: string;
  terminalCode: string;
  system: string;
  planet: string;
  location: string;
  priceSell: number;
  scuStock: number;
  scuSell: number;
  statusSell: number;
  gameVersion: string;
  dateModified: number;
}

export interface UexSnapshotEntry {
  key: UexCommodityKey;
  id: number;
  code: string;
  name: string;
  category: UexCommodityCategory;
  terminals: UexSellTerminal[];
}

export interface UexSellSnapshot {
  fetchedAt: string;
  source: string;
  commodities: Record<string, UexSnapshotEntry>;
}

export interface UexSellResult {
  key: UexCommodityKey;
  source: "live" | "cache" | "snapshot";
  fetchedAt: string;
  terminals: UexSellTerminal[];
}

export interface RawUexPriceRow {
  terminal_name?: string | null;
  terminal_code?: string | null;
  star_system_name?: string | null;
  planet_name?: string | null;
  orbit_name?: string | null;
  moon_name?: string | null;
  city_name?: string | null;
  space_station_name?: string | null;
  outpost_name?: string | null;
  price_sell?: number | null;
  scu_sell_stock?: number | null;
  scu_sell?: number | null;
  status_sell?: number | null;
  game_version?: string | null;
  date_modified?: number | null;
}

export function uexDemandLevel(statusSell: number): "high" | "normal" | "low" | "unknown" {
  // UEX status_sell: 1 = out of stock (high demand to buy from player), 2 = very low, 3 = low, 4 = medium, 5+ = high stock (low demand)
  if (statusSell <= 0) return "unknown";
  if (statusSell <= 2) return "high";
  if (statusSell <= 4) return "normal";
  return "low";
}

export function normalizeUexPriceRows(rows: readonly RawUexPriceRow[], limit = 5): UexSellTerminal[] {
  const sellable = rows
    .filter((row) => typeof row.price_sell === "number" && row.price_sell > 0)
    .map((row) => {
      const parts = [
        row.star_system_name,
        row.planet_name || row.orbit_name,
        row.moon_name,
        row.city_name || row.space_station_name || row.outpost_name,
      ].filter((p): p is string => Boolean(p && p.trim()));

      const dedup: string[] = [];
      for (const p of parts) {
        if (dedup.length === 0 || dedup[dedup.length - 1] !== p) dedup.push(p);
      }

      return {
        terminalName: (row.terminal_name || "Unknown Terminal").trim(),
        terminalCode: (row.terminal_code || "").trim(),
        system: (row.star_system_name || "Stanton").trim(),
        planet: (row.planet_name || row.orbit_name || "").trim(),
        location: dedup.length > 0 ? dedup.join(" · ") : (row.star_system_name || "Stanton").trim(),
        priceSell: Math.round(row.price_sell || 0),
        scuStock: Math.round(row.scu_sell_stock || 0),
        scuSell: Math.round(row.scu_sell || 0),
        statusSell: Math.round(row.status_sell || 0),
        gameVersion: (row.game_version || "").trim(),
        dateModified: Math.round(row.date_modified || 0),
      };
    });

  sellable.sort((a, b) => b.priceSell - a.priceSell || a.statusSell - b.statusSell || b.scuStock - a.scuStock);

  const seen = new Set<string>();
  const unique: UexSellTerminal[] = [];
  for (const item of sellable) {
    const key = item.terminalCode || item.terminalName;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

export function getCommodityDef(key: UexCommodityKey): UexCommodityDef {
  return UEX_COMMODITIES.find((c) => c.key === key) ?? UEX_COMMODITIES[0];
}

export function getCommoditiesByCategory(category: UexCommodityCategory): UexCommodityDef[] {
  return UEX_COMMODITIES.filter((c) => c.category === category);
}

export function getSnapshotSellResult(
  key: UexCommodityKey,
  snapshot: UexSellSnapshot,
  limit = 5,
): UexSellResult {
  const entry = snapshot.commodities[key];
  return {
    key,
    source: "snapshot",
    fetchedAt: snapshot.fetchedAt,
    terminals: (entry?.terminals ?? []).slice(0, limit),
  };
}

export type UexFetcher = (url: string) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;

export async function lookupUexSell(
  key: UexCommodityKey,
  snapshot: UexSellSnapshot,
  options?: { limit?: number; fetcher?: UexFetcher },
): Promise<UexSellResult> {
  const limit = options?.limit ?? 5;
  const def = getCommodityDef(key);
  const fetcher: UexFetcher =
    options?.fetcher ??
    ((url) =>
      fetch(url, {
        signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(7000) : undefined,
      }));

  try {
    const res = await fetcher(`https://api.uexcorp.space/2.0/commodities_prices?id_commodity=${def.id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as { data?: RawUexPriceRow[] };
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const terminals = normalizeUexPriceRows(rows, limit);
    if (terminals.length === 0) throw new Error("No sell terminals");
    return {
      key,
      source: "live",
      fetchedAt: new Date().toISOString(),
      terminals,
    };
  } catch {
    return getSnapshotSellResult(key, snapshot, limit);
  }
}
