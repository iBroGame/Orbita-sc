export interface MiningShip {
  id: string;
  name: string;
  maker: string;
  laserSize: number;
  minMass: number;
  maxMass: number;
  role: string;
  /** Number of mining laser turrets on one ship (MOLE = 3, others = 1). */
  laserCount?: number;
  /** Bespoke hardware-locked laser id (e.g. Drake Golem -> "pitman-s1"). */
  fixedLaserId?: string;
  /** SCU of ore the ship carries with stock pods. */
  holdScu?: number;
  /** Swappable ore pods: stock, Argo 12 SCU, crafted "Enhanced" 15 SCU, Golem MC-4 20 SCU (citadelsc.com, 4.10). */
  pods?: { count: number; options: Array<{ id: string; podScu: number }> };
}

export interface HoldOption {
  id: string;
  count: number;
  podScu: number;
  scu: number;
}

/** Hold sizes a mining ship can run with, smallest first. Ships without pods get their fixed hold. */
export function holdOptions(ship: MiningShip): HoldOption[] {
  if (!ship.pods) return [{ id: "stock", count: 1, podScu: ship.holdScu ?? 0, scu: ship.holdScu ?? 0 }];
  return ship.pods.options
    .map((option) => ({ id: option.id, count: ship.pods!.count, podScu: option.podScu, scu: option.podScu * ship.pods!.count }))
    .sort((a, b) => a.scu - b.scu);
}

export interface MiningLaser {
  id: string;
  name: string;
  size: number;
  power: number;
  rawPowerMin?: number;
  rawPowerMax?: number;
  window: number;
  instability: number;
  resistanceAdd?: number;
  inertReduction?: number;
  extraction: number;
  moduleSlots: number;
  price: number;
  /** If set, this laser is hardware-locked to one ship (e.g. Pitman S1 -> golem). */
  bespokeShipId?: string;
}

export interface MiningModule {
  id: string;
  name: string;
  kind: "passive" | "active";
  powerMul?: number;
  windowAdd?: number;
  resistanceAdd?: number;
  instabilityAdd?: number;
  extractionMul?: number;
  inertReduction?: number;
  timeMul?: number;
  price: number;
  uses: number | null;
  durationSec: number | null;
}

/** Physical mining gadget placed ONCE on the rock (Sabir, BoreMax, Optimax, etc.). */
export interface MiningGadget {
  id: string;
  name: string;
  resistanceAdd?: number;
  instabilityAdd?: number;
  windowAdd?: number;
  timeMul?: number;
  price: number;
}

export interface SignatureRow {
  id: string;
  oreId: string | null;
  kind: "asteroid" | "deposit";
  rsMin: number;
  rsMax: number;
  resMin: number;
  resMax: number;
  instMin: number;
  instMax: number;
  massMin: number;
  massMax: number;
}

export interface MiningCatalog {
  patch: string;
  note: string;
  ships: MiningShip[];
  lasers: MiningLaser[];
  modules: MiningModule[];
  gadgets?: MiningGadget[];
  signatures: SignatureRow[];
}

export type Verdict = "easy" | "borderline" | "impossible";

export interface CrackInput {
  shipId: string;
  laserId: string;
  moduleIds: string[];
  gadgetId: string | null;
  mass: number;
  resistance: number;
  instability: number;
}

export interface CrackResult {
  ok: boolean;
  error?: string;
  verdict: Verdict;
  effectivePower: number;
  effectiveResistance: number;
  effectiveInstability: number;
  window: number;
  margin: number;
  control: number;
  timeSec: number;
  massOk: boolean;
  reachable: boolean;
  cost: number;
  slotsUsed: number;
  slotLimit: number;
  inertReduction: number;
  shipId: string;
  laserId: string;
  moduleIds: string[];
  gadgetId: string | null;
}

export interface MiningAdvice {
  shipId: string;
  shipName: string;
  laserId: string;
  laserName: string;
  moduleIds: string[];
  moduleNames: string[];
  gadgetId: string | null;
  gadgetName: string | null;
  cost: number;
  crack: CrackResult;
}

/** Return lasers legal for a ship (respecting bespoke hardware-locked heads like Drake Golem's Pitman S1). */
export function compatibleLasers(catalog: MiningCatalog, ship: MiningShip): MiningLaser[] {
  if (ship.fixedLaserId) {
    const fixed = catalog.lasers.find((l) => l.id === ship.fixedLaserId);
    return fixed ? [fixed] : [];
  }
  return catalog.lasers.filter((l) => l.size === ship.laserSize && (!l.bespokeShipId || l.bespokeShipId === ship.id));
}

const POWER_MUL_MIN = 0.4;
const POWER_MUL_MAX = 2.2;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

function combinations<T>(items: T[], max: number): T[][] {
  const out: T[][] = [[]];
  const walk = (start: number, acc: T[]) => {
    if (acc.length >= max) return;
    for (let i = start; i < items.length; i += 1) {
      acc.push(items[i]);
      out.push(acc.slice());
      walk(i + 1, acc);
      acc.pop();
    }
  };
  walk(0, []);
  return out;
}

export function crackRock(catalog: MiningCatalog, input: CrackInput): CrackResult {
  const empty: CrackResult = {
    ok: false,
    verdict: "impossible",
    effectivePower: 0,
    effectiveResistance: 0,
    effectiveInstability: 0,
    window: 0,
    margin: 0,
    control: 0,
    timeSec: 0,
    massOk: false,
    reachable: false,
    cost: 0,
    slotsUsed: 0,
    slotLimit: 0,
    inertReduction: 0,
    shipId: input.shipId,
    laserId: input.laserId,
    moduleIds: input.moduleIds,
    gadgetId: input.gadgetId,
  };

  const ship = catalog.ships.find((item) => item.id === input.shipId);
  const laser = catalog.lasers.find((item) => item.id === input.laserId);
  if (!ship) return { ...empty, error: "unknown-ship" };
  if (!laser) return { ...empty, error: "unknown-laser" };
  if (laser.size !== ship.laserSize) return { ...empty, error: "laser-size" };
  if (ship.fixedLaserId && laser.id !== ship.fixedLaserId) return { ...empty, error: "laser-fixed" };
  if (laser.bespokeShipId && laser.bespokeShipId !== ship.id) return { ...empty, error: "laser-bespoke" };
  if (!Number.isFinite(input.mass) || input.mass <= 0) return { ...empty, error: "bad-mass" };
  if (!Number.isFinite(input.resistance) || input.resistance < 0 || input.resistance > 100) {
    return { ...empty, error: "bad-resistance" };
  }
  if (!Number.isFinite(input.instability) || input.instability < 0 || input.instability > 100) {
    return { ...empty, error: "bad-instability" };
  }

  const uniqueModules = [...new Set(input.moduleIds)];
  if (uniqueModules.length !== input.moduleIds.length) return { ...empty, error: "duplicate-module" };
  const fitted: MiningModule[] = [];
  for (const id of uniqueModules) {
    const mod = catalog.modules.find((item) => item.id === id);
    if (!mod) return { ...empty, error: "unknown-module" };
    fitted.push(mod);
  }
  if (fitted.length > laser.moduleSlots) return { ...empty, error: "too-many-modules" };

  let gadget: MiningModule | null = null;
  if (input.gadgetId) {
    const found = catalog.modules.find((item) => item.id === input.gadgetId);
    if (!found) return { ...empty, error: "unknown-gadget" };
    if (found.kind !== "active") return { ...empty, error: "gadget-not-active" };
    gadget = found;
  }

  let powerMul = 1;
  let windowAdd = 0;
  let resistanceAdd = laser.resistanceAdd ?? 0;
  let instabilityAdd = 0;
  let extractionMul = 1;
  let timeMul = 1;
  let inertReduction = laser.inertReduction ?? 0;
  let cost = laser.price;
  for (const mod of [...fitted, ...(gadget ? [gadget] : [])]) {
    powerMul *= mod.powerMul ?? 1;
    windowAdd += mod.windowAdd ?? 0;
    resistanceAdd += mod.resistanceAdd ?? 0;
    instabilityAdd += mod.instabilityAdd ?? 0;
    extractionMul *= mod.extractionMul ?? 1;
    timeMul *= mod.timeMul ?? 1;
    inertReduction += mod.inertReduction ?? 0;
    cost += mod.price;
  }
  powerMul = clamp(powerMul, POWER_MUL_MIN, POWER_MUL_MAX);
  resistanceAdd = clamp(resistanceAdd, -40, 40);

  const effectivePower = clamp(laser.power * powerMul, 0, 100);
  const effectiveResistance = clamp(input.resistance + resistanceAdd, 0, 100);
  const effectiveInstability = clamp(input.instability + laser.instability + instabilityAdd, 0, 100);
  const window = Math.max(4, laser.window + windowAdd);
  const bandLow = effectiveResistance - window / 2;
  const margin = effectivePower - bandLow;
  const reachable = bandLow <= 100 && effectivePower + 1e-6 >= bandLow;
  const control = window - effectiveInstability * 0.5;
  const massOk = input.mass >= ship.minMass && input.mass <= ship.maxMass;

  let verdict: Verdict = "borderline";
  if (!massOk || !reachable || control <= 0) verdict = "impossible";
  else if (margin >= 14 && control >= 8 && effectiveInstability <= 45) verdict = "easy";

  const timeSec =
    ((input.mass * (0.35 + effectiveResistance / 140)) / ((Math.max(effectivePower, 1) / 40) * extractionMul)) *
    timeMul;

  return {
    ok: true,
    verdict,
    effectivePower: round(effectivePower),
    effectiveResistance: round(effectiveResistance),
    effectiveInstability: round(effectiveInstability),
    window: round(window),
    margin: round(margin),
    control: round(control),
    timeSec: round(timeSec),
    massOk,
    reachable,
    cost,
    slotsUsed: fitted.length,
    slotLimit: laser.moduleSlots,
    inertReduction,
    shipId: ship.id,
    laserId: laser.id,
    moduleIds: fitted.map((mod) => mod.id),
    gadgetId: gadget?.id ?? null,
  };
}

export function adviseMining(
  catalog: MiningCatalog,
  input: { mass: number; resistance: number; instability: number; shipId?: string | null },
): { recommendations: MiningAdvice[]; closest: MiningAdvice | null } {
  const ships = input.shipId
    ? catalog.ships.filter((ship) => ship.id === input.shipId)
    : catalog.ships;
  const gadgets: Array<MiningModule | null> = [null, ...catalog.modules.filter((mod) => mod.kind === "active")];
  const moduleCombos = combinations(catalog.modules, 3);

  const ranked: MiningAdvice[] = [];
  let closest: MiningAdvice | null = null;
  let closestScore = -Infinity;

  for (const ship of ships) {
    if (input.mass > ship.maxMass || input.mass < ship.minMass) continue;
    const lasers = compatibleLasers(catalog, ship);
    for (const laser of lasers) {
      for (const combo of moduleCombos) {
        if (combo.length > laser.moduleSlots) continue;
        for (const gadget of gadgets) {
          const crack = crackRock(catalog, {
            shipId: ship.id,
            laserId: laser.id,
            moduleIds: combo.map((mod) => mod.id),
            gadgetId: gadget?.id ?? null,
            mass: input.mass,
            resistance: input.resistance,
            instability: input.instability,
          });
          if (!crack.ok) continue;
          const advice = toAdvice(catalog, ship, laser, crack);
          if (crack.verdict === "impossible") {
            const score = crack.margin + crack.control * 0.25 - crack.cost / 1_000_000;
            if (score > closestScore) {
              closestScore = score;
              closest = advice;
            }
            continue;
          }
          ranked.push(advice);
        }
      }
    }
  }

  ranked.sort((a, b) => {
    const verdictDelta = verdictRank(a.crack.verdict) - verdictRank(b.crack.verdict);
    if (verdictDelta !== 0) return verdictDelta;
    if (a.cost !== b.cost) return a.cost - b.cost;
    if (a.crack.timeSec !== b.crack.timeSec) return a.crack.timeSec - b.crack.timeSec;
    return a.laserId.localeCompare(b.laserId);
  });

  const seen = new Set<string>();
  const recommendations: MiningAdvice[] = [];
  const consider = (preferNewLaser: boolean) => {
    for (const advice of ranked) {
      if (recommendations.length === 3) return;
      const key = `${advice.shipId}|${advice.laserId}|${advice.moduleIds.join(",")}| ${advice.gadgetId ?? ""}`;
      if (seen.has(key)) continue;
      if (
        preferNewLaser &&
        recommendations.some((picked) => picked.shipId === advice.shipId && picked.laserId === advice.laserId)
      ) {
        continue;
      }
      seen.add(key);
      recommendations.push(advice);
    }
  };
  consider(true);
  consider(false);

  return { recommendations, closest: recommendations.length ? null : closest };
}

function verdictRank(verdict: Verdict): number {
  if (verdict === "easy") return 0;
  if (verdict === "borderline") return 1;
  return 2;
}

function toAdvice(catalog: MiningCatalog, ship: MiningShip, laser: MiningLaser, crack: CrackResult): MiningAdvice {
  const names = crack.moduleIds.map((id) => catalog.modules.find((mod) => mod.id === id)?.name ?? id);
  const gadgetName = crack.gadgetId
    ? (catalog.modules.find((mod) => mod.id === crack.gadgetId)?.name ?? crack.gadgetId)
    : null;
  return {
    shipId: ship.id,
    shipName: ship.name,
    laserId: laser.id,
    laserName: laser.name,
    moduleIds: crack.moduleIds,
    moduleNames: names,
    gadgetId: crack.gadgetId,
    gadgetName,
    cost: crack.cost,
    crack,
  };
}

// =============================================================================
// MULTI-SHIP / WING ROCK CRACKING ENGINE (1, 2, 3+ ships / MOLE turrets)
// =============================================================================

export type WingRole = "power" | "stability" | "balanced";

export interface WingUnitInput {
  shipId: string;
  laserId: string;
  moduleIds: string[];
  /** Optional pod id ("stock" | "mc4" | "argo" | "enhanced"). Defaults to stock. */
  podId?: string;
  /** Optional group key so multiple turrets on the same MOLE don't multiply its 96 SCU hold. */
  hullKey?: string;
  role?: WingRole;
}

export interface WingCrackInput {
  units: WingUnitInput[];
  /** Physical rock gadget (Sabir / BoreMax / Optimax / etc.) applied ONCE to the rock. */
  gadgetId: string | null;
  mass: number;
  resistance: number;
  instability: number;
  kind?: "asteroid" | "deposit";
}

export interface WingUnitSummary {
  shipId: string;
  shipName: string;
  laserId: string;
  laserName: string;
  moduleIds: string[];
  moduleNames: string[];
  role: WingRole;
  unitPower: number;
  unitWindow: number;
  holdScu: number;
  cost: number;
  fixedLaser: boolean;
  turretIndex?: number;
  turretTotal?: number;
}

export interface WingCrackResult {
  ok: boolean;
  error?: string;
  verdict: Verdict;
  totalPower: number;
  requiredPower: number;
  effectiveResistance: number;
  effectiveInstability: number;
  window: number;
  margin: number;
  control: number;
  timeSec: number;
  wingMaxMass: number;
  massOk: boolean;
  reachable: boolean;
  totalHoldScu: number;
  maxHoldScu: number;
  totalCost: number;
  gadgetId: string | null;
  gadgetName: string | null;
  units: WingUnitSummary[];
}

export interface FleetShipSpec {
  shipId: string;
  /** Number of ships of this model in the wing (e.g. 2 for 2x Golem). */
  count: number;
  /** For multi-turret ships like MOLE: active laser heads per ship (1..3). Defaults to 1. */
  headsPerShip?: number;
  podId?: string;
}

export interface WingAlternative {
  label: string;
  fleet: FleetShipSpec[];
  result: WingCrackResult;
  /** True when the rock exceeds a single S1 ship and normally calls for a MOLE, yet this wing cracks it. */
  moleEquivalent: boolean;
}

export interface WingAdviceResult {
  rockClass: "deposit" | "solo-s1" | "mole-class" | "heavy-wing";
  selected: WingCrackResult | null;
  alternatives: WingAlternative[];
}

export interface OreCapabilityRow {
  id: string;
  oreId: string | null;
  kind: "asteroid" | "deposit";
  status: "easy" | "gadget" | "impossible";
  maxMassEasy: number;
  maxMassWithGadget: number;
  typicalMassMin: number;
  typicalMassMax: number;
  typicalResistance: number;
  typicalInstability: number;
}

export type FleetUpgradeTipKey =
  | "add-gadget"
  | "add-ship"
  | "upgrade-pods"
  | "maxed";

export interface FleetCapabilityResult {
  ok: boolean;
  error?: string;
  fleet: FleetShipSpec[];
  easyMass: number;
  limitMass: number;
  totalHoldScu: number;
  maxHoldScu: number;
  recommendedPassive: WingCrackResult;
  recommendedWithGadget: WingCrackResult;
  ores: OreCapabilityRow[];
  upgradeTip: { key: FleetUpgradeTipKey; gadgetName?: string; nextMass?: number; extraScu?: number };
}

function getGadgets(catalog: MiningCatalog): MiningGadget[] {
  return catalog.gadgets ?? [];
}

function unitHoldScu(ship: MiningShip, podId?: string): { stock: number; selected: number; max: number } {
  const opts = holdOptions(ship);
  const stock = opts[0]?.scu ?? ship.holdScu ?? 0;
  const max = opts[opts.length - 1]?.scu ?? stock;
  const picked = podId ? opts.find((o) => o.id === podId)?.scu ?? stock : stock;
  return { stock, selected: picked, max };
}

/**
 * Honest multi-laser rock cracking calculation:
 * - Beam powers sum across all active lasers.
 * - Rock gadget (Sabir / BoreMax / Optimax) applies ONCE to the rock, never duplicated per ship.
 * - Beam resistance and instability modifiers combine multiplicatively (Star Citizen multi-beam model).
 * - Optimal charge window is the power-weighted average across beams + gadget bonus once.
 * - Wing mass capacity scales with combined beam power; MOLE hulls count SCU once even with 2-3 turrets.
 */
export function crackRockWing(catalog: MiningCatalog, input: WingCrackInput): WingCrackResult {
  const empty: WingCrackResult = {
    ok: false,
    verdict: "impossible",
    totalPower: 0,
    requiredPower: 0,
    effectiveResistance: 0,
    effectiveInstability: 0,
    window: 0,
    margin: 0,
    control: 0,
    timeSec: 0,
    wingMaxMass: 0,
    massOk: false,
    reachable: false,
    totalHoldScu: 0,
    maxHoldScu: 0,
    totalCost: 0,
    gadgetId: input.gadgetId,
    gadgetName: null,
    units: [],
  };

  if (!Array.isArray(input.units) || input.units.length === 0) {
    return { ...empty, error: "no-units" };
  }
  if (!Number.isFinite(input.mass) || input.mass <= 0) return { ...empty, error: "bad-mass" };
  if (!Number.isFinite(input.resistance) || input.resistance < 0 || input.resistance > 100) {
    return { ...empty, error: "bad-resistance" };
  }
  if (!Number.isFinite(input.instability) || input.instability < 0 || input.instability > 100) {
    return { ...empty, error: "bad-instability" };
  }

  let gadget: MiningGadget | null = null;
  if (input.gadgetId) {
    const found = getGadgets(catalog).find((g) => g.id === input.gadgetId);
    if (!found) return { ...empty, error: "unknown-gadget" };
    gadget = found;
  }

  let totalPower = 0;
  let wingMaxMass = 0;
  let beamResMul = 1;
  let beamInstMul = 1;
  let headInstSum = 0;
  let weightedWindowSum = 0;
  let totalExtraction = 0;
  let timeMul = gadget?.timeMul ?? 1;
  let totalCost = gadget?.price ?? 0;
  let totalHoldScu = 0;
  let maxHoldScu = 0;
  let hasDepositShip = false;
  let hasAsteroidShip = false;
  const seenHulls = new Set<string>();
  const hullTotals = new Map<string, number>();
  const hullCounters = new Map<string, number>();
  for (let i = 0; i < input.units.length; i += 1) {
    const hk = input.units[i].hullKey ?? `unit-${i}`;
    hullTotals.set(hk, (hullTotals.get(hk) ?? 0) + 1);
  }
  const unitSummaries: WingUnitSummary[] = [];

  for (let i = 0; i < input.units.length; i += 1) {
    const u = input.units[i];
    const ship = catalog.ships.find((s) => s.id === u.shipId);
    const laser = catalog.lasers.find((l) => l.id === u.laserId);
    if (!ship) return { ...empty, error: "unknown-ship" };
    if (!laser) return { ...empty, error: "unknown-laser" };
    if (laser.size !== ship.laserSize) return { ...empty, error: "laser-size" };
    if (ship.fixedLaserId && laser.id !== ship.fixedLaserId) return { ...empty, error: "laser-fixed" };
    if (laser.bespokeShipId && laser.bespokeShipId !== ship.id) return { ...empty, error: "laser-bespoke" };

    const uniqueMods = [...new Set(u.moduleIds)];
    if (uniqueMods.length !== u.moduleIds.length) return { ...empty, error: "duplicate-module" };
    if (uniqueMods.length > laser.moduleSlots) return { ...empty, error: "too-many-modules" };

    const mods: MiningModule[] = [];
    for (const mid of uniqueMods) {
      const m = catalog.modules.find((item) => item.id === mid);
      if (!m) return { ...empty, error: "unknown-module" };
      mods.push(m);
    }

    if (ship.role === "deposit") hasDepositShip = true;
    else hasAsteroidShip = true;

    let powerMul = 1;
    let windowAdd = 0;
    let resMod = laser.resistanceAdd ?? 0;
    let instMod = 0;
    let extMul = 1;
    let unitCost = laser.price;

    for (const m of mods) {
      powerMul *= m.powerMul ?? 1;
      windowAdd += m.windowAdd ?? 0;
      resMod += m.resistanceAdd ?? 0;
      instMod += m.instabilityAdd ?? 0;
      extMul *= m.extractionMul ?? 1;
      timeMul *= m.timeMul ?? 1;
      unitCost += m.price;
    }

    powerMul = clamp(powerMul, POWER_MUL_MIN, POWER_MUL_MAX);
    resMod = clamp(resMod, -45, 35);
    instMod = clamp(instMod, -45, 35);

    const unitPower = laser.power * powerMul;
    const unitWindow = Math.max(4, laser.window + windowAdd);
    // Each active beam contributes mass capacity proportional to its ship class & power boost.
    // For MOLE (laserCount=3), a single turret handles ~15,000 kg; 2-3 turrets scale smoothly beyond 25-35t.
    const perHeadBaseMass = ship.id === "mole" ? 15000 : ship.maxMass;
    const unitMaxMass = perHeadBaseMass * clamp(1 + (powerMul - 1) * 0.45, 0.75, 1.25);

    totalPower += unitPower;
    wingMaxMass += unitMaxMass;
    beamResMul *= 1 + resMod / 100;
    beamInstMul *= 1 + instMod / 100;
    headInstSum += laser.instability;
    weightedWindowSum += unitWindow * unitPower;
    totalExtraction += laser.extraction * extMul;
    totalCost += unitCost;

    const hullKey = u.hullKey ?? `unit-${i}`;
    const holds = unitHoldScu(ship, u.podId);
    if (!seenHulls.has(hullKey)) {
      seenHulls.add(hullKey);
      totalHoldScu += holds.selected;
      maxHoldScu += holds.max;
    }

    const tTotal = hullTotals.get(hullKey) ?? 1;
    const tIdx = (hullCounters.get(hullKey) ?? 0) + 1;
    hullCounters.set(hullKey, tIdx);
    unitSummaries.push({
      shipId: ship.id,
      shipName: ship.name,
      laserId: laser.id,
      laserName: laser.name,
      moduleIds: mods.map((m) => m.id),
      moduleNames: mods.map((m) => m.name),
      role: u.role ?? "balanced",
      unitPower: round(unitPower),
      unitWindow: round(unitWindow),
      holdScu: holds.selected,
      cost: unitCost,
      fixedLaser: Boolean(ship.fixedLaserId),
      turretIndex: tTotal > 1 ? tIdx : undefined,
      turretTotal: tTotal > 1 ? tTotal : undefined,
    });
  }

  const rockKind = input.kind ?? (input.mass <= 25 ? "deposit" : "asteroid");
  const roleMismatch =
    (rockKind === "deposit" && !hasDepositShip) || (rockKind === "asteroid" && !hasAsteroidShip);

  // Rock gadget applies ONCE to the rock (never duplicated across ships in the wing)
  const gadgetResMul = clamp(1 + (gadget?.resistanceAdd ?? 0) / 100, 0.35, 1.35);
  const gadgetInstMul = clamp(1 + (gadget?.instabilityAdd ?? 0) / 100, 0.25, 1.35);
  const gadgetWindowAdd = gadget?.windowAdd ?? 0;

  const effectiveResistance = clamp(input.resistance * gadgetResMul * beamResMul, 0, 100);
  const avgHeadInst = headInstSum / input.units.length;
  const effectiveInstability = clamp((input.instability + avgHeadInst) * gadgetInstMul * beamInstMul, 0, 100);
  const window = Math.max(4, (totalPower > 0 ? weightedWindowSum / totalPower : 4) + gadgetWindowAdd);

  // Gadget lowering resistance also slightly raises practical crackable mass ceiling
  const resistanceMassBonus = gadgetResMul < 1 ? clamp(1 + (1 - gadgetResMul) * 0.3, 1, 1.15) : 1;
  const effectiveWingMaxMass = Math.round(wingMaxMass * resistanceMassBonus);

  // Required fracture power scales honestly with both rock mass and effective resistance
  const massDemand =
    rockKind === "deposit"
      ? (input.mass / 25) * 32
      : (input.mass / 8000) * 56;
  const requiredPower = Math.max(8, massDemand + effectiveResistance * 0.85 - window / 2);
  const margin = totalPower - requiredPower;
  const reachable = !roleMismatch && totalPower + 1e-6 >= requiredPower;
  const control = window - effectiveInstability * 0.48;
  const minShipMass = rockKind === "deposit" ? 0.1 : 50;
  const massOk = !roleMismatch && input.mass >= minShipMass && input.mass <= effectiveWingMaxMass;

  let verdict: Verdict = "borderline";
  if (!massOk || !reachable || control <= 0) verdict = "impossible";
  else if (margin >= 14 && control >= 7 && effectiveInstability <= 48) verdict = "easy";

  const timeSec =
    ((input.mass * (0.32 + effectiveResistance / 140)) /
      Math.max(0.5, (Math.max(totalPower, 1) / 40) * Math.max(totalExtraction, 0.5))) *
    clamp(timeMul, 0.5, 1.5);

  return {
    ok: true,
    verdict,
    totalPower: round(totalPower),
    requiredPower: round(requiredPower),
    effectiveResistance: round(effectiveResistance),
    effectiveInstability: round(effectiveInstability),
    window: round(window),
    margin: round(margin),
    control: round(control),
    timeSec: round(timeSec),
    wingMaxMass: effectiveWingMaxMass,
    massOk,
    reachable,
    totalHoldScu,
    maxHoldScu,
    totalCost,
    gadgetId: gadget?.id ?? null,
    gadgetName: gadget?.name ?? null,
    units: unitSummaries,
  };
}

/** Build role-specialized optimal units for a given fleet spec (power / stability / balanced). */
function buildCandidateFitsForFleet(
  catalog: MiningCatalog,
  fleet: FleetShipSpec[],
  allowActiveModules: boolean,
): WingUnitInput[][] {
  const expanded: Array<{ ship: MiningShip; hullKey: string; podId?: string }> = [];
  for (let fi = 0; fi < fleet.length; fi += 1) {
    const spec = fleet[fi];
    const ship = catalog.ships.find((s) => s.id === spec.shipId);
    if (!ship || spec.count <= 0) continue;
    const heads = clamp(spec.headsPerShip ?? 1, 1, ship.laserCount ?? 1);
    for (let c = 0; c < spec.count; c += 1) {
      const hullKey = `${ship.id}-${fi}-${c}`;
      for (let h = 0; h < heads; h += 1) {
        expanded.push({ ship, hullKey, podId: spec.podId });
      }
    }
  }
  if (expanded.length === 0) return [];

  const pickUnit = (
    ship: MiningShip,
    hullKey: string,
    podId: string | undefined,
    role: WingRole,
  ): WingUnitInput => {
    const lasers = compatibleLasers(catalog, ship);
    // Pick best laser for the role
    const laser =
      lasers.length === 1
        ? lasers[0]
        : role === "power"
          ? [...lasers].sort((a, b) => b.power - a.power)[0]
          : role === "stability"
            ? [...lasers].sort((a, b) => b.window - a.window || a.instability - b.instability)[0]
            : [...lasers].sort((a, b) => b.power * 0.7 + b.window * 1.2 - (a.power * 0.7 + a.window * 1.2))[0];

    const slots = laser.moduleSlots;
    const mods: string[] = [];
    const pool = allowActiveModules
      ? catalog.modules
      : catalog.modules.filter((m) => m.kind === "passive");
    const has = (id: string) => pool.some((m) => m.id === id);

    const pushIf = (id: string) => {
      if (mods.length < slots && has(id) && !mods.includes(id)) mods.push(id);
    };

    if (role === "power") {
      if (allowActiveModules) {
        pushIf("surge");
        pushIf("stampede");
        pushIf("rime");
      }
      pushIf("focus-3");
      pushIf("xtr-xl");
    } else if (role === "stability") {
      pushIf("focus-3");
      if (allowActiveModules) {
        pushIf("rime");
        pushIf("lifeline");
        pushIf("optimum");
      }
      pushIf("xtr-xl");
      pushIf("focus-2");
    } else {
      pushIf("focus-3");
      if (allowActiveModules) {
        pushIf("stampede");
        pushIf("rime");
      }
      pushIf("xtr-xl");
    }

    return {
      shipId: ship.id,
      laserId: laser.id,
      moduleIds: mods,
      podId,
      hullKey,
      role,
    };
  };

  // Strategy 1: All balanced
  const allBalanced = expanded.map((e) => pickUnit(e.ship, e.hullKey, e.podId, "balanced"));
  // Strategy 2: All power (for max mass)
  const allPower = expanded.map((e) => pickUnit(e.ship, e.hullKey, e.podId, "power"));
  // Strategy 3: Split roles (1+ power + 1 stability support) when 2+ beams
  const splitRoles = expanded.map((e, idx) =>
    pickUnit(
      e.ship,
      e.hullKey,
      e.podId,
      expanded.length === 1 ? "balanced" : idx === expanded.length - 1 ? "stability" : "power",
    ),
  );
  // Strategy 4: Heavy stability (for wild Quantainium)
  const allStability = expanded.map((e) => pickUnit(e.ship, e.hullKey, e.podId, "stability"));

  return [allBalanced, splitRoles, allPower, allStability];
}

export function optimizeFleetForRock(
  catalog: MiningCatalog,
  fleet: FleetShipSpec[],
  rock: { mass: number; resistance: number; instability: number; kind?: "asteroid" | "deposit" },
  options?: { allowGadget?: boolean; allowActiveModules?: boolean; forcedGadgetId?: string | null },
): WingCrackResult | null {
  const allowActive = options?.allowActiveModules ?? true;
  const allowGadget = options?.allowGadget ?? true;
  const gadgets: Array<string | null> =
    options?.forcedGadgetId !== undefined
      ? [options.forcedGadgetId]
      : allowGadget
        ? [null, ...getGadgets(catalog).map((g) => g.id)]
        : [null];

  const fits = [
    ...buildCandidateFitsForFleet(catalog, fleet, false),
    ...(allowActive ? buildCandidateFitsForFleet(catalog, fleet, true) : []),
  ];
  if (fits.length === 0) return null;

  let best: WingCrackResult | null = null;
  let bestScore = -Infinity;

  for (const units of fits) {
    for (const gadgetId of gadgets) {
      const res = crackRockWing(catalog, {
        units,
        gadgetId,
        mass: rock.mass,
        resistance: rock.resistance,
        instability: rock.instability,
        kind: rock.kind,
      });
      if (!res.ok) continue;
      // Prefer easy > borderline > impossible, prefer no gadget when already easy, prefer higher margin & control, lower cost
      const vScore = res.verdict === "easy" ? 1_000_000 : res.verdict === "borderline" ? 100_000 : 0;
      const gadgetPenalty = gadgetId ? 250 : 0;
      const activeCount = units.reduce(
        (acc, u) => acc + u.moduleIds.filter((id) => catalog.modules.find((m) => m.id === id)?.kind === "active").length,
        0,
      );
      const score =
        vScore +
        Math.min(res.margin, 60) * 12 +
        Math.min(res.control, 40) * 10 -
        gadgetPenalty -
        activeCount * 80 -
        res.totalCost / 20_000;
      if (score > bestScore) {
        bestScore = score;
        best = res;
      }
    }
  }
  return best;
}

/**
 * Mode 1 («Под камень»):
 * Given rock parameters (mass, resistance, instability, kind) and an optional user fleet:
 * - Optimizes the user's chosen wing (exact heads, modules, roles, shared rock gadget),
 * - Also evaluates standard solo & wing presets so the user immediately sees alternatives
 *   (e.g. "MOLE-class rock -> can also be cracked by 2× Drake Golem").
 */
export function adviseWingForRock(
  catalog: MiningCatalog,
  input: {
    mass: number;
    resistance: number;
    instability: number;
    kind?: "asteroid" | "deposit";
    fleet?: FleetShipSpec[] | null;
  },
): WingAdviceResult {
  const kind = input.kind ?? (input.mass <= 25 ? "deposit" : "asteroid");
  const rock = { mass: input.mass, resistance: input.resistance, instability: input.instability, kind };

  const selected =
    input.fleet && input.fleet.some((f) => f.count > 0)
      ? optimizeFleetForRock(catalog, input.fleet, rock, { allowGadget: true, allowActiveModules: true })
      : null;

  const presets: Array<{ label: string; fleet: FleetShipSpec[] }> =
    kind === "deposit"
      ? [
          { label: "1× ROC", fleet: [{ shipId: "roc", count: 1 }] },
          { label: "1× ROC-DS", fleet: [{ shipId: "roc-ds", count: 1 }] },
          { label: "2× ROC", fleet: [{ shipId: "roc", count: 2 }] },
        ]
      : [
          { label: "1× Golem", fleet: [{ shipId: "golem", count: 1 }] },
          { label: "1× Prospector", fleet: [{ shipId: "prospector", count: 1 }] },
          { label: "2× Golem", fleet: [{ shipId: "golem", count: 2 }] },
          { label: "2× Prospector", fleet: [{ shipId: "prospector", count: 2 }] },
          { label: "1× MOLE (1 голова)", fleet: [{ shipId: "mole", count: 1, headsPerShip: 1 }] },
          { label: "3× Golem", fleet: [{ shipId: "golem", count: 3 }] },
          { label: "1× MOLE (2 головы)", fleet: [{ shipId: "mole", count: 1, headsPerShip: 2 }] },
          { label: "1× MOLE (3 турели)", fleet: [{ shipId: "mole", count: 1, headsPerShip: 3 }] },
          { label: "MOLE + Golem", fleet: [{ shipId: "mole", count: 1, headsPerShip: 2 }, { shipId: "golem", count: 1 }] },
        ];

  const soloS1CanCrack =
    kind === "asteroid" &&
    [
      optimizeFleetForRock(catalog, [{ shipId: "golem", count: 1 }], rock),
      optimizeFleetForRock(catalog, [{ shipId: "prospector", count: 1 }], rock),
    ].some((r) => r && r.verdict !== "impossible");

  const rockClass: WingAdviceResult["rockClass"] =
    kind === "deposit"
      ? "deposit"
      : soloS1CanCrack
        ? "solo-s1"
        : input.mass <= 22000
          ? "mole-class"
          : "heavy-wing";

  const alternatives: WingAlternative[] = [];
  for (const preset of presets) {
    const result = optimizeFleetForRock(catalog, preset.fleet, rock, { allowGadget: true, allowActiveModules: true });
    if (!result || result.verdict === "impossible") continue;
    const isMultiS1 =
      preset.fleet.every((f) => f.shipId === "golem" || f.shipId === "prospector") &&
      preset.fleet.reduce((sum, f) => sum + f.count, 0) >= 2;
    alternatives.push({
      label: preset.label,
      fleet: preset.fleet,
      result,
      moleEquivalent: rockClass !== "solo-s1" && rockClass !== "deposit" && isMultiS1,
    });
  }

  return {
    rockClass,
    selected: selected ?? alternatives[0]?.result ?? null,
    alternatives,
  };
}

/**
 * Mode 2 («От нашей техники»):
 * Given the user's fleet (1, 2, 3+ ships), calculates:
 * - Confident max crackable mass (easy, passive-first),
 * - Limit max crackable mass (with active modules + best rock gadget),
 * - Total wing hold SCU (stock & upgraded pods),
 * - Per-ore availability table across all signatures with exact max crackable mass per ore,
 * - Actionable upgrade tip.
 */
export function analyzeFleetCapability(
  catalog: MiningCatalog,
  input: {
    fleet: FleetShipSpec[];
    allowGadget?: boolean;
    gadgetId?: string | null;
  },
): FleetCapabilityResult {
  const activeFleet = input.fleet.filter((f) => f.count > 0);
  const emptyRes: WingCrackResult = {
    ok: false,
    error: "no-units",
    verdict: "impossible",
    totalPower: 0,
    requiredPower: 0,
    effectiveResistance: 0,
    effectiveInstability: 0,
    window: 0,
    margin: 0,
    control: 0,
    timeSec: 0,
    wingMaxMass: 0,
    massOk: false,
    reachable: false,
    totalHoldScu: 0,
    maxHoldScu: 0,
    totalCost: 0,
    gadgetId: null,
    gadgetName: null,
    units: [],
  };

  if (activeFleet.length === 0) {
    return {
      ok: false,
      error: "no-units",
      fleet: [],
      easyMass: 0,
      limitMass: 0,
      totalHoldScu: 0,
      maxHoldScu: 0,
      recommendedPassive: emptyRes,
      recommendedWithGadget: emptyRes,
      ores: [],
      upgradeTip: { key: "add-ship" },
    };
  }

  const hasDeposit = activeFleet.some((f) => catalog.ships.find((s) => s.id === f.shipId)?.role === "deposit");
  const hasAsteroid = activeFleet.some((f) => catalog.ships.find((s) => s.id === f.shipId)?.role !== "deposit");
  const primaryKind: "asteroid" | "deposit" = hasAsteroid ? "asteroid" : "deposit";
  const allowGadget = input.allowGadget ?? true;

  const findMaxMass = (
    kind: "asteroid" | "deposit",
    resistance: number,
    instability: number,
    requireEasy: boolean,
    withGadgetAndActive: boolean,
  ): number => {
    const hiBound = kind === "deposit" ? 40 : 60000;
    const step = kind === "deposit" ? 0.5 : 100;
    let lo = 0;
    let hi = hiBound;
    let best = 0;
    for (let iter = 0; iter < 18; iter += 1) {
      const mid = (lo + hi) / 2;
      const testMass = Math.max(kind === "deposit" ? 0.2 : 50, mid);
      const res = optimizeFleetForRock(
        catalog,
        activeFleet,
        { mass: testMass, resistance, instability, kind },
        {
          allowGadget: withGadgetAndActive && allowGadget,
          allowActiveModules: withGadgetAndActive,
          forcedGadgetId: withGadgetAndActive ? input.gadgetId : null,
        },
      );
      const ok = res && (requireEasy ? res.verdict === "easy" : res.verdict !== "impossible");
      if (ok) {
        best = testMass;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return kind === "deposit" ? Math.round(best * 2) / 2 : Math.floor(best / step) * step;
  };

  // Reference typical medium-hard asteroid (35% res, 25% inst) or deposit (30% res, 15% inst)
  const refRes = primaryKind === "deposit" ? 30 : 35;
  const refInst = primaryKind === "deposit" ? 15 : 25;

  const easyMass = findMaxMass(primaryKind, refRes, refInst, true, false);
  const limitMass = findMaxMass(primaryKind, refRes, refInst, false, true);

  const recommendedPassive =
    optimizeFleetForRock(
      catalog,
      activeFleet,
      { mass: Math.max(primaryKind === "deposit" ? 5 : 1000, easyMass || 1000), resistance: refRes, instability: refInst, kind: primaryKind },
      { allowGadget: false, allowActiveModules: false },
    ) ?? emptyRes;

  const recommendedWithGadget =
    optimizeFleetForRock(
      catalog,
      activeFleet,
      { mass: Math.max(primaryKind === "deposit" ? 10 : 2000, limitMass || 2000), resistance: refRes, instability: refInst, kind: primaryKind },
      { allowGadget, allowActiveModules: true, forcedGadgetId: input.gadgetId },
    ) ?? emptyRes;

  const ores: OreCapabilityRow[] = [];
  for (const sig of catalog.signatures) {
    if (sig.id === "inert") continue;
    if (sig.kind === "deposit" && !hasDeposit) continue;
    if (sig.kind === "asteroid" && !hasAsteroid) continue;

    const typRes = Math.round((sig.resMin + sig.resMax) / 2);
    const typInst = Math.round((sig.instMin + sig.instMax) / 2);
    const maxEasy = findMaxMass(sig.kind, typRes, typInst, true, false);
    const maxGadget = findMaxMass(sig.kind, typRes, typInst, false, true);

    let status: OreCapabilityRow["status"] = "impossible";
    if (maxEasy >= sig.massMin) status = "easy";
    else if (maxGadget >= sig.massMin) status = "gadget";

    ores.push({
      id: sig.id,
      oreId: sig.oreId,
      kind: sig.kind,
      status,
      maxMassEasy: maxEasy,
      maxMassWithGadget: maxGadget,
      typicalMassMin: sig.massMin,
      typicalMassMax: sig.massMax,
      typicalResistance: typRes,
      typicalInstability: typInst,
    });
  }

  // Actionable upgrade tip
  const totalHoldScu = recommendedWithGadget.totalHoldScu;
  const maxHoldScu = recommendedWithGadget.maxHoldScu;
  let upgradeTip: FleetCapabilityResult["upgradeTip"] = { key: "maxed" };
  if (!allowGadget) {
    const withSabir = findMaxMass(primaryKind, refRes, refInst, false, true);
    upgradeTip = { key: "add-gadget", gadgetName: "Sabir", nextMass: Math.max(limitMass, withSabir) };
  } else if (limitMass < 18000 && primaryKind === "asteroid") {
    const boostedFleet = activeFleet.map((f, idx) => (idx === 0 ? { ...f, count: f.count + 1 } : f));
    const nextRes = optimizeFleetForRock(
      catalog,
      boostedFleet,
      { mass: 18000, resistance: refRes, instability: refInst, kind: primaryKind },
      { allowGadget: true, allowActiveModules: true },
    );
    upgradeTip = { key: "add-ship", nextMass: nextRes?.wingMaxMass ?? limitMass + 8000 };
  } else if (maxHoldScu > totalHoldScu) {
    upgradeTip = { key: "upgrade-pods", extraScu: maxHoldScu - totalHoldScu };
  }

  return {
    ok: true,
    fleet: activeFleet,
    easyMass,
    limitMass,
    totalHoldScu,
    maxHoldScu,
    recommendedPassive,
    recommendedWithGadget,
    ores,
    upgradeTip,
  };
}
