export interface MiningShip {
  id: string;
  name: string;
  maker: string;
  laserSize: number;
  minMass: number;
  maxMass: number;
  role: string;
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
  window: number;
  instability: number;
  extraction: number;
  moduleSlots: number;
  price: number;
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

const POWER_MUL_MIN = 0.4;
const POWER_MUL_MAX = 2.2;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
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
  let resistanceAdd = 0;
  let instabilityAdd = 0;
  let extractionMul = 1;
  let timeMul = 1;
  let inertReduction = 0;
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

function round(n: number): number {
  return Math.round(n * 10) / 10;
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
    const lasers = catalog.lasers.filter((laser) => laser.size === ship.laserSize);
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
      const key = `${advice.shipId}|${advice.laserId}|${advice.moduleIds.join(",")}|${advice.gadgetId ?? ""}`;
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
