export interface RouteTemplate {
  id: string;
  commodity: string;
  originName: string;
  originSystem: string;
  originPlanet: string;
  destinationName: string;
  destinationSystem: string;
  destinationPlanet: string;
  priceBuy: number;
  priceSell: number;
  scuAvailable: number;
  jumps: number;
  /** Rough heuristic from planet coordinates, not a measured distance. See terminal ids for the real one. */
  distanceGm: number;
  originTerminalId?: number;
  destinationTerminalId?: number;
}

/**
 * Commodities UEX flags is_illegal=1 (UEX /2.0/commodities, 2026-12-13). Used when the live
 * commodity list could not be fetched; the live flags win when present.
 */
export const ILLEGAL_COMMODITIES_FALLBACK = [
  "Altruciatoxin", "E'tam", "Gasping Weevil Eggs", "Maze", "Neon", "Osoian Hides", "SLAM", "WiDoW",
  "Redfin Energy Modulators", "LifeCure Medsticks", "Human Food Bars", "DCSR2", "Dopple", "Freeze",
  "Glow", "Mala", "Thrust", "Zip",
];

export function illegalCommodities(commodityRows: unknown[]): string[] {
  const names: string[] = [];
  for (const row of commodityRows) {
    const record = asRecord(row);
    if (!record) continue;
    if (num(record.is_illegal) === 1 && str(record.name)) names.push(str(record.name));
  }
  return names;
}

/** Terminal ids of a route; older cached routes only carry them inside the id ("slug-buy-sell"). */
export function routeTerminalIds(route: RouteTemplate): [number, number] | null {
  if (route.originTerminalId && route.destinationTerminalId) return [route.originTerminalId, route.destinationTerminalId];
  const match = /-(\d+)-(\d+)$/.exec(route.id);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

export interface TradeQuery {
  scu: number;
  budget: number;
  system: "stanton" | "pyro" | "any";
  maxJumps: number;
  sort: "profit" | "profitPerScu";
}

export interface TradeRoute extends RouteTemplate {
  scuUsed: number;
  investment: number;
  profit: number;
  profitPerScu: number;
}

export interface Place {
  system: string;
  planet: string;
  cluster: string;
}

const PLANETS: Record<string, Record<string, [number, number]>> = {
  Stanton: {
    Hurston: [0, 0],
    Crusader: [32, 0],
    ArcCorp: [18, 42],
    microTech: [75, 38],
    MicroTech: [75, 38],
  },
  Pyro: {
    "Pyro I": [0, 0],
    "Pyro II": [18, 6],
    "Pyro III": [30, 22],
    "Pyro IV": [12, 40],
    "Pyro V": [48, 18],
    "Pyro VI": [40, 48],
  },
  Nyx: {
    Nyx: [0, 0],
    Levski: [8, 14],
  },
};

const LIVE_SYSTEMS = new Set(["Stanton", "Pyro", "Nyx"]);

export function routeJumps(origin: Place, destination: Place): number {
  if (origin.system !== destination.system) return 3;
  if (origin.planet && destination.planet && origin.planet === destination.planet) {
    return origin.cluster === destination.cluster ? 0 : 1;
  }
  return 2;
}

export function distanceGm(origin: Place, destination: Place): number {
  if (origin.cluster === destination.cluster && origin.system === destination.system) return 2;
  if (origin.system !== destination.system) return 101;
  if (origin.planet && origin.planet === destination.planet) return 12;
  const a = coords(origin.system, origin.planet);
  const b = coords(destination.system, destination.planet);
  return Math.max(8, Math.round(Math.hypot(a[0] - b[0], a[1] - b[1])));
}

function coords(system: string, planet: string): [number, number] {
  const known = PLANETS[system]?.[planet];
  if (known) return known;
  const hash = hashString(`${system}:${planet}`);
  return [hash % 70, (hash >> 4) % 70];
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 33 + value.charCodeAt(i)) >>> 0;
  return hash;
}

interface RawTerminal {
  id: number;
  name: string;
  system: string;
  planet: string;
  cluster: string;
  live: boolean;
}

export function buildRoutesFromUex(priceRows: unknown[], terminalRows: unknown[]): RouteTemplate[] {
  const terminals = new Map<number, RawTerminal>();
  for (const row of terminalRows) {
    const record = asRecord(row);
    if (!record) continue;
    const id = num(record.id);
    const system = str(record.star_system_name);
    if (id == null || !LIVE_SYSTEMS.has(system)) continue;
    const planet = str(record.planet_name) || system;
    const cluster =
      str(record.space_station_name) ||
      str(record.city_name) ||
      str(record.outpost_name) ||
      str(record.moon_name) ||
      planet;
    const name = str(record.displayname) || str(record.fullname) || str(record.name) || `Terminal ${id}`;
    const live = record.is_available_live == null ? true : num(record.is_available_live) === 1;
    terminals.set(id, { id, name, system, planet, cluster, live });
  }

  interface Offer {
    commodity: string;
    terminal: RawTerminal;
    priceBuy: number;
    priceSell: number;
    scuBuy: number;
    scuSell: number;
  }

  const byCommodity = new Map<string, Offer[]>();
  for (const row of priceRows) {
    const record = asRecord(row);
    if (!record) continue;
    const terminalId = num(record.id_terminal);
    if (terminalId == null) continue;
    const terminal = terminals.get(terminalId);
    if (!terminal || !terminal.live) continue;
    const commodity = str(record.commodity_name);
    if (!commodity) continue;
    const priceBuy = num(record.price_buy) ?? 0;
    const priceSell = num(record.price_sell) ?? 0;
    const scuBuy = positive(record.scu_buy) || positive(record.scu_buy_avg);
    const scuSell = positive(record.scu_sell) || positive(record.scu_sell_avg) || positive(record.scu_sell_stock);
    const statusBuy = record.status_buy == null ? 1 : (num(record.status_buy) ?? 0);
    if (priceBuy > 0 && scuBuy > 0 && statusBuy <= 0) continue;
    const offer: Offer = { commodity, terminal, priceBuy, priceSell, scuBuy, scuSell };
    const list = byCommodity.get(commodity) ?? [];
    list.push(offer);
    byCommodity.set(commodity, list);
  }

  const routes: RouteTemplate[] = [];
  for (const [commodity, offers] of byCommodity) {
    const buys = offers
      .filter((offer) => offer.priceBuy > 0 && offer.scuBuy > 0)
      .sort((a, b) => a.priceBuy - b.priceBuy)
      .slice(0, 5);
    const sells = offers
      .filter((offer) => offer.priceSell > 0)
      .sort((a, b) => b.priceSell - a.priceSell)
      .slice(0, 5);
    for (const buy of buys) {
      for (const sell of sells) {
        if (buy.terminal.id === sell.terminal.id) continue;
        if (sell.priceSell <= buy.priceBuy * 1.01) continue;
        const sellRoom = sell.scuSell > 0 ? sell.scuSell : buy.scuBuy;
        const scuAvailable = Math.floor(Math.min(buy.scuBuy, sellRoom));
        if (scuAvailable < 1) continue;
        const origin: Place = {
          system: buy.terminal.system,
          planet: buy.terminal.planet,
          cluster: buy.terminal.cluster,
        };
        const destination: Place = {
          system: sell.terminal.system,
          planet: sell.terminal.planet,
          cluster: sell.terminal.cluster,
        };
        routes.push({
          id: `${slug(commodity)}-${buy.terminal.id}-${sell.terminal.id}`,
          commodity,
          originName: buy.terminal.name,
          originSystem: origin.system,
          originPlanet: origin.planet,
          destinationName: sell.terminal.name,
          destinationSystem: destination.system,
          destinationPlanet: destination.planet,
          priceBuy: buy.priceBuy,
          priceSell: sell.priceSell,
          scuAvailable,
          jumps: routeJumps(origin, destination),
          distanceGm: distanceGm(origin, destination),
          originTerminalId: buy.terminal.id,
          destinationTerminalId: sell.terminal.id,
        });
      }
    }
  }

  routes.sort((a, b) => scoreRoute(b) - scoreRoute(a));
  const capped: RouteTemplate[] = [];
  const seen = new Set<string>();
  for (const route of routes) {
    if (seen.has(route.id)) continue;
    seen.add(route.id);
    capped.push(route);
    if (capped.length >= 500) break;
  }
  return capped;
}

function scoreRoute(route: RouteTemplate): number {
  return (route.priceSell - route.priceBuy) * Math.min(route.scuAvailable, 200);
}

export function queryRoutes(routes: RouteTemplate[], query: TradeQuery): TradeRoute[] {
  const systemName = query.system === "stanton" ? "Stanton" : query.system === "pyro" ? "Pyro" : null;
  const results: TradeRoute[] = [];
  for (const route of routes) {
    if (route.jumps > query.maxJumps) continue;
    if (systemName && (route.originSystem !== systemName || route.destinationSystem !== systemName)) continue;
    if (!(route.priceBuy > 0)) continue;
    const affordable = Math.floor(query.budget / route.priceBuy);
    const scuUsed = Math.floor(Math.min(query.scu, route.scuAvailable, affordable));
    if (scuUsed < 1) continue;
    const investment = scuUsed * route.priceBuy;
    const profit = scuUsed * (route.priceSell - route.priceBuy);
    if (profit <= 0) continue;
    results.push({
      ...route,
      scuUsed,
      investment: Math.round(investment),
      profit: Math.round(profit),
      profitPerScu: Math.round(route.priceSell - route.priceBuy),
    });
  }
  results.sort((a, b) => {
    const delta =
      query.sort === "profitPerScu" ? b.profitPerScu - a.profitPerScu : b.profit - a.profit;
    if (delta !== 0) return delta;
    return a.commodity.localeCompare(b.commodity);
  });
  return results;
}

export function commoditySellPrices(priceRows: unknown[]): Record<string, number> {
  const sums = new Map<string, { total: number; n: number }>();
  for (const row of priceRows) {
    const record = asRecord(row);
    if (!record) continue;
    const name = str(record.commodity_name);
    const sell = num(record.price_sell) ?? 0;
    if (!name || sell <= 0) continue;
    const acc = sums.get(name) ?? { total: 0, n: 0 };
    acc.total += sell;
    acc.n += 1;
    sums.set(name, acc);
  }
  const prices: Record<string, number> = {};
  for (const [name, acc] of sums) prices[name] = Math.round(acc.total / acc.n);
  return prices;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function positive(value: unknown): number {
  const n = num(value);
  return n != null && n > 0 ? n : 0;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
