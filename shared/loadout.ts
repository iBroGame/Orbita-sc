import type { FitRole, FitShip, Hardpoint } from "./fit.ts";

/**
 * MFD-aware loadout model for Alpha 4.x (Engineering / Resource Network).
 * Data: data/loadout.json, built by scripts/build_loadout.py from star-citizen.wiki game data + UEX shop prices.
 */

export type SlotType = "weapon" | "shield" | "power" | "cooler" | "quantum";
export type DamageType = "energy" | "ballistic" | "distortion";
export type WeaponProfile = "combo" | "energy" | "ballistic" | "stealth";
export type MfdPreset = "attack" | "balance" | "survival" | "stealth";
export type Segment = "weapons" | "shields" | "engines" | "coolers" | "radar" | "life" | "quantum";
/** MFD rows in the order the in-game Power screen lists them. */
export const SEGMENTS: Segment[] = ["weapons", "shields", "engines", "coolers", "radar", "life", "quantum"];
export type ThermalStatus = "stable" | "tight" | "overheat";

export interface Shop {
  t: string;
  sys: string;
  p: number;
}

export interface LComponent {
  id: string;
  name: string;
  maker: string;
  type: SlotType;
  size: number;
  grade: string;
  cls: string;
  em: number;
  ir: number;
  price: number | null;
  shops: Shop[];
  power?: number;
  coolant?: number;
  kind?: string;
  wtype?: string;
  damage?: DamageType;
  burstDps?: number;
  sustainedDps?: number;
  alpha?: number;
  speed?: number;
  range?: number;
  rpm?: number;
  ammo?: number | null;
  hp?: number;
  regen?: number;
  downDelay?: number | null;
  dmgDelay?: number | null;
  powerMin?: number;
  ranges?: Array<{ start: number; mod: number }>;
  segments?: number;
  coolantGen?: number;
  speedKms?: number;
  spool?: number | null;
  cooldown?: number | null;
  fuelPerGm?: number | null;
}

export interface ShipPower {
  wikiName: string;
  weaponPool: number;
  engines: number;
  radar: number;
  lifeSupport: number;
  other: number;
  stockSegments: number | null;
  coolStock: number | null;
  armorHp: number | null;
  deflPhys: number | null;
  deflEnergy: number | null;
  qtFuel: number | null;
  shieldFace: string | null;
  purchase: Shop[];
  /** Flight model from game data (m/s, deg/s). */
  flight?: {
    scm: number | null;
    boost: number | null;
    nav: number | null;
    toScm: number | null;
    pitch: number | null;
    yaw: number | null;
    roll: number | null;
    pitchBoost: number | null;
    yawBoost: number | null;
    rollBoost: number | null;
  };
  /** Stock-loadout power demand per system, segments (game data). */
  stockPower?: Record<string, number>;
  stockCoolingUse?: number | null;
  emPerSegment?: number | null;
  /** Ship signature from game data (emission already includes the hull signal multiplier). */
  sig?: ShipSig | null;
  /** EM/IR of the stock shields, coolers, power plant and QD (game data), to scale for module swaps. */
  stockMods?: Partial<Record<"shield" | "cooler" | "power" | "quantum", { em: number; ir: number; n: number }>>;
}

export interface ShipSig {
  ir: number;
  em: number;
  emNav: number | null;
  irNav: number | null;
  /** Null for the few hulls whose cross-section is missing in the source. */
  cs: number | null;
  csFaces?: { length: number; width: number; height: number } | null;
  hull: { ir: number; em: number; cs: number };
  emGroups: Record<string, number>;
  emQd: number;
}

export type SigKind = "ir" | "em" | "cs";
export const SIG_KINDS: SigKind[] = ["ir", "em", "cs"];
/** Orbita estimate: a fleet-median ship is picked up by a typical radar at about this range. */
export const SIG_REF_KM = 10;

export interface BuildSignature {
  ir: number;
  em: number;
  cs: number | null;
  /** Signature relative to the median of all ships in the app (1 = typical); null when the source has no value. */
  index: Record<SigKind, number | null>;
  /** Estimated detection range per signature, km (inverse-square vs. fleet median at SIG_REF_KM). */
  km: Record<SigKind, number | null>;
  dominant: SigKind;
  /** Second signature within 15% of the dominant one, if any. */
  runnerUp: SigKind | null;
  detectKm: number;
  hull: { ir: number; em: number; cs: number };
  /** True when one of the stock modules could not be matched, so module swaps are not scaled. */
  partial: boolean;
}

export interface LoadoutData {
  patch: string;
  source: string;
  components: LComponent[];
  ships: Record<string, ShipPower>;
}

export interface Pips {
  weapons: number;
  shields: number;
  engines: number;
  coolers: number;
  radar: number;
  life: number;
  /** Quantum drive draws only while spooled / travelling (NAV); combat presets keep it at 0. */
  quantum: number;
}

export type Picks = Record<string, string | null>;

export interface MfdCaps {
  generation: number;
  fixed: number;
  free: number;
  max: Pips;
  /** Pips the energy weapons need to recharge at full rate (capped by the weapon pool). */
  energyNeed: number;
  /** Minimum shield pips to keep every generator online. */
  shieldsOn: number;
}

export interface Penetration {
  target: string;
  threshold: { phys: number; energy: number };
  energyHits: boolean;
  ballisticHits: boolean;
}

export interface LoadoutStats {
  caps: MfdCaps;
  pips: Pips;
  used: number;
  energyFactor: number;
  shieldFactor: number;
  engineFactor: number;
  dps: { energy: number; ballistic: number; distortion: number; total: number; pilot: number; turret: number };
  rawDps: { energy: number; ballistic: number; distortion: number; total: number };
  maxAlpha: { energy: number; ballistic: number };
  speeds: number[];
  speedSpread: number;
  matched: boolean;
  shieldHp: number;
  shieldRegen: number;
  shieldDownDelay: number | null;
  coolantGen: number;
  coolantMax: number;
  coolantUse: number;
  thermal: ThermalStatus;
  thermalRatio: number;
  /** Fixed consumers, segments: radar, life support, other ship systems. */
  fixedParts: { radar: number; lifeSupport: number; other: number };
  /** Per shield generator: its segment range and the pip registers where regen steps up (game data power_ranges). */
  shieldGroups: Array<{ max: number; regs: number[]; pips: number }>;
  coolantParts: { power: number; radar: number; shields: number; life: number; quantum: number };
  emPips: number | null;
  quantum: { speedKms: number; spool: number | null; rangeGm: number | null; powerOk: boolean; ready: boolean } | null;
  em: number;
  ir: number;
  cost: number;
  unpriced: number;
  shops: Array<{ shop: string; sys: string; items: Array<{ name: string; count: number; price: number }>; total: number }>;
  penetration: Penetration[];
}

export interface AdviseOptions {
  role: FitRole;
  profile: WeaponProfile;
  budget: number;
  preset: MfdPreset;
}

export interface AdviseResult {
  picks: Picks;
  pips: Pips;
  stats: LoadoutStats;
  warnings: string[];
}

export const DEFAULT_PROFILE: Record<FitRole, WeaponProfile> = {
  pve: "energy",
  pvp: "combo",
  stealth: "stealth",
  cargo: "energy",
  mining: "energy",
  multicrew: "combo",
};

export const DEFAULT_PRESET: Record<FitRole, MfdPreset> = {
  pve: "balance",
  pvp: "attack",
  stealth: "stealth",
  cargo: "survival",
  mining: "survival",
  multicrew: "balance",
};

/** Reference targets for the armour deflection check (thresholds come from game data). */
export const PEN_TARGETS = ["gladius", "cutlass-black", "taurus", "galaxy"];

export const MATCH_TOLERANCE = 0.1;
/** Coolant demand above this share of supply counts as "tight". */
export const THERMAL_TIGHT = 0.85;

const isPipWeapon = (c: LComponent) => (c.power ?? 0) > 0.15;

export function slotsOf(ship: FitShip, type?: SlotType, crew?: Hardpoint["crew"]): Hardpoint[] {
  return ship.hardpoints.filter((h) => (!type || h.type === type) && (!crew || h.crew === crew));
}

export function compatible(data: LoadoutData, slot: Hardpoint): LComponent[] {
  return data.components.filter((c) => c.type === slot.type && c.size === slot.size);
}

export function byId(data: LoadoutData): Map<string, LComponent> {
  return new Map(data.components.map((c) => [c.id, c]));
}

function picked(ship: FitShip, picks: Picks, type: SlotType, index: Map<string, LComponent>) {
  const out: Array<{ slot: Hardpoint; c: LComponent }> = [];
  for (const slot of slotsOf(ship, type)) {
    const id = picks[slot.id];
    const c = id ? index.get(id) : undefined;
    if (c) out.push({ slot, c });
  }
  return out;
}

export function mfdCaps(data: LoadoutData, ship: FitShip, picks: Picks): MfdCaps {
  const index = byId(data);
  const sp = data.ships[ship.id];
  const plants = picked(ship, picks, "power", index);
  const coolers = picked(ship, picks, "cooler", index);
  const shields = picked(ship, picks, "shield", index);
  const weapons = picked(ship, picks, "weapon", index);
  const generation = plants.reduce((s, p) => s + (p.c.segments ?? 0), 0);
  const fixed = sp ? sp.other : 0;
  const qd = picked(ship, picks, "quantum", index)[0]?.c;
  const coolersMax = coolers.reduce((s, p) => s + (p.c.power ?? 0), 0);
  const shieldsMax = shields.reduce((s, p) => s + (p.c.power ?? 0), 0);
  const shieldsOn = shields.reduce((s, p) => s + Math.max(1, p.c.ranges?.[0]?.start ?? p.c.powerMin ?? 1), 0);
  const pool = sp?.weaponPool ?? 0;
  const energyPower = weapons.filter((w) => isPipWeapon(w.c)).reduce((s, w) => s + (w.c.power ?? 0), 0);
  const anyWeapons = weapons.length > 0;
  const weaponsMax = anyWeapons ? Math.max(pool, 1) : 0;
  const energyNeed = Math.min(weaponsMax, Math.ceil(energyPower - 1e-9));
  return {
    generation,
    fixed: round1(fixed),
    free: round1(generation - fixed),
    max: {
      weapons: weaponsMax,
      shields: shieldsMax,
      engines: sp?.engines ?? 0,
      coolers: coolersMax,
      radar: sp?.radar ?? 0,
      life: sp?.lifeSupport ?? 0,
      quantum: qd ? Math.ceil(qd.power ?? 0) : 0,
    },
    energyNeed,
    shieldsOn: Math.min(shieldsOn, shieldsMax),
  };
}

/** Spread the free segments over WEP / SHD / ENG the way an MFD preset does. */
export function presetPips(caps: MfdCaps, preset: MfdPreset): Pips {
  const pips: Pips = { weapons: 0, shields: 0, engines: 0, coolers: 0, radar: 0, life: 0, quantum: 0 };
  let left = Math.max(0, Math.floor(caps.free + 1e-9));
  const give = (seg: Segment, target: number) => {
    const want = Math.max(0, Math.min(caps.max[seg], Math.ceil(target)) - pips[seg]);
    const n = Math.min(want, left);
    pips[seg] += n;
    left -= n;
  };
  const halfEng = caps.max.engines / 2;
  // Life support and coolers first: without coolant everything else overheats.
  // Stealth runs coolers and radar at half to cut the EM/IR signature.
  give("life", caps.max.life);
  give("coolers", preset === "stealth" ? Math.ceil(caps.max.coolers / 2) : caps.max.coolers);
  give("radar", preset === "stealth" ? Math.ceil(caps.max.radar / 2) : caps.max.radar);
  const wepNeed = Math.max(caps.energyNeed, caps.max.weapons > 0 ? 1 : 0);
  if (preset === "attack") {
    give("shields", caps.shieldsOn);
    give("weapons", caps.max.weapons);
    give("engines", halfEng);
    give("shields", caps.max.shields);
    give("engines", caps.max.engines);
  } else if (preset === "survival") {
    give("shields", caps.max.shields);
    give("engines", halfEng);
    give("weapons", wepNeed);
    give("engines", caps.max.engines);
    give("weapons", caps.max.weapons);
  } else if (preset === "stealth") {
    give("shields", caps.shieldsOn);
    give("engines", halfEng);
    give("weapons", Math.ceil(wepNeed / 2));
  } else {
    give("shields", caps.shieldsOn);
    give("weapons", Math.min(wepNeed, 1));
    const order: Segment[] = ["weapons", "shields", "engines"];
    let guard = 0;
    while (left > 0 && guard++ < 200) {
      let moved = false;
      for (const seg of order) {
        if (left > 0 && pips[seg] < caps.max[seg]) {
          pips[seg] += 1;
          left -= 1;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  return pips;
}

export function clampPips(caps: MfdCaps, pips: Partial<Pips>): Pips {
  const pick = (seg: Segment, fallback: number) => clamp(Math.round(pips[seg] ?? fallback), 0, caps.max[seg]);
  const out: Pips = {
    weapons: pick("weapons", 0),
    shields: pick("shields", 0),
    engines: pick("engines", 0),
    coolers: pick("coolers", caps.max.coolers),
    radar: pick("radar", caps.max.radar),
    life: pick("life", caps.max.life),
    quantum: pick("quantum", 0),
  };
  let over = SEGMENTS.reduce((sum, seg) => sum + out[seg], 0) - Math.max(0, Math.floor(caps.free + 1e-9));
  for (const seg of ["quantum", "engines", "weapons", "shields", "radar", "coolers", "life"] as Segment[]) {
    if (over <= 0) break;
    const cut = Math.min(over, out[seg]);
    out[seg] -= cut;
    over -= cut;
  }
  return out;
}

function shieldModifier(c: LComponent, pips: number): number {
  const ranges = c.ranges && c.ranges.length ? c.ranges : [{ start: Math.max(1, c.powerMin ?? 1), mod: 1 }];
  let mod = 0;
  for (const r of ranges) if (pips + 1e-9 >= r.start) mod = Math.max(mod, r.mod);
  return mod;
}

export function computeStats(data: LoadoutData, ship: FitShip, picks: Picks, pipsIn: Partial<Pips>): LoadoutStats {
  const index = byId(data);
  const sp = data.ships[ship.id];
  const caps = mfdCaps(data, ship, picks);
  const pips = clampPips(caps, pipsIn);
  const weapons = picked(ship, picks, "weapon", index);
  const shields = picked(ship, picks, "shield", index);
  const plants = picked(ship, picks, "power", index);
  const coolers = picked(ship, picks, "cooler", index);
  const qd = picked(ship, picks, "quantum", index)[0]?.c;

  const energyFactor = caps.energyNeed > 0 ? Math.min(1, pips.weapons / caps.energyNeed) : pips.weapons > 0 || caps.max.weapons === 0 ? 1 : 0;
  const ballisticOn = pips.weapons > 0 ? 1 : 0;
  const dps = { energy: 0, ballistic: 0, distortion: 0, total: 0, pilot: 0, turret: 0 };
  const raw = { energy: 0, ballistic: 0, distortion: 0, total: 0 };
  const maxAlpha = { energy: 0, ballistic: 0 };
  const pilotSpeeds: number[] = [];
  for (const { slot, c } of weapons) {
    const kind = c.damage ?? "ballistic";
    const base = c.burstDps ?? 0;
    const f = isPipWeapon(c) ? energyFactor : ballisticOn;
    const eff = base * f;
    raw[kind] += base;
    raw.total += base;
    dps[kind] += eff;
    dps.total += eff;
    if (slot.crew === "turret") dps.turret += eff;
    else {
      dps.pilot += eff;
      if (c.speed) pilotSpeeds.push(c.speed);
    }
    if (kind === "energy") maxAlpha.energy = Math.max(maxAlpha.energy, c.alpha ?? 0);
    if (kind === "ballistic") maxAlpha.ballistic = Math.max(maxAlpha.ballistic, c.alpha ?? 0);
  }
  const speedSpread = pilotSpeeds.length > 1 ? (Math.max(...pilotSpeeds) - Math.min(...pilotSpeeds)) / Math.max(...pilotSpeeds) : 0;

  const perShield = shields.length ? pips.shields / shields.length : 0;
  let shieldRegen = 0;
  let worstMod = shields.length ? 1 : 0;
  for (const { c } of shields) {
    const mod = shieldModifier(c, perShield);
    worstMod = Math.min(worstMod, mod);
    shieldRegen += (c.regen ?? 0) * mod;
  }
  const shieldOnline = shields.filter(({ c }) => shieldModifier(c, perShield) > 0);
  const shieldHp = shieldOnline.reduce((s, x) => s + (x.c.hp ?? 0), 0);
  const delays = shields.map((x) => x.c.downDelay).filter((d): d is number => typeof d === "number");
  const used = round1(caps.fixed + SEGMENTS.reduce((sum, seg) => sum + pips[seg], 0));
  const coolantMax = coolers.reduce((s, x) => s + (x.c.coolantGen ?? 0), 0);
  // Coolant output scales with the share of cooler segments powered (Orbita estimate; full pips = item rating).
  const coolantGen = caps.max.coolers > 0 ? round1((coolantMax * pips.coolers) / caps.max.coolers) : coolantMax;
  const shieldCoolant = shields.reduce((s, x) => s + (x.c.coolant ?? 0) * (shieldModifier(x.c, perShield) > 0 ? 1 : 0), 0);
  // Same breakdown the game data uses for cooling demand: power plant (= segments drawn) + radar + shields + life support.
  const qdCoolant = qd && pips.quantum > 0 ? qd.coolant ?? 0 : 0;
  const coolantUse = round1(used + shieldCoolant + pips.radar + pips.life + qdCoolant);
  const thermalRatio = coolantGen > 0 ? coolantUse / coolantGen : coolantUse > 0 ? 9.99 : 0;
  const thermal: ThermalStatus = thermalRatio <= THERMAL_TIGHT ? "stable" : thermalRatio <= 1 ? "tight" : "overheat";

  let quantum: LoadoutStats["quantum"] = null;
  if (qd) {
    const rangeGm = sp?.qtFuel && qd.fuelPerGm ? sp.qtFuel / qd.fuelPerGm : null;
    quantum = {
      speedKms: qd.speedKms ?? 0,
      spool: qd.spool ?? null,
      rangeGm: rangeGm === null ? null : round1(rangeGm),
      ready: pips.quantum >= caps.max.quantum && caps.max.quantum > 0,
      powerOk: caps.fixed + caps.max.quantum + caps.max.life + caps.max.coolers + (sp?.engines ? 1 : 0) <= caps.generation,
    };
  }

  const all = [...weapons, ...shields, ...plants, ...coolers, ...(qd ? [{ slot: null, c: qd }] : [])].map((x) => x.c);
  let cost = 0;
  let unpriced = 0;
  const shopMap = new Map<string, { shop: string; sys: string; items: Map<string, { name: string; count: number; price: number }>; total: number }>();
  for (const c of all) {
    if (c.price === null || !c.shops.length) {
      unpriced += 1;
      continue;
    }
    cost += c.price;
    const best = c.shops[0];
    const entry = shopMap.get(best.t) ?? { shop: best.t, sys: best.sys, items: new Map(), total: 0 };
    const it = entry.items.get(c.id) ?? { name: c.name + " S" + c.size, count: 0, price: best.p };
    it.count += 1;
    entry.items.set(c.id, it);
    entry.total += best.p;
    shopMap.set(best.t, entry);
  }
  const shops = [...shopMap.values()]
    .map((s) => ({ shop: s.shop, sys: s.sys, items: [...s.items.values()], total: s.total }))
    .sort((a, b) => b.total - a.total);

  const penetration: Penetration[] = [];
  for (const id of PEN_TARGETS) {
    const t = data.ships[id];
    if (!t || t.deflPhys === null || t.deflEnergy === null) continue;
    penetration.push({
      target: id,
      threshold: { phys: t.deflPhys, energy: t.deflEnergy },
      energyHits: maxAlpha.energy > t.deflEnergy,
      ballisticHits: maxAlpha.ballistic > t.deflPhys,
    });
  }

  return {
    caps,
    pips,
    used,
    energyFactor: round2(energyFactor),
    shieldFactor: round2(worstMod),
    engineFactor: caps.max.engines ? round2(pips.engines / caps.max.engines) : 0,
    dps: mapRound(dps),
    rawDps: mapRound(raw),
    maxAlpha,
    speeds: pilotSpeeds,
    speedSpread: round2(speedSpread),
    matched: speedSpread <= MATCH_TOLERANCE,
    shieldHp,
    shieldRegen: Math.round(shieldRegen),
    shieldDownDelay: delays.length ? Math.max(...delays) : null,
    coolantGen,
    coolantMax,
    coolantUse,
    thermal,
    thermalRatio: round2(thermalRatio),
    fixedParts: { radar: sp?.radar ?? 0, lifeSupport: sp?.lifeSupport ?? 0, other: sp?.other ?? 0 },
    shieldGroups: shields.map(({ c }, i) => ({
      max: Math.round(c.power ?? 0),
      regs: c.ranges && c.ranges.length ? c.ranges.map((r) => r.start) : [Math.max(1, c.powerMin ?? 1)],
      pips: Math.floor(pips.shields / shields.length) + (i < pips.shields % shields.length ? 1 : 0),
    })),
    coolantParts: { power: used, radar: pips.radar, shields: round1(shieldCoolant), life: pips.life, quantum: qdCoolant },
    emPips: sp?.emPerSegment ? Math.round(sp.emPerSegment * used) : null,
    quantum,
    em: Math.round(all.reduce((s, c) => s + c.em, 0)),
    ir: Math.round(all.reduce((s, c) => s + c.ir, 0)),
    cost,
    unpriced,
    shops,
    penetration,
  };
}

// ---------------------------------------------------------------- advisor

function buyable(c: LComponent) {
  return c.price !== null && c.shops.length > 0;
}

function advisorWeapon(c: LComponent) {
  if (!buyable(c) || !c.burstDps || !c.speed) return false;
  if (c.damage === "distortion" || c.kind === "scattergun") return false;
  if ((c.sustainedDps ?? 0) < (c.burstDps ?? 0) * 0.2) return false;
  return true;
}

function weaponValue(c: LComponent, role: FitRole, profile: WeaponProfile): number {
  const burst = c.burstDps ?? 0;
  const sus = c.sustainedDps ?? burst;
  let v = role === "pvp" ? burst * 0.7 + sus * 0.3 : burst * 0.4 + sus * 0.6;
  if (c.damage === "ballistic" && (role === "pve" || role === "cargo" || role === "mining")) v *= 0.85;
  if (profile === "stealth") v = v / (1 + c.em / 400);
  return v;
}

function allowedDamage(profile: WeaponProfile): DamageType[] {
  if (profile === "ballistic") return ["ballistic"];
  if (profile === "combo") return ["energy", "ballistic"];
  return ["energy"];
}

/** Which slots of a group get ballistics under the combo profile: floor(n/2), largest first. */
function comboPlan(slots: Hardpoint[]): Map<string, DamageType> {
  const plan = new Map<string, DamageType>();
  const order = [...slots].sort((a, b) => b.size - a.size || a.id.localeCompare(b.id));
  const nBall = Math.floor(slots.length / 2);
  order.forEach((s, i) => plan.set(s.id, i < nBall ? "ballistic" : "energy"));
  if (slots.length === 1) plan.set(slots[0].id, "energy");
  return plan;
}

function pickWeaponGroup(
  data: LoadoutData,
  slots: Hardpoint[],
  opts: AdviseOptions,
  evaluate: (picks: Picks) => number,
): Picks {
  const out: Picks = {};
  if (!slots.length) return out;
  const allowed = allowedDamage(opts.profile);
  const plan = opts.profile === "combo" ? comboPlan(slots) : null;
  const pool = (slot: Hardpoint) =>
    compatible(data, slot).filter((c) => advisorWeapon(c) && allowed.includes(c.damage as DamageType) && (!plan || c.damage === plan.get(slot.id)));
  const pools = new Map(slots.map((s) => [s.id, pool(s)]));
  const anchors = new Set<number>();
  for (const list of pools.values()) for (const c of list) anchors.add(c.speed as number);
  let best: { score: number; picks: Picks } | null = null;
  const consider = (picks: Picks) => {
    const score = evaluate(picks);
    if (!best || score > best.score) best = { score, picks };
  };
  for (const v0 of anchors) {
    // Greedy by value inside the velocity window, plus a low-power variant so the MFD weapon pool is not over-subscribed.
    for (const lean of [0, 1]) {
      const picks: Picks = {};
      for (const s of slots) {
        let top: { c: LComponent; v: number } | null = null;
        for (const c of pools.get(s.id) ?? []) {
          const miss = Math.abs((c.speed as number) - v0) / v0;
          let v = weaponValue(c, opts.role, opts.profile) * (miss <= MATCH_TOLERANCE ? 1 - miss : 0.5);
          if (lean && isPipWeapon(c)) v = v / Math.max(0.3, c.power ?? 1);
          if (!top || v > top.v) top = { c, v };
        }
        picks[s.id] = top?.c.id ?? null;
      }
      consider(picks);
    }
  }
  return (best as { score: number; picks: Picks } | null)?.picks ?? out;
}

function componentValue(c: LComponent, role: FitRole): number {
  const stealth = role === "stealth";
  switch (c.type) {
    case "shield": {
      const v = (c.hp ?? 0) + (c.regen ?? 0) * 4;
      return stealth ? v / (1 + c.em / 1500) : v;
    }
    case "power": {
      const v = (c.segments ?? 0) * 1000;
      return stealth ? v - c.em / 10 : v - (c.price ?? 0) / 1e4;
    }
    case "cooler": {
      const v = (c.coolantGen ?? 0) * 100;
      return stealth ? v - c.ir / 20 : v - (c.price ?? 0) / 1e4;
    }
    case "quantum": {
      const speed = (c.speedKms ?? 0) / 1000;
      const eff = c.fuelPerGm ? 1 / c.fuelPerGm : 0;
      if (stealth) return speed - c.em / 200;
      if (role === "cargo" || role === "mining") return speed + eff * 2;
      return speed + eff / 2;
    }
    default:
      return 0;
  }
}

function rankedFor(data: LoadoutData, slot: Hardpoint, opts: AdviseOptions, chosen: string | null): LComponent[] {
  const list = compatible(data, slot).filter((c) => (c.type === "weapon" ? advisorWeapon(c) : buyable(c)));
  if (slot.type === "weapon") {
    const first = chosen ? list.find((c) => c.id === chosen) : undefined;
    const same = list.filter((c) => c.id !== chosen && (!first || c.damage === first.damage));
    same.sort((a, b) => weaponValue(b, opts.role, opts.profile) - weaponValue(a, opts.role, opts.profile));
    return first ? [first, ...same] : same;
  }
  return list.sort((a, b) => componentValue(b, opts.role) - componentValue(a, opts.role));
}

export function adviseLoadout(data: LoadoutData, ship: FitShip, opts: AdviseOptions): AdviseResult {
  const picks: Picks = {};
  const ranked = new Map<string, LComponent[]>();
  for (const slot of ship.hardpoints) {
    if (slot.type === "weapon") continue;
    const list = rankedFor(data, slot, opts, null);
    ranked.set(slot.id, list);
    picks[slot.id] = list[0]?.id ?? null;
  }
  const idx = byId(data);
  // Effective value of a weapon set once the MFD preset has spread the free segments.
  const evaluate = (group: Picks) => {
    const trial = { ...picks, ...group };
    const caps = mfdCaps(data, ship, trial);
    const pips = presetPips(caps, opts.preset);
    const ef = caps.energyNeed > 0 ? Math.min(1, pips.weapons / caps.energyNeed) : 1;
    let v = 0;
    const speeds: number[] = [];
    for (const id of Object.values(group)) {
      const c = id ? idx.get(id) : undefined;
      if (!c) continue;
      v += weaponValue(c, opts.role, opts.profile) * (isPipWeapon(c) ? ef : pips.weapons > 0 ? 1 : 0);
      if (c.speed) speeds.push(c.speed);
    }
    const spread = speeds.length > 1 ? (Math.max(...speeds) - Math.min(...speeds)) / Math.max(...speeds) : 0;
    return v * (spread <= MATCH_TOLERANCE ? 1 - spread / 2 : 0.7);
  };
  Object.assign(picks, pickWeaponGroup(data, slotsOf(ship, "weapon", "pilot"), opts, evaluate));
  Object.assign(picks, pickWeaponGroup(data, slotsOf(ship, "weapon", "turret"), opts, evaluate));
  for (const slot of slotsOf(ship, "weapon")) ranked.set(slot.id, rankedFor(data, slot, opts, picks[slot.id] ?? null));
  const index = byId(data);
  const price = (id: string | null | undefined) => (id ? index.get(id)?.price ?? 0 : 0);
  const total = () => ship.hardpoints.reduce((s, h) => s + price(picks[h.id]), 0);
  // Budget repair: downgrade the slot whose next-cheaper option loses the least value per aUEC saved.
  let guard = 0;
  while (total() > opts.budget && guard++ < 2000) {
    let bestMove: { slot: string; id: string | null; ratio: number } | null = null;
    for (const slot of ship.hardpoints) {
      const cur = picks[slot.id];
      const curC = cur ? index.get(cur) : undefined;
      if (!curC) continue;
      const list = ranked.get(slot.id) ?? [];
      const valueOf = (c: LComponent) => (c.type === "weapon" ? weaponValue(c, opts.role, opts.profile) : componentValue(c, opts.role));
      for (const alt of list) {
        if ((alt.price ?? 0) >= (curC.price ?? 0)) continue;
        if (slot.type === "weapon" && alt.damage !== curC.damage) continue;
        const saved = (curC.price ?? 0) - (alt.price ?? 0);
        const loss = Math.max(0, valueOf(curC) - valueOf(alt));
        const ratio = loss / saved;
        if (!bestMove || ratio < bestMove.ratio) bestMove = { slot: slot.id, id: alt.id, ratio };
      }
    }
    if (!bestMove) break;
    // Keep same-size pilot weapons identical where possible (velocity match): move all twins together.
    const slot = ship.hardpoints.find((h) => h.id === bestMove!.slot)!;
    const from = picks[slot.id];
    for (const h of ship.hardpoints) if (h.type === slot.type && h.size === slot.size && h.crew === slot.crew && picks[h.id] === from) picks[h.id] = bestMove.id;
  }
  const caps = mfdCaps(data, ship, picks);
  const pips = presetPips(caps, opts.preset);
  const stats = computeStats(data, ship, picks, pips);
  const warnings: string[] = [];
  if (total() > opts.budget) warnings.push("budget-tight");
  if (ship.hardpoints.some((h) => !picks[h.id])) warnings.push("empty");
  if (caps.fixed + caps.max.life + caps.max.radar + caps.max.coolers + caps.energyNeed + caps.shieldsOn + Math.ceil(caps.max.engines / 2) > caps.generation)
    warnings.push("power-short");
  if (stats.energyFactor < 1 && caps.energyNeed > 0) warnings.push("energy-throttled");
  if (!stats.matched) warnings.push("velocity-mismatch");
  if (stats.thermal === "overheat") warnings.push("coolant-short");
  if (opts.profile === "ballistic" && (opts.role === "pve" || opts.role === "pvp")) warnings.push("ballistic-meta");
  if (stats.quantum && !stats.quantum.powerOk) warnings.push("quantum-power");
  return { picks, pips, stats, warnings };
}

/** Put the same component into every slot of the same type, size and crew position. */
export function applyToSameSize(ship: FitShip, picks: Picks, slotId: string, componentId: string | null): Picks {
  const slot = ship.hardpoints.find((h) => h.id === slotId);
  if (!slot) return picks;
  const next = { ...picks };
  for (const h of ship.hardpoints) if (h.type === slot.type && h.size === slot.size && h.crew === slot.crew) next[h.id] = componentId;
  return next;
}

/** Strip the manufacturer from a display name ("Aegis Gladius" → "Gladius"). */
export function cleanShipName(name: string, maker: string): string {
  const first = maker.split(/\s+/)[0];
  if (first && name.toLowerCase().startsWith(first.toLowerCase() + " ")) return name.slice(first.length + 1);
  return name;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
let sigRefCache: { data: LoadoutData; ref: Record<SigKind, number> } | null = null;
function median(xs: number[]) {
  const a = xs.filter((x) => x > 0).sort((p, q) => p - q);
  if (!a.length) return 1;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}
export function signatureRefs(data: LoadoutData): Record<SigKind, number> {
  if (sigRefCache?.data === data) return sigRefCache.ref;
  const sigs = Object.values(data.ships).map((x) => x.sig).filter((x): x is ShipSig => !!x);
  const ref = { ir: median(sigs.map((x) => x.ir)), em: median(sigs.map((x) => x.em)), cs: median(sigs.map((x) => (x.cs ?? 0) * (x.hull.cs || 1))) };
  sigRefCache = { data, ref };
  return ref;
}

/**
 * Build signature. Base values are the ship's game-data emission (stock loadout, shields mode), which already
 * include the hull signal multiplier. EM is rebuilt per system from em_groups and scaled by the current MFD pips
 * and by fitted vs. stock module EM; IR scales with heat load vs. stock and with fitted vs. stock cooler IR;
 * CS = hull cross-section × armour signal multiplier (does not depend on pips).
 */
export function computeSignature(data: LoadoutData, ship: FitShip, picks: Picks, stats: LoadoutStats): BuildSignature | null {
  const sp = data.ships[ship.id];
  const sig = sp?.sig;
  if (!sp || !sig) return null;
  const index = byId(data);
  const caps = stats.caps;
  const pips = stats.pips;
  const stockP = sp.stockPower ?? {};
  let partial = false;
  const fitted = (t: "shield" | "cooler" | "power" | "quantum") => picked(ship, picks, t, index).map((x) => x.c);
  const ratio = (t: "shield" | "cooler" | "power" | "quantum", key: "em" | "ir") => {
    const st = sp.stockMods?.[t]?.[key] ?? 0;
    const now = fitted(t).reduce((a, c) => a + (c[key] ?? 0), 0);
    if (!fitted(t).length) return 0;
    if (st <= 0) {
      partial = true;
      return 1;
    }
    return clamp(now / st, 0, 5);
  };
  const frac = (now: number, stock: number | undefined, max: number) => {
    const base = stock && stock > 0 ? stock : max;
    return base > 0 ? clamp(now / base, 0, 2) : 0;
  };
  const g = sig.emGroups;
  const stockUsed = Object.values(stockP).reduce((a, b) => a + b, 0) || caps.generation;
  const emNow =
    (g.Radar ?? 0) * frac(pips.radar, stockP.Radar, caps.max.radar) +
    (g.Cooler ?? 0) * frac(pips.coolers, stockP.Cooler, caps.max.coolers) * ratio("cooler", "em") +
    (g.Shield ?? 0) * frac(pips.shields, stockP.Shield, caps.max.shields) * ratio("shield", "em") +
    (g.WeaponGun ?? 0) * frac(pips.weapons, stockP.WeaponGun, caps.max.weapons) +
    (g.LifeSupportGenerator ?? 0) * frac(pips.life, stockP.LifeSupportGenerator, caps.max.life) +
    (g.PowerPlant ?? 0) * frac(stats.used, stockUsed, caps.generation) * ratio("power", "em") +
    (caps.max.quantum > 0 ? sig.emQd * (pips.quantum / caps.max.quantum) * ratio("quantum", "em") : 0);
  const heat = sp.stockCoolingUse && sp.stockCoolingUse > 0 ? stats.coolantUse / sp.stockCoolingUse : 1;
  const coolerIr = sp.stockMods?.cooler?.ir ? ratio("cooler", "ir") : 1;
  const irNow = sig.ir * clamp(heat, 0, 3) * (coolerIr || 1) * Math.max(1, stats.thermalRatio);
  const csNow = sig.cs && sig.cs > 0 ? Math.round(sig.cs * (sig.hull.cs || 1)) : null;
  const ref = signatureRefs(data);
  const vals = { ir: Math.round(irNow), em: Math.round(emNow), cs: csNow };
  const raw: Record<SigKind, number | null> = { ir: vals.ir / ref.ir, em: vals.em / ref.em, cs: csNow === null ? null : csNow / ref.cs };
  const have = SIG_KINDS.filter((k) => raw[k] !== null);
  const order = [...have].sort((a, b) => raw[b]! - raw[a]!);
  const dominant = order[0]!;
  const runnerUp = order[1] && raw[order[1]]! >= raw[dominant]! * 0.85 ? order[1] : null;
  const km = {} as Record<SigKind, number | null>;
  const idx = {} as Record<SigKind, number | null>;
  for (const k of SIG_KINDS) {
    const v = raw[k];
    km[k] = v === null ? null : round1(SIG_REF_KM * Math.sqrt(Math.max(0, v)));
    idx[k] = v === null ? null : Math.round(v * 100) / 100;
  }
  return { ...vals, index: idx, km, dominant, runnerUp, detectKm: km[dominant]!, hull: sig.hull, partial: partial || csNow === null };
}

function round1(v: number) {
  return Math.round(v * 10) / 10;
}
function round2(v: number) {
  return Math.round(v * 100) / 100;
}
function mapRound<T extends Record<string, number>>(o: T): T {
  const out = { ...o };
  for (const k of Object.keys(out) as Array<keyof T>) (out as Record<keyof T, number>)[k] = Math.round(o[k]);
  return out;
}
