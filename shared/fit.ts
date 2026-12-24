export type FitRole = "pve" | "pvp" | "stealth" | "cargo" | "mining" | "multicrew";

export type ComponentType = "weapon" | "shield" | "power" | "cooler" | "quantum";

export interface FitComponent {
  id: string;
  name: string;
  type: ComponentType;
  size: number;
  grade: string;
  kind?: string;
  burstDps?: number;
  sustainedDps?: number;
  alpha?: number;
  shieldHp?: number;
  output?: number;
  cooling?: number;
  speedKms?: number;
  efficiency?: number;
  powerDraw: number;
  heat: number;
  em: number;
  ir: number;
  price: number;
  shop: string;
}

export interface Hardpoint {
  id: string;
  type: ComponentType;
  size: number;
  crew: "pilot" | "turret";
}

export interface FitShip {
  id: string;
  name: string;
  maker: string;
  cargoScu: number;
  quantumFuelScu: number;
  crew: number;
  oreScu?: number;
  /** Alternative holds for modular hulls (total SCU with the module fitted). */
  modules?: Array<{ id: string; scu: number }>;
  hardpoints: Hardpoint[];
}

export interface FitCatalog {
  patch: string;
  note?: string;
  ships: FitShip[];
  components: FitComponent[];
}

export interface SlotPick {
  hardpointId: string;
  type: ComponentType;
  size: number;
  crew: "pilot" | "turret";
  component: FitComponent | null;
}

export interface FitStats {
  burstDps: number;
  sustainedDps: number;
  pilotBurstDps: number;
  pilotSustainedDps: number;
  turretBurstDps: number;
  turretSustainedDps: number;
  shieldHp: number;
  quantumSpeedKms: number;
  quantumRangeGm: number;
  cost: number;
  powerDraw: number;
  powerOutput: number;
  heat: number;
  cooling: number;
  em: number;
  ir: number;
}

export interface FitResult {
  ok: boolean;
  error?: string;
  shipId: string;
  shipName: string;
  role: FitRole;
  budget: number;
  source: "optimizer" | "llm";
  slots: SlotPick[];
  stats: FitStats;
  warnings: string[];
  rationale?: string;
}

const ROLES: FitRole[] = ["pve", "pvp", "stealth", "cargo", "mining", "multicrew"];

const PREFERRED: Record<FitRole, string[]> = {
  pve: ["military", "industrial"],
  pvp: ["military", "competition"],
  stealth: ["stealth"],
  cargo: ["industrial", "civilian"],
  mining: ["industrial", "civilian", "stealth"],
  multicrew: ["military", "industrial"],
};

export function adviseFit(
  catalog: FitCatalog,
  input: { shipId: string; role: FitRole; budget: number },
): FitResult {
  const ship = catalog.ships.find((item) => item.id === input.shipId);
  if (!ship) return fail(input, "unknown-ship");
  if (!ROLES.includes(input.role)) return fail(input, "unknown-role");
  if (!Number.isFinite(input.budget) || input.budget < 0) return fail(input, "bad-budget");

  const slots = ship.hardpoints.slice().sort(compareSlots);
  const chosen = new Map<string, FitComponent | null>();
  const warnings: string[] = [];
  let spent = 0;

  slots.forEach((slot, index) => {
    const later = slots.slice(index + 1);
    const reserved = later.reduce((sum, item) => sum + cheapestPrice(catalog, item), 0);
    const room = input.budget - spent - reserved;
    const matching = matchingComponents(catalog, slot);
    let pool = matching.filter((item) => item.price <= room && item.price <= input.budget - spent);
    if (pool.length === 0 && slot.type !== "weapon") {
      pool = matching.filter((item) => item.price <= input.budget - spent);
    }
    if (pool.length === 0) {
      chosen.set(slot.id, null);
      warnings.push(`empty:${slot.id}`);
      return;
    }
    const best = pool.slice().sort((a, b) => compareChoice(b, a, input.role, slot.crew))[0];
    chosen.set(slot.id, best);
    spent += best.price;
  });

  const droppedPower = repairConstraint(catalog, ship, chosen, input.budget, input.role, "power");
  const droppedHeat = repairConstraint(catalog, ship, chosen, input.budget, input.role, "heat");
  if (droppedPower) warnings.push("power-dropped-weapons");
  if (droppedHeat) warnings.push("heat-dropped-weapons");
  if (warnings.some((item) => item.startsWith("empty:"))) warnings.push("budget-tight");

  upgrade(catalog, ship, chosen, input.budget, input.role);

  const result = materialize(ship, chosen, input.role, input.budget, "optimizer", warnings);
  return result;
}

export function fitFromPicks(
  catalog: FitCatalog,
  input: {
    shipId: string;
    role: FitRole;
    budget: number;
    picks: Array<{ hardpointId: string; componentId: string }>;
    rationale?: string;
  },
): FitResult | null {
  const ship = catalog.ships.find((item) => item.id === input.shipId);
  if (!ship) return null;
  const chosen = new Map<string, FitComponent | null>();
  for (const slot of ship.hardpoints) chosen.set(slot.id, null);
  const seen = new Set<string>();
  for (const pick of input.picks) {
    if (seen.has(pick.hardpointId)) return null;
    seen.add(pick.hardpointId);
    const slot = ship.hardpoints.find((item) => item.id === pick.hardpointId);
    const component = catalog.components.find((item) => item.id === pick.componentId);
    if (!slot || !component) return null;
    if (component.type !== slot.type || component.size !== slot.size) return null;
    chosen.set(slot.id, component);
  }
  const draft = materialize(ship, chosen, input.role, input.budget, "llm", []);
  if (draft.stats.cost > input.budget + 0.5) return null;
  if (draft.stats.powerDraw > draft.stats.powerOutput + 0.05) return null;
  if (draft.stats.heat > draft.stats.cooling + 0.05) return null;
  draft.rationale = input.rationale;
  return draft;
}

function fail(input: { shipId: string; role: FitRole; budget: number }, error: string): FitResult {
  return {
    ok: false,
    error,
    shipId: input.shipId,
    shipName: "",
    role: input.role,
    budget: input.budget,
    source: "optimizer",
    slots: [],
    stats: emptyStats(),
    warnings: [],
  };
}

function compareSlots(a: Hardpoint, b: Hardpoint): number {
  const rank: Record<ComponentType, number> = { power: 0, cooler: 1, shield: 2, quantum: 3, weapon: 4 };
  const typeDelta = rank[a.type] - rank[b.type];
  if (typeDelta !== 0) return typeDelta;
  if (a.crew !== b.crew) return a.crew === "pilot" ? -1 : 1;
  return a.id.localeCompare(b.id);
}

function matchingComponents(catalog: FitCatalog, slot: Hardpoint): FitComponent[] {
  return catalog.components.filter((item) => item.type === slot.type && item.size === slot.size);
}

function cheapestPrice(catalog: FitCatalog, slot: Hardpoint): number {
  const matching = matchingComponents(catalog, slot);
  if (matching.length === 0) return 0;
  return matching.reduce((min, item) => Math.min(min, item.price), Infinity);
}

function scoreComponent(component: FitComponent, role: FitRole, crew: "pilot" | "turret"): number {
  const stealth = role === "stealth";
  const signature = component.em + component.ir;
  const burst = component.burstDps ?? 0;
  const sustained = component.sustainedDps ?? 0;
  const crewMul = crew === "turret" ? (role === "multicrew" || role === "pve" ? 0.85 : 0.55) : 1;
  let score = 0;
  if (component.type === "weapon") {
    const burstW = role === "pvp" ? 1.15 : role === "stealth" ? 0.35 : role === "cargo" || role === "mining" ? 0.2 : 0.45;
    const sustW = role === "pve" || role === "multicrew" ? 1.15 : role === "pvp" ? 0.45 : 0.3;
    score += (burst * burstW + sustained * sustW) * crewMul;
    if (component.kind === "gatling" && (role === "pve" || role === "stealth" || role === "mining")) score += 18;
    if (component.kind === "repeater" && (role === "pve" || role === "multicrew")) score += 12;
    if (component.kind === "cannon" && role === "pvp") score += 16;
  }
  if (component.type === "shield") {
    score += (component.shieldHp ?? 0) / (stealth ? 90 : 28);
  }
  if (component.type === "power") {
    score += (component.output ?? 0) * (stealth ? 5 : 9);
  }
  if (component.type === "cooler") {
    score += (component.cooling ?? 0) * 2.2;
  }
  if (component.type === "quantum") {
    const efficiency = component.efficiency ?? 80;
    const speed = component.speedKms ?? 0;
    if (role === "cargo" || role === "mining") score += 9000 / efficiency + speed / 25000;
    else if (role === "pvp") score += speed / 7000;
    else score += speed / 14000 + 4000 / efficiency;
  }
  const preferred = PREFERRED[role];
  const gradeIndex = preferred.indexOf(component.grade);
  if (gradeIndex === 0) score += 36;
  else if (gradeIndex === 1) score += 14;
  score -= signature * (stealth ? 4.5 : 0.12);
  score -= component.heat * 0.15;
  score -= component.price / (role === "cargo" || role === "mining" ? 45000 : 90000);
  return score;
}

function compareChoice(a: FitComponent, b: FitComponent, role: FitRole, crew: "pilot" | "turret"): number {
  const delta = scoreComponent(a, role, crew) - scoreComponent(b, role, crew);
  if (Math.abs(delta) > 0.01) return delta;
  if (a.price !== b.price) return b.price - a.price;
  return b.id.localeCompare(a.id);
}

interface Grid {
  draw: number;
  output: number;
  heat: number;
  cooling: number;
  cost: number;
}

function gridOf(chosen: Map<string, FitComponent | null>): Grid {
  const grid: Grid = { draw: 0, output: 0, heat: 0, cooling: 0, cost: 0 };
  for (const component of chosen.values()) {
    if (!component) continue;
    grid.draw += component.powerDraw;
    grid.output += component.output ?? 0;
    grid.heat += component.heat;
    grid.cooling += component.cooling ?? 0;
    grid.cost += component.price;
  }
  return grid;
}

function repairConstraint(
  catalog: FitCatalog,
  ship: FitShip,
  chosen: Map<string, FitComponent | null>,
  budget: number,
  role: FitRole,
  kind: "power" | "heat",
): boolean {
  const offender = () => {
    const grid = gridOf(chosen);
    return kind === "power" ? grid.draw > grid.output + 0.05 : grid.heat > grid.cooling + 0.05;
  };
  if (!offender()) return false;

  const supportType: ComponentType = kind === "power" ? "power" : "cooler";
  for (const slot of ship.hardpoints.filter((item) => item.type === supportType)) {
    const current = chosen.get(slot.id);
    if (!current) continue;
    const alts = matchingComponents(catalog, slot)
      .filter((item) => item.id !== current.id)
      .filter((item) => (kind === "power" ? (item.output ?? 0) > (current.output ?? 0) : (item.cooling ?? 0) > (current.cooling ?? 0)))
      .sort((a, b) => a.price - b.price);
    for (const alt of alts) {
      const nextCost = gridOf(chosen).cost - current.price + alt.price;
      if (nextCost > budget) continue;
      chosen.set(slot.id, alt);
      if (!offender()) return false;
    }
  }

  if (!offender()) return false;
  const weapons = ship.hardpoints.filter((slot) => slot.type === "weapon" && chosen.get(slot.id));
  weapons.sort((a, b) => {
    if (a.crew !== b.crew) return a.crew === "turret" ? -1 : 1;
    const ca = chosen.get(a.id)!;
    const cb = chosen.get(b.id)!;
    const loadA = kind === "power" ? ca.powerDraw : ca.heat;
    const loadB = kind === "power" ? cb.powerDraw : cb.heat;
    return loadB - loadA;
  });

  let dropped = false;
  for (const slot of weapons) {
    if (!offender()) break;
    const current = chosen.get(slot.id);
    if (!current) continue;
    const alts = matchingComponents(catalog, slot)
      .filter((item) => item.id !== current.id)
      .filter((item) => (kind === "power" ? item.powerDraw < current.powerDraw : item.heat < current.heat))
      .filter((item) => gridOf(chosen).cost - current.price + item.price <= budget)
      .sort((a, b) => compareChoice(b, a, role, slot.crew));
    if (alts.length > 0) {
      chosen.set(slot.id, alts[0]);
      if (!offender()) break;
      continue;
    }
    chosen.set(slot.id, null);
    dropped = true;
  }
  return dropped;
}

function upgrade(
  catalog: FitCatalog,
  ship: FitShip,
  chosen: Map<string, FitComponent | null>,
  budget: number,
  role: FitRole,
): void {
  for (let pass = 0; pass < 24; pass += 1) {
    let best: { slot: Hardpoint; component: FitComponent; gain: number } | null = null;
    for (const slot of ship.hardpoints) {
      const current = chosen.get(slot.id);
      const currentScore = current ? scoreComponent(current, role, slot.crew) : -1e9;
      for (const alt of matchingComponents(catalog, slot)) {
        if (current && alt.id === current.id) continue;
        const cost = gridOf(chosen).cost - (current?.price ?? 0) + alt.price;
        if (cost > budget) continue;
        const gain = scoreComponent(alt, role, slot.crew) - (current ? currentScore : 0);
        if (gain <= 0.5) continue;
        const previous = chosen.get(slot.id) ?? null;
        chosen.set(slot.id, alt);
        const grid = gridOf(chosen);
        const legal = grid.draw <= grid.output + 0.05 && grid.heat <= grid.cooling + 0.05;
        chosen.set(slot.id, previous);
        if (!legal) continue;
        if (!best || gain > best.gain) best = { slot, component: alt, gain };
      }
    }
    if (!best) break;
    chosen.set(best.slot.id, best.component);
  }
}

function materialize(
  ship: FitShip,
  chosen: Map<string, FitComponent | null>,
  role: FitRole,
  budget: number,
  source: "optimizer" | "llm",
  warnings: string[],
): FitResult {
  const slots: SlotPick[] = ship.hardpoints.map((slot) => ({
    hardpointId: slot.id,
    type: slot.type,
    size: slot.size,
    crew: slot.crew,
    component: chosen.get(slot.id) ?? null,
  }));
  const stats = emptyStats();
  let quantum: FitComponent | null = null;
  for (const slot of slots) {
    const component = slot.component;
    if (!component) continue;
    stats.cost += component.price;
    stats.powerDraw += component.powerDraw;
    stats.powerOutput += component.output ?? 0;
    stats.heat += component.heat;
    stats.cooling += component.cooling ?? 0;
    stats.em += component.em;
    stats.ir += component.ir;
    stats.shieldHp += component.shieldHp ?? 0;
    const burst = component.burstDps ?? 0;
    const sustained = component.sustainedDps ?? 0;
    stats.burstDps += burst;
    stats.sustainedDps += sustained;
    if (slot.crew === "pilot") {
      stats.pilotBurstDps += burst;
      stats.pilotSustainedDps += sustained;
    } else {
      stats.turretBurstDps += burst;
      stats.turretSustainedDps += sustained;
    }
    if (component.type === "quantum") quantum = component;
  }
  if (quantum?.speedKms) stats.quantumSpeedKms = quantum.speedKms;
  if (quantum?.efficiency) {
    stats.quantumRangeGm = Math.round((ship.quantumFuelScu * 1_000_000) / quantum.efficiency);
  }
  stats.cost = Math.round(stats.cost);
  stats.burstDps = Math.round(stats.burstDps);
  stats.sustainedDps = Math.round(stats.sustainedDps);
  stats.pilotBurstDps = Math.round(stats.pilotBurstDps);
  stats.pilotSustainedDps = Math.round(stats.pilotSustainedDps);
  stats.turretBurstDps = Math.round(stats.turretBurstDps);
  stats.turretSustainedDps = Math.round(stats.turretSustainedDps);
  stats.powerDraw = Math.round(stats.powerDraw * 10) / 10;
  stats.heat = Math.round(stats.heat * 10) / 10;
  return {
    ok: true,
    shipId: ship.id,
    shipName: ship.name,
    role,
    budget,
    source,
    slots,
    stats,
    warnings,
  };
}

function emptyStats(): FitStats {
  return {
    burstDps: 0,
    sustainedDps: 0,
    pilotBurstDps: 0,
    pilotSustainedDps: 0,
    turretBurstDps: 0,
    turretSustainedDps: 0,
    shieldHp: 0,
    quantumSpeedKms: 0,
    quantumRangeGm: 0,
    cost: 0,
    powerDraw: 0,
    powerOutput: 0,
    heat: 0,
    cooling: 0,
    em: 0,
    ir: 0,
  };
}
