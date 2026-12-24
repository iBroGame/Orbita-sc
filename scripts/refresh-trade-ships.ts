// Rebuilds data/trade-ships.json from the public UEX Corp vehicles endpoint and tags haulers with
// the CIG in-game role from the public star-citizen.wiki API (game data). No keys needed.
// Usage: npm run ships
//   tsx scripts/refresh-trade-ships.ts vehicles.json [wiki.json]   (offline, from saved responses)
//   tsx scripts/refresh-trade-ships.ts --annotate vehicles.json wiki.json  (keep the ship list, only re-tag roles)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { annotateFreight, buildTradeShips, freightShips, type TradeShip, type UexVehicle, type WikiVehicle } from "../shared/ships.ts";

const UA = { accept: "application/json", "user-agent": "Orbita/0.1 (+https://orbitasc.com)" };
const out = path.join(process.cwd(), "data", "trade-ships.json");
const args = process.argv.slice(2);
const annotateOnly = args[0] === "--annotate";
if (annotateOnly) args.shift();

async function uexVehicles(file?: string): Promise<UexVehicle[]> {
  if (file) return (JSON.parse(readFileSync(file, "utf8")) as { data: UexVehicle[] }).data;
  const res = await fetch("https://api.uexcorp.space/2.0/vehicles", { headers: UA });
  if (!res.ok) throw new Error("uex vehicles " + res.status);
  return ((await res.json()) as { data: UexVehicle[] }).data;
}

interface WikiRaw {
  uuid: string;
  name: string;
  game_name: string;
  class_name?: string;
  role?: string | null;
  cargo_capacity?: number | null;
}

async function wikiVehicles(file?: string): Promise<WikiVehicle[]> {
  if (file) return JSON.parse(readFileSync(file, "utf8")) as WikiVehicle[];
  const rows: WikiVehicle[] = [];
  for (let page = 1; page <= 30; page += 1) {
    const res = await fetch(`https://api.star-citizen.wiki/api/v2/vehicles?page%5Bsize%5D=50&page%5Bnumber%5D=${page}`, { headers: UA });
    if (!res.ok) throw new Error("wiki vehicles " + res.status);
    const json = (await res.json()) as { data: WikiRaw[]; meta: { last_page: number } };
    for (const d of json.data) {
      rows.push({ uuid: d.uuid, name: d.name, game_name: d.game_name, class_name: d.class_name, role: d.role ?? null, cargo: d.cargo_capacity ?? null });
    }
    if (page >= json.meta.last_page) break;
  }
  return rows;
}

const previous = JSON.parse(readFileSync(out, "utf8")) as { patch?: string; source?: string; generatedAt?: string; ships: TradeShip[] };
const vehicles = await uexVehicles(args[0]);
const wiki = await wikiVehicles(args[1]);
const base = annotateOnly ? previous.ships : buildTradeShips(vehicles);
const ships = annotateFreight(base, vehicles, wiki);
writeFileSync(
  out,
  JSON.stringify(
    {
      patch: previous.patch ?? "",
      source: "UEX Corp /2.0/vehicles + star-citizen.wiki /api/v2/vehicles (CIG role)",
      generatedAt: annotateOnly ? previous.generatedAt : new Date().toISOString(),
      rolesAt: new Date().toISOString(),
      ships,
    },
    null,
    1,
  ) + "\n",
);
console.log("ships:", ships.length, "freight:", freightShips(ships).length);
