export type StarSystem = "Stanton" | "Pyro" | "Nyx" | "Unknown";

export interface ShopOffer {
  shop: string;
  system: StarSystem;
  price: number;
}

export interface ShoppingItemInput {
  id: string;
  name: string;
  type: string;
  size?: number;
  qty?: number;
  offers: ShopOffer[];
}

export interface ParsedLocation {
  shop: string;
  system: StarSystem;
  hub: string;
  x: number;
  y: number;
}

export interface ShoppingStopItem {
  id: string;
  name: string;
  type: string;
  size?: number;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ShoppingStop {
  id: string;
  shop: string;
  system: StarSystem;
  hub: string;
  jumpsFromPrev: number;
  items: ShoppingStopItem[];
  subtotal: number;
}

export interface ShoppingRoutePlan {
  stops: ShoppingStop[];
  unavail: Array<{ id: string; name: string; type: string; qty: number }>;
  totalPrice: number;
  totalItems: number;
  totalStops: number;
  totalJumps: number;
  systemsVisited: StarSystem[];
}

interface HubCoord {
  system: StarSystem;
  hub: string;
  x: number;
  y: number;
}

const SYSTEM_OFFSET: Record<StarSystem, { x: number; y: number }> = {
  Stanton: { x: 0, y: 0 },
  Pyro: { x: 1000, y: 0 },
  Nyx: { x: 2000, y: 0 },
  Unknown: { x: 3000, y: 0 },
};

const HUB_RULES: Array<{ match: RegExp; coord: HubCoord }> = [
  // Stanton — Hurston
  { match: /lorville|everus|hurston|hur-l/i, coord: { system: "Stanton", hub: "Hurston", x: 12, y: 18 } },
  // Stanton — Crusader
  { match: /orison|seraphim|grims*hex|grimhex|crusader|cru-l|port olisar/i, coord: { system: "Stanton", hub: "Crusader", x: -24, y: 8 } },
  // Stanton — ArcCorp
  { match: /areas*18|area18|baijini|arccorp|arc-l/i, coord: { system: "Stanton", hub: "ArcCorp", x: 24, y: -22 } },
  // Stanton — MicroTech
  { match: /new babbage|tressler|microtech|mic-l/i, coord: { system: "Stanton", hub: "MicroTech", x: -16, y: -32 } },
  // Stanton Gateways
  { match: /pyro gateway.*stanton|stanton.*pyro gateway/i, coord: { system: "Stanton", hub: "Pyro Gateway", x: 36, y: 28 } },
  // Nyx
  { match: /levski|nyx|gateways*(nyx)/i, coord: { system: "Nyx", hub: "Nyx / Levski", x: 10, y: 10 } },
  // Pyro
  { match: /checkmate/i, coord: { system: "Pyro", hub: "Checkmate (Pyro II)", x: 10, y: 14 } },
  { match: /orbituary/i, coord: { system: "Pyro", hub: "Orbituary (Bloom)", x: -18, y: 10 } },
  { match: /ruin station/i, coord: { system: "Pyro", hub: "Ruin Station (Terminus)", x: 28, y: -20 } },
  { match: /patch city|starlight|rod'?s|dudley|sunset mesa|jackson'?s|rustville|chawla|pyro|gateways*(pyro)/i, coord: { system: "Pyro", hub: "Pyro Stations", x: 0, y: -6 } },
];

export function normalizeSystem(raw?: string): StarSystem {
  if (!raw) return "Unknown";
  const s = raw.trim().toLowerCase();
  if (s.includes("stanton")) return "Stanton";
  if (s.includes("pyro")) return "Pyro";
  if (s.includes("nyx")) return "Nyx";
  return "Unknown";
}

export function parseShopLocation(rawShop: string, sysHint?: string): ParsedLocation {
  const shop = rawShop.trim();
  const hinted = normalizeSystem(sysHint);
  for (const rule of HUB_RULES) {
    if (rule.match.test(shop)) {
      const system = hinted !== "Unknown" ? hinted : rule.coord.system;
      const off = SYSTEM_OFFSET[system];
      return {
        shop,
        system,
        hub: rule.coord.hub,
        x: off.x + rule.coord.x,
        y: off.y + rule.coord.y,
      };
    }
  }
  const fallbackSys = hinted !== "Unknown" ? hinted : "Stanton";
  const off = SYSTEM_OFFSET[fallbackSys];
  return {
    shop,
    system: fallbackSys,
    hub: fallbackSys,
    x: off.x,
    y: off.y,
  };
}

function jumpCost(a: ParsedLocation, b: ParsedLocation): number {
  if (a.shop === b.shop) return 0;
  if (a.system !== b.system) return 3; // Inter-system jump gate + orbital QT
  if (a.hub === b.hub) return 0; // Same planetary sphere (local transit)
  return 1; // Inter-planetary QT jump within the same star system
}

function geoDistance(a: ParsedLocation, b: ParsedLocation): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Groups items into the minimal number of shops (weighted toward Stanton / fewer systems)
 * and orders stops by shortest quantum jump route.
 */
export function planShoppingRoute(
  inputs: ShoppingItemInput[],
  options: { preferSystem?: StarSystem; startHub?: string } = {},
): ShoppingRoutePlan {
  const preferSystem = options.preferSystem ?? "Stanton";

  // Merge duplicate item ids by summing qty
  const mergedMap = new Map<string, ShoppingItemInput & { qty: number }>();
  for (const raw of inputs) {
    const qty = Math.max(1, Math.round(raw.qty ?? 1));
    const existing = mergedMap.get(raw.id);
    if (existing) {
      existing.qty += qty;
    } else {
      mergedMap.set(raw.id, { ...raw, qty });
    }
  }

  const unavail: ShoppingRoutePlan["unavail"] = [];
  const buyable: Array<ShoppingItemInput & { qty: number; locs: Array<{ loc: ParsedLocation; price: number }> }> = [];

  for (const item of mergedMap.values()) {
    if (!item.offers.length) {
      unavail.push({ id: item.id, name: item.name, type: item.type, qty: item.qty });
      continue;
    }
    const locs = item.offers.map((o) => ({
      loc: parseShopLocation(o.shop, o.system),
      price: o.price,
    }));
    buyable.push({ ...item, locs });
  }

  // Greedy set cover: pick the shop covering the most remaining items,
  // with strong preference for staying in preferSystem and lower price.
  const remaining = new Set(buyable.map((b) => b.id));
  const byId = new Map(buyable.map((b) => [b.id, b]));
  const chosenByShop = new Map<string, { loc: ParsedLocation; items: ShoppingStopItem[] }>();
  const usedSystems = new Set<StarSystem>();

  while (remaining.size > 0) {
    const shopCandidates = new Map<
      string,
      { loc: ParsedLocation; covers: Array<{ id: string; price: number }> }
    >();

    for (const id of remaining) {
      const item = byId.get(id)!;
      for (const offer of item.locs) {
        const key = offer.loc.shop;
        let bucket = shopCandidates.get(key);
        if (!bucket) {
          bucket = { loc: offer.loc, covers: [] };
          shopCandidates.set(key, bucket);
        }
        if (!bucket.covers.some((c) => c.id === id)) {
          bucket.covers.push({ id, price: offer.price });
        }
      }
    }

    let bestKey = "";
    let bestScore = -Infinity;
    for (const [key, cand] of shopCandidates.entries()) {
      const coverCount = cand.covers.length;
      const sysBonus =
        cand.loc.system === preferSystem
          ? 2.5
          : usedSystems.has(cand.loc.system)
            ? 1.0
            : -3.0;
      const avgPrice = cand.covers.reduce((s, c) => s + c.price, 0) / Math.max(1, coverCount);
      const pricePenalty = avgPrice / 10_000_000;
      const score = coverCount * 10 + sysBonus - pricePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestKey = key;
      }
    }

    const picked = shopCandidates.get(bestKey)!;
    usedSystems.add(picked.loc.system);
    const stopItems: ShoppingStopItem[] = [];
    for (const cov of picked.covers) {
      remaining.delete(cov.id);
      const item = byId.get(cov.id)!;
      stopItems.push({
        id: item.id,
        name: item.name,
        type: item.type,
        size: item.size,
        qty: item.qty,
        unitPrice: cov.price,
        lineTotal: cov.price * item.qty,
      });
    }
    chosenByShop.set(bestKey, { loc: picked.loc, items: stopItems });
  }

  // Order stops using nearest-neighbor starting from preferSystem (and startHub if matched)
  const unsorted = [...chosenByShop.values()];
  const ordered: Array<{ loc: ParsedLocation; items: ShoppingStopItem[] }> = [];

  if (unsorted.length > 0) {
    // Pick starting stop: prefer matching startHub, else preferSystem with most items
    unsorted.sort((a, b) => {
      const aStart = options.startHub && a.loc.hub.toLowerCase().includes(options.startHub.toLowerCase()) ? 1 : 0;
      const bStart = options.startHub && b.loc.hub.toLowerCase().includes(options.startHub.toLowerCase()) ? 1 : 0;
      if (aStart !== bStart) return bStart - aStart;
      const aSys = a.loc.system === preferSystem ? 1 : 0;
      const bSys = b.loc.system === preferSystem ? 1 : 0;
      if (aSys !== bSys) return bSys - aSys;
      return b.items.length - a.items.length;
    });
    ordered.push(unsorted.shift()!);

    while (unsorted.length > 0) {
      const prev = ordered[ordered.length - 1].loc;
      let bestIdx = 0;
      let bestCost = Infinity;
      for (let i = 0; i < unsorted.length; i++) {
        const cand = unsorted[i].loc;
        const cost = jumpCost(prev, cand) * 1000 + geoDistance(prev, cand);
        if (cost < bestCost) {
          bestCost = cost;
          bestIdx = i;
        }
      }
      ordered.push(unsorted.splice(bestIdx, 1)[0]);
    }
  }

  let totalPrice = 0;
  let totalItems = 0;
  let totalJumps = 0;
  const systemsVisited: StarSystem[] = [];

  const stops: ShoppingStop[] = ordered.map((entry, idx) => {
    const jumpsFromPrev = idx === 0 ? 0 : jumpCost(ordered[idx - 1].loc, entry.loc);
    totalJumps += jumpsFromPrev;
    const subtotal = entry.items.reduce((s, it) => s + it.lineTotal, 0);
    totalPrice += subtotal;
    totalItems += entry.items.reduce((s, it) => s + it.qty, 0);
    if (!systemsVisited.includes(entry.loc.system)) {
      systemsVisited.push(entry.loc.system);
    }
    return {
      id: `stop-${idx + 1}-${entry.loc.shop.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      shop: entry.loc.shop,
      system: entry.loc.system,
      hub: entry.loc.hub,
      jumpsFromPrev,
      items: entry.items.sort((a, b) => b.lineTotal - a.lineTotal),
      subtotal,
    };
  });

  return {
    stops,
    unavail,
    totalPrice,
    totalItems,
    totalStops: stops.length,
    totalJumps,
    systemsVisited,
  };
}
