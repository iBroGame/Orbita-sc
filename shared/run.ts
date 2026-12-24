import { adviseMining, type MiningAdvice, type MiningCatalog, type MiningShip } from "./mining.ts";
import { oreName, oreRock, oreSignatures, type OreCatalog, type OreSignatureResult } from "./ores.ts";
import { refineOre, type RefineResult, type RefineryCatalog } from "./refinery.ts";

export type RunMode = "fast" | "slow";

/** Fast mode only considers methods whose base yield is at least this share of the ore. */
export const FAST_MIN_YIELD = 0.7;

export interface RunRefine {
  mode: RunMode;
  /** Gem deposits are sold raw: no method, no fee, no waiting. */
  noRefine: boolean;
  ok: boolean;
  error?: string;
  methodId: string | null;
  stationId: string | null;
  stationName: string | null;
  inputScu: number;
  yieldScu: number;
  sellPrice: number;
  gross: number;
  fee: number;
  net: number;
  minutes: number;
  profitPerHour: number;
  volatile: boolean;
  priceSource: "dataset" | "ground";
}

/**
 * Picks the refinery method for the mode, by Orbita's own model:
 *  - slow: highest net profit for the order (any method, any station);
 *  - fast: highest net profit per hour among methods with a base yield of at least 70%.
 * The station is picked the same way unless one is given.
 */
export function pickRefine(
  refinery: RefineryCatalog,
  ores: OreCatalog,
  input: { oreId: string; scu: number; mode: RunMode; stationId?: string | null },
): RunRefine {
  const base: RunRefine = {
    mode: input.mode,
    noRefine: false,
    ok: false,
    methodId: null,
    stationId: null,
    stationName: null,
    inputScu: input.scu,
    yieldScu: 0,
    sellPrice: 0,
    gross: 0,
    fee: 0,
    net: 0,
    minutes: 0,
    profitPerHour: 0,
    volatile: false,
    priceSource: "dataset",
  };
  if (!Number.isFinite(input.scu) || input.scu <= 0 || input.scu > 100000) return { ...base, error: "bad-scu" };

  const ground = ores.groundOres.find((ore) => ore.id === input.oreId);
  if (ground) {
    if (!ground.sellPrice) return { ...base, noRefine: true, error: "no-price" };
    const gross = input.scu * ground.sellPrice;
    return {
      ...base,
      ok: true,
      noRefine: true,
      yieldScu: input.scu,
      sellPrice: ground.sellPrice,
      gross: Math.round(gross),
      net: Math.round(gross),
      priceSource: "ground",
    };
  }

  const ore = refinery.ores.find((item) => item.id === input.oreId);
  if (!ore) return { ...base, error: "no-refinery-data" };
  const stations = input.stationId ? refinery.stations.filter((item) => item.id === input.stationId) : refinery.stations;
  if (stations.length === 0) return { ...base, error: "unknown-station" };

  const results: RefineResult[] = [];
  for (const station of stations) {
    for (const method of refinery.methods) {
      const result = refineOre(refinery, { oreId: ore.id, scu: input.scu, stationId: station.id, methodId: method.id });
      if (result.ok) results.push(result);
    }
  }
  const methodYield = (id: string) => refinery.methods.find((item) => item.id === id)?.yield ?? 0;
  const pool = input.mode === "fast" ? results.filter((item) => methodYield(item.methodId) >= FAST_MIN_YIELD) : results;
  const candidates = pool.length ? pool : results;
  const score = (item: RefineResult) => (input.mode === "fast" ? item.profitPerHour : item.net);
  candidates.sort((a, b) => score(b) - score(a) || a.minutes - b.minutes || a.methodId.localeCompare(b.methodId));
  const best = candidates[0];
  if (!best) return { ...base, error: "no-method" };
  return {
    ...base,
    ok: true,
    methodId: best.methodId,
    stationId: best.stationId,
    stationName: best.stationName,
    yieldScu: best.yieldScu,
    sellPrice: best.sellPrice,
    gross: best.gross,
    fee: best.fee,
    net: best.net,
    minutes: best.minutes,
    profitPerHour: best.profitPerHour,
    volatile: best.volatile,
  };
}

export interface MaxRock {
  /** Largest rock mass the ship can work (the ship's own mass limit in the crack model). */
  mass: number;
  advice: MiningAdvice | null;
  verdict: "easy" | "borderline" | "impossible";
  timeSec: number;
}

export interface RockPlan {
  ok: boolean;
  error?: string;
  oreId: string;
  oreName: string;
  shipId: string;
  shipName: string;
  holdScu: number;
  kind: "ship" | "ground";
  rs: number | null;
  resistance: number;
  instability: number;
  /** Best build without a gadget, with passive modules only. */
  noGadget: MaxRock | null;
  /** Best build allowed to use one gadget. */
  withGadget: MaxRock | null;
  /** True when a gadget lifts a rock from impossible/borderline to something better. */
  gadgetHelps: boolean;
  build: MiningAdvice | null;
  signatures: { space: OreSignatureResult; surface: OreSignatureResult };
}

const RANK = { easy: 0, borderline: 1, impossible: 2 } as const;

function rockNumbers(
  ores: OreCatalog,
  mining: MiningCatalog,
  ship: MiningShip,
  oreId: string,
): { resistance: number; instability: number; rs: number | null; kind: "ship" | "ground" } | { error: string } {
  const shipOre = ores.shipOres.find((item) => item.id === oreId);
  const isGround = ores.groundOres.some((item) => item.id === oreId);
  if (!shipOre && !isGround) return { error: "unknown-ore" };
  if (ship.role === "deposit") {
    if (!isGround) return { error: "ore-not-for-ship" };
    const row = mining.signatures.find((item) => item.kind === "deposit" && item.id === oreId && item.oreId === null);
    if (!row) return { error: "no-rock-data" };
    return {
      resistance: (row.resMin + row.resMax) / 2,
      instability: (row.instMin + row.instMax) / 2,
      rs: ores.ground.roc,
      kind: "ground",
    };
  }
  if (!shipOre) return { error: "ore-not-for-ship" };
  return { ...oreRock(shipOre), rs: shipOre.rs, kind: "ship" };
}

function worstFirst(advice: MiningAdvice | null, mass: number): MaxRock | null {
  if (!advice) return null;
  return { mass, advice, verdict: advice.crack.verdict, timeSec: advice.crack.timeSec };
}

/**
 * Max rock for a ship and ore: the crack model only limits mass through the ship's own cap, so the
 * ceiling is that cap whenever the best build can crack this ore at all. Gadget and no-gadget builds
 * are searched separately with the same crack formulas as the Crack tab.
 */
export function planRock(ores: OreCatalog, mining: MiningCatalog, input: { oreId: string; shipId: string }): RockPlan {
  const ship = mining.ships.find((item) => item.id === input.shipId);
  const empty: RockPlan = {
    ok: false,
    oreId: input.oreId,
    oreName: oreName(ores, input.oreId),
    shipId: input.shipId,
    shipName: ship?.name ?? "",
    holdScu: ship?.holdScu ?? 0,
    kind: ores.groundOres.some((item) => item.id === input.oreId) ? "ground" : "ship",
    rs: null,
    resistance: 0,
    instability: 0,
    noGadget: null,
    withGadget: null,
    gadgetHelps: false,
    build: null,
    signatures: {
      space: oreSignatures(ores, { oreId: input.oreId, env: "space" }),
      surface: oreSignatures(ores, { oreId: input.oreId, env: "surface" }),
    },
  };
  if (!ship) return { ...empty, error: "unknown-ship" };
  const rock = rockNumbers(ores, mining, ship, input.oreId);
  if ("error" in rock) return { ...empty, error: rock.error };

  const mass = ship.maxMass;
  const query = { mass, resistance: rock.resistance, instability: rock.instability, shipId: ship.id };
  const full = adviseMining(mining, query);
  const passive = adviseMining({ ...mining, modules: mining.modules.filter((item) => item.kind === "passive") }, query);
  const withGadget = worstFirst(full.recommendations[0] ?? full.closest, mass);
  const noGadget = worstFirst(passive.recommendations[0] ?? passive.closest, mass);
  const gadgetHelps =
    !!withGadget &&
    !!noGadget &&
    (RANK[withGadget.verdict] < RANK[noGadget.verdict] ||
      (RANK[withGadget.verdict] === RANK[noGadget.verdict] &&
        withGadget.advice?.gadgetId != null &&
        withGadget.timeSec < noGadget.timeSec * 0.95));
  return {
    ...empty,
    ok: true,
    rs: rock.rs,
    kind: rock.kind,
    resistance: rock.resistance,
    instability: rock.instability,
    noGadget,
    withGadget,
    gadgetHelps,
    build: withGadget?.advice ?? noGadget?.advice ?? null,
  };
}

export interface RunPlan {
  ok: boolean;
  error?: string;
  rock: RockPlan;
  refine: RunRefine;
}

export function planRun(
  ores: OreCatalog,
  mining: MiningCatalog,
  refinery: RefineryCatalog,
  input: { oreId: string; shipId: string; scu: number; mode: RunMode; stationId?: string | null },
): RunPlan {
  const rock = planRock(ores, mining, input);
  const refine = pickRefine(refinery, ores, input);
  return { ok: rock.ok || refine.ok, error: rock.error ?? refine.error, rock, refine };
}
