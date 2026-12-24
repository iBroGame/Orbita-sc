export interface UexVehicle {
  id: number;
  name: string;
  name_full: string;
  company_name: string | null;
  scu: number | null;
  crew: string | null;
  is_spaceship: number;
  is_addon: number;
  is_concept: number;
  [flag: string]: unknown;
}

export type ShipRole =
  | "cargo"
  | "mining"
  | "salvage"
  | "medical"
  | "exploration"
  | "support"
  | "combat"
  | "multi"
  | "racing"
  | "starter"
  | "passenger";

export interface ShipModule {
  id: string;
  name: string;
  /** Total hold in SCU with this module fitted (base hold included). */
  scu: number;
}

export interface TradeShip {
  id: string;
  name: string;
  maker: string;
  scu: number;
  role: ShipRole;
  crew?: number;
  concept?: boolean;
  modules?: ShipModule[];
  /** CIG in-game role/focus (star-citizen.wiki game data), e.g. "Light Freight / Medium Fighter". */
  cigRole?: string;
  /** Declared as a cargo hauler (see isFreightRole). Only these ships appear in the Trade tab. */
  freight?: boolean;
}

/** Minimal row of https://api.star-citizen.wiki/api/v2/vehicles (CIG game data). */
export interface WikiVehicle {
  uuid: string;
  name: string;
  game_name: string;
  class_name?: string;
  role?: string | null;
  cargo?: number | null;
}

/**
 * Trade-tab rule: a ship stays when CIG declares it a hauler, i.e. its in-game role
 * contains "Freight" or "Cargo" (Light/Medium/Heavy Freight, "Light Freight / Medium Fighter",
 * "Medium Freight / Gun Ship"). Fighters, miners, salvagers, medical etc. with a small hold are out.
 * Modular hulls with an official cargo module (Galaxy) are kept. Ships with 0 SCU are always out.
 * Concepts that are not in the game data yet fall back to the UEX flags: is_cargo and no
 * military/industrial/medical/exploration/passenger flag.
 */
export function isFreightRole(role: string | null | undefined): boolean {
  return !!role && /freight|cargo/i.test(role);
}

export type FreightClass = "light" | "medium" | "heavy";

export function freightClass(ship: Pick<TradeShip, "cigRole" | "scu" | "modules">): FreightClass {
  const size = /(light|medium|heavy)\s+freight/i.exec(ship.cigRole ?? "")?.[1]?.toLowerCase();
  if (size === "light" || size === "medium" || size === "heavy") return size;
  const scu = Math.max(ship.scu, ...(ship.modules ?? []).map((m) => m.scu));
  return scu >= 1000 ? "heavy" : scu >= 100 ? "medium" : "light";
}

const UEX_NON_FREIGHT = [
  "is_military", "is_mining", "is_salvage", "is_medical", "is_construction", "is_exploration",
  "is_passenger", "is_refuel", "is_repair", "is_science", "is_racing", "is_bomber", "is_carrier",
];
const VARIANT_CLASS = /display|bis\d*|collector|temp|_exec_/i;

/** Adds cigRole + freight to every ship. uex = UEX /2.0/vehicles rows, wiki = star-citizen.wiki rows. */
export function annotateFreight(ships: TradeShip[], uex: UexVehicle[], wiki: WikiVehicle[]): TradeShip[] {
  const byUuid = new Map(wiki.map((w) => [w.uuid, w]));
  const byName = new Map<string, WikiVehicle>();
  for (const w of wiki) {
    const key = slugify(w.game_name || w.name);
    const prev = byName.get(key);
    if (!prev || (prev.class_name && VARIANT_CLASS.test(prev.class_name) && !VARIANT_CLASS.test(w.class_name ?? ""))) {
      byName.set(key, w);
    }
  }
  const uexById = new Map(uex.map((v) => [slugify(v.name_full), v]));
  return ships.map((ship) => {
    const v = uexById.get(ship.id);
    const uuid = v && typeof v.uuid === "string" ? v.uuid : "";
    const w =
      (uuid ? byUuid.get(uuid) : undefined) ??
      byName.get(ship.id) ??
      byName.get(ship.id.replace(/-best-in-show-edition$/, ""));
    const next: TradeShip = { ...ship };
    delete next.cigRole;
    delete next.freight;
    let freight: boolean;
    if (w?.role) {
      next.cigRole = w.role;
      freight = isFreightRole(w.role) || (!!MODULAR[ship.id] && /modular/i.test(w.role));
    } else if (v) {
      freight = flag(v, "is_cargo") && !UEX_NON_FREIGHT.some((key) => flag(v, key));
    } else {
      freight = ship.role === "cargo";
    }
    if (ship.scu <= 0 && !(ship.modules ?? []).some((m) => m.scu > 0)) freight = false;
    if (freight) next.freight = true;
    return next;
  });
}

export function freightShips(ships: TradeShip[]): TradeShip[] {
  return ships.filter((ship) => ship.freight);
}

/**
 * Modular hulls the flat UEX list cannot express. The Galaxy has a 64 SCU rear hangar;
 * the cargo module adds 656 SCU on top, so a loaded Galaxy holds 720 SCU.
 */
export const MODULAR: Record<string, { scu: number; modules: ShipModule[] }> = {
  "rsi-galaxy": {
    scu: 64,
    modules: [
      { id: "base", name: "Hangar only (no module, Medical or Refinery)", scu: 64 },
      { id: "cargo", name: "Cargo Module (656 SCU + 64 SCU hangar)", scu: 720 },
    ],
  },
};

const flag = (v: UexVehicle, key: string) => Number(v[key] ?? 0) === 1;

export function roleOf(v: UexVehicle): ShipRole {
  if (slugify(v.name_full) === "rsi-galaxy") return "multi";
  if (flag(v, "is_mining")) return "mining";
  if (flag(v, "is_salvage")) return "salvage";
  if (flag(v, "is_medical")) return "medical";
  if (flag(v, "is_refuel") || flag(v, "is_repair")) return "support";
  if (flag(v, "is_exploration") || flag(v, "is_science") || flag(v, "is_research")) return "exploration";
  if (flag(v, "is_cargo") && !flag(v, "is_military")) return "cargo";
  if (flag(v, "is_racing")) return "racing";
  if (flag(v, "is_military") || flag(v, "is_bomber") || flag(v, "is_carrier") || flag(v, "is_emp") || flag(v, "is_interdiction")) return "combat";
  if (flag(v, "is_cargo")) return "cargo";
  if (flag(v, "is_starter")) return "starter";
  if (flag(v, "is_passenger")) return "passenger";
  return "multi";
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildTradeShips(vehicles: UexVehicle[]): TradeShip[] {
  const seen = new Set<string>();
  const ships: TradeShip[] = [];
  for (const v of vehicles) {
    if (!flag(v, "is_spaceship") || flag(v, "is_addon")) continue;
    const id = slugify(v.name_full);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const modular = MODULAR[id];
    const crew = Number(String(v.crew ?? "").split(",").pop());
    const ship: TradeShip = {
      id,
      name: v.name_full,
      maker: v.company_name ?? "",
      scu: modular ? modular.scu : Math.max(0, Math.round(Number(v.scu ?? 0))),
      role: roleOf(v),
    };
    if (Number.isFinite(crew) && crew > 0) ship.crew = crew;
    if (flag(v, "is_concept")) ship.concept = true;
    if (modular) ship.modules = modular.modules;
    ships.push(ship);
  }
  return ships.sort((a, b) => a.name.localeCompare(b.name));
}
