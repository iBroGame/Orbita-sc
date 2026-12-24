// Trade advisor: "I have this ship and this much aUEC, what should I haul?"
// Works on the same UEX-derived route set as the Trade tab. Prices are never invented: every number
// comes from a route (UEX buy/sell price and stock). Time per run is a rough estimate and is only
// shown when UEX knows the real distance between the two terminals.
import type { RouteTemplate } from "./trade.ts";

export type AdvisorSystem = "stanton" | "pyro" | "nyx" | "any";

export interface AdvisorQuery {
  scu: number;
  budget: number;
  system: AdvisorSystem;
  /** Planet (or system for planet-less places) the player starts from. Empty = anywhere. */
  start?: string;
  /** Include commodities UEX flags as illegal. Off by default. */
  allowIllegal?: boolean;
}

export type RiskCode = "pyro" | "nyx" | "illegal" | "stock" | "budget" | "allIn" | "crossSystem" | "bigCargo";

export interface AdvisorPick {
  route: RouteTemplate;
  scuUsed: number;
  investment: number;
  profit: number;
  profitPerScu: number;
  limitedBy: "cargo" | "budget" | "stock";
  illegal: boolean;
  risks: RiskCode[];
  /** Real terminal-to-terminal distance from UEX, Gm. null = unknown. */
  distanceGm: number | null;
  /** Rough minutes for one run (only when distanceGm is known). */
  minutes: number | null;
  profitPerHour: number | null;
  fromStart: boolean;
}

export interface AdvisorResult {
  picks: AdvisorPick[];
  /** Places (planets) that routes start from, for the "start" picker. */
  starts: string[];
  /** True when a start was asked for but no profitable route begins there. */
  startFallback: boolean;
}

const SYSTEM_NAME: Record<Exclude<AdvisorSystem, "any">, string> = { stanton: "Stanton", pyro: "Pyro", nyx: "Nyx" };

export function placeOf(system: string, planet: string): string {
  return !planet || planet === system ? system : planet;
}

function inSystem(route: RouteTemplate, system: AdvisorSystem): boolean {
  if (system === "any") return true;
  const name = SYSTEM_NAME[system];
  return route.originSystem === name && route.destinationSystem === name;
}

/**
 * Candidate list before distances are known: best profit per run first, at most two routes per
 * commodity and one per (commodity, origin) so the top five are real alternatives.
 */
export function rankCandidates(
  routes: RouteTemplate[],
  query: AdvisorQuery,
  illegalNames: Iterable<string>,
  limit = 12,
): AdvisorResult & { candidates: Omit<AdvisorPick, "distanceGm" | "minutes" | "profitPerHour">[] } {
  const illegal = new Set([...illegalNames].map((name) => name.toLowerCase()));
  const startsSet = new Set<string>();
  const all: Omit<AdvisorPick, "distanceGm" | "minutes" | "profitPerHour">[] = [];
  const scuCap = Math.max(0, Math.floor(query.scu));
  for (const route of routes) {
    if (!inSystem(route, query.system)) continue;
    if (!(route.priceBuy > 0) || !(route.priceSell > route.priceBuy)) continue;
    const isIllegal = illegal.has(route.commodity.toLowerCase());
    if (isIllegal && !query.allowIllegal) continue;
    startsSet.add(placeOf(route.originSystem, route.originPlanet));
    const affordable = Math.floor(query.budget / route.priceBuy);
    const stock = Math.floor(route.scuAvailable);
    const scuUsed = Math.min(scuCap, stock, affordable);
    if (scuUsed < 1) continue;
    const limitedBy: AdvisorPick["limitedBy"] =
      scuUsed === scuCap ? "cargo" : scuUsed === affordable ? "budget" : "stock";
    const investment = Math.round(scuUsed * route.priceBuy);
    const profitPerScu = route.priceSell - route.priceBuy;
    const profit = Math.round(scuUsed * profitPerScu);
    if (profit <= 0) continue;
    const risks: RiskCode[] = [];
    if (route.originSystem === "Pyro" || route.destinationSystem === "Pyro") risks.push("pyro");
    if (route.originSystem === "Nyx" || route.destinationSystem === "Nyx") risks.push("nyx");
    if (isIllegal) risks.push("illegal");
    if (route.originSystem !== route.destinationSystem) risks.push("crossSystem");
    if (limitedBy === "stock") risks.push("stock");
    if (limitedBy === "budget") risks.push("budget");
    if (investment >= query.budget * 0.8 && query.budget > 0) risks.push("allIn");
    if (investment >= 3_000_000) risks.push("bigCargo");
    const start = query.start?.trim();
    all.push({
      route,
      scuUsed,
      investment,
      profit,
      profitPerScu: Math.round(profitPerScu),
      limitedBy,
      illegal: isIllegal,
      risks,
      fromStart: !!start && placeOf(route.originSystem, route.originPlanet) === start,
    });
  }
  all.sort((a, b) => b.profit - a.profit || a.route.commodity.localeCompare(b.route.commodity));
  const start = query.start?.trim();
  let pool = all;
  let startFallback = false;
  if (start) {
    const local = all.filter((pick) => pick.fromStart);
    if (local.length > 0) pool = local;
    else startFallback = true;
  }
  const perCommodity = new Map<string, number>();
  const seen = new Set<string>();
  const candidates: typeof all = [];
  for (const pick of pool) {
    const key = pick.route.commodity + "|" + pick.route.originName;
    if (seen.has(key)) continue;
    const count = perCommodity.get(pick.route.commodity) ?? 0;
    if (count >= 2) continue;
    seen.add(key);
    perCommodity.set(pick.route.commodity, count + 1);
    candidates.push(pick);
    if (candidates.length >= limit) break;
  }
  return {
    candidates,
    picks: [],
    starts: [...startsSet].sort((a, b) => a.localeCompare(b)),
    startFallback,
  };
}

/**
 * Rough minutes for one loaded run: ~8 min for take-off, landing, docking and ATC at both ends,
 * ~0.06 min per SCU to load and unload (freight elevator), ~0.1 min per Gm of quantum travel
 * including spool and calibration, +15 min for a jump-gate crossing. A guide, not a stopwatch.
 */
export function estimateMinutes(distanceGm: number, scu: number, crossSystem: boolean): number {
  return Math.round(8 + scu * 0.06 + distanceGm * 0.1 + (crossSystem ? 15 : 0));
}

export function finishPicks(
  candidates: Omit<AdvisorPick, "distanceGm" | "minutes" | "profitPerHour">[],
  distances: (number | null)[],
  count = 5,
): AdvisorPick[] {
  return candidates.slice(0, count).map((pick, index) => {
    const distance = distances[index] ?? null;
    const minutes =
      distance != null && distance > 0
        ? estimateMinutes(distance, pick.scuUsed, pick.route.originSystem !== pick.route.destinationSystem)
        : null;
    return {
      ...pick,
      distanceGm: distance,
      minutes,
      profitPerHour: minutes ? Math.round((pick.profit * 60) / minutes) : null,
    };
  });
}

/** Everything offline, without real distances (client fallback and tests). */
export function adviseTrade(routes: RouteTemplate[], query: AdvisorQuery, illegalNames: Iterable<string>): AdvisorResult {
  const ranked = rankCandidates(routes, query, illegalNames);
  return { picks: finishPicks(ranked.candidates, []), starts: ranked.starts, startFallback: ranked.startFallback };
}

function group(n: number, lang: "ru" | "en"): string {
  return Math.round(n).toLocaleString(lang === "ru" ? "ru-RU" : "en-US").replace(/\u202f|\u00a0|\s/g, "\u00a0");
}

function roundNice(n: number): number {
  if (n >= 1_000_000) return Math.round(n / 10_000) * 10_000;
  if (n >= 100_000) return Math.round(n / 1_000) * 1_000;
  if (n >= 10_000) return Math.round(n / 100) * 100;
  return Math.round(n);
}

/** One short human sentence for the best pick, e.g. "С Cutlass Black и 1 000 000 aUEC: возьми …". */
export function adviceHint(pick: AdvisorPick, shipName: string, budget: number, lang: "ru" | "en"): string {
  const r = pick.route;
  const from = `${r.originName} (${placeOf(r.originSystem, r.originPlanet)})`;
  const to = `${r.destinationName} (${placeOf(r.destinationSystem, r.destinationPlanet)})`;
  const profit = group(roundNice(pick.profit), lang);
  const perHour = pick.profitPerHour ? group(roundNice(pick.profitPerHour), lang) : null;
  if (lang === "ru") {
    let text = `С ${shipName} и ${group(budget, lang)} aUEC: возьми ${pick.scuUsed} SCU ${r.commodity} на ${from}, продай на ${to} — ~${profit} aUEC за рейс`;
    text += perHour ? ` (≈${perHour} aUEC/ч).` : ".";
    if (pick.limitedBy === "cargo" && budget - pick.investment > pick.investment) {
      text += ` Трюм заполнится уже на ${group(roundNice(pick.investment), lang)} aUEC, так что деньги тут не главное, а потолок дохода задаёт объём трюма. Остаток держи в запасе на случай потери груза.`;
    } else if (pick.limitedBy === "budget") {
      text += " Денег хватает не на весь трюм: следующий рейс бери уже на прибыль, и трюм заполнится.";
    } else if (pick.limitedBy === "stock") {
      text += ` На терминале всего ${Math.floor(r.scuAvailable)} SCU, так что докупи что-нибудь второе по пути.`;
    }
    return text;
  }
  let text = `With a ${shipName} and ${group(budget, lang)} aUEC: buy ${pick.scuUsed} SCU of ${r.commodity} at ${from}, sell at ${to} — ~${profit} aUEC per run`;
  text += perHour ? ` (≈${perHour} aUEC/h).` : ".";
  if (pick.limitedBy === "cargo" && budget - pick.investment > pick.investment) {
    text += ` The hold is full at ${group(roundNice(pick.investment), lang)} aUEC: cargo space, not money, caps your income. Keep the rest as a buffer in case you lose the load.`;
  } else if (pick.limitedBy === "budget") {
    text += " You can't fill the hold yet: reinvest the profit and the next run fills it.";
  } else if (pick.limitedBy === "stock") {
    text += ` The terminal only has ${Math.floor(r.scuAvailable)} SCU, so add a second commodity on the way.`;
  }
  return text;
}
