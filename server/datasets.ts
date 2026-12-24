import { readFileSync } from "node:fs";
import path from "node:path";
import type { MiningCatalog } from "../shared/mining.ts";
import type { RefineryCatalog } from "../shared/refinery.ts";
import type { FitCatalog, FitComponent, FitShip } from "../shared/fit.ts";
import type { OreCatalog } from "../shared/ores.ts";
import type { RouteTemplate } from "../shared/trade.ts";
import type { TradeShip } from "../shared/ships.ts";

export type { TradeShip };

export interface TradeSnapshot {
  generatedAt: string;
  gameVersion: string;
  source: string;
  routes: RouteTemplate[];
}

function readJson<T>(file: string): T {
  const full = path.join(process.cwd(), "data", file);
  return JSON.parse(readFileSync(full, "utf8")) as T;
}

export function loadMining(): MiningCatalog {
  return readJson<MiningCatalog>("mining.json");
}

export function loadRefinery(): RefineryCatalog {
  return readJson<RefineryCatalog>("refinery.json");
}

export function loadFit(): FitCatalog {
  const shipsFile = readJson<{ patch: string; note?: string; ships: FitShip[] }>("ships.json");
  const componentsFile = readJson<{ patch: string; components: FitComponent[] }>("components.json");
  return {
    patch: shipsFile.patch,
    note: shipsFile.note,
    ships: shipsFile.ships,
    components: componentsFile.components,
  };
}

export function loadTradeShips(): TradeShip[] {
  return readJson<{ ships: TradeShip[] }>("trade-ships.json").ships;
}

export function loadTradeSnapshot(): TradeSnapshot {
  return readJson<TradeSnapshot>("trade-snapshot.json");
}

export function loadOres(): OreCatalog {
  return readJson<OreCatalog>("ores.json");
}
