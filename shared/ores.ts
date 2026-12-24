import { adviseMining, type MiningAdvice, type MiningCatalog, type MiningShip } from "./mining.ts";

export interface ShipOre {
  id: string;
  name: string;
  rarity: "legendary" | "epic" | "rare" | "uncommon" | "common";
  /** Scan signature of one rock whose dominant mineral is this ore. */
  rs: number;
  /** Community modifier 0..1000. */
  instability: number;
  /** Community modifier -1..1. */
  resistance: number;
  primaryShare: [number, number];
  secondary: Array<{ id: string; share: [number, number] }>;
  /** Largest cluster reported in game data. */
  maxCluster: number;
}

export interface GroundOre {
  id: string;
  name: string;
  class: "hand" | "roc";
  /** Community average sell price per SCU; null when unknown. */
  sellPrice?: number | null;
}

export interface OreCatalog {
  patch: string;
  note: string;
  clusterSizes: number[];
  ground: { hand: number; roc: number };
  shipOres: ShipOre[];
  groundOres: GroundOre[];
}

export type OreEnv = "space" | "surface";

export interface ClusterCell {
  n: number;
  rs: number;
  /** Larger than any cluster seen in game data. */
  rare: boolean;
}

export interface OreRockRow {
  /** Primary: dominant mineral of the rock. Secondary: minor share. Deposit: size-only ground deposit. */
  role: "primary" | "secondary" | "deposit";
  rockId: string;
  rockName: string;
  share: [number, number] | null;
  base: number;
  source: "asteroid" | "hand" | "roc";
  clusters: ClusterCell[];
}

export interface OreSignatureResult {
  ok: boolean;
  error?: string;
  oreId: string;
  env: OreEnv;
  oreName: string;
  rows: OreRockRow[];
  /** Machine-readable hints the UI translates. */
  notes: string[];
}

export function oreName(ores: OreCatalog, id: string): string {
  return (
    ores.shipOres.find((ore) => ore.id === id)?.name ??
    ores.groundOres.find((ore) => ore.id === id)?.name ??
    id.charAt(0).toUpperCase() + id.slice(1)
  );
}

export function clusterCells(base: number, sizes: number[], maxCluster: number | null): ClusterCell[] {
  return sizes.map((n) => ({ n, rs: base * n, rare: maxCluster !== null && n > maxCluster }));
}

export function oreSignatures(ores: OreCatalog, input: { oreId: string; env: OreEnv }): OreSignatureResult {
  const base: OreSignatureResult = { ok: false, oreId: input.oreId, env: input.env, oreName: "", rows: [], notes: [] };
  if (input.env !== "space" && input.env !== "surface") return { ...base, error: "bad-env" };
  const shipOre = ores.shipOres.find((ore) => ore.id === input.oreId);
  const groundOre = ores.groundOres.find((ore) => ore.id === input.oreId);
  if (!shipOre && !groundOre) return { ...base, error: "unknown-ore" };
  const name = oreName(ores, input.oreId);
  const sizes = ores.clusterSizes;
  const rows: OreRockRow[] = [];
  const notes: string[] = [];

  if (input.env === "space") {
    if (!shipOre) {
      notes.push("ground-only");
      return { ...base, ok: true, oreName: name, rows, notes };
    }
    rows.push({
      role: "primary",
      rockId: shipOre.id,
      rockName: shipOre.name,
      share: shipOre.primaryShare,
      base: shipOre.rs,
      source: "asteroid",
      clusters: clusterCells(shipOre.rs, sizes, shipOre.maxCluster),
    });
    for (const rock of ores.shipOres) {
      const link = rock.secondary.find((item) => item.id === shipOre.id);
      if (!link) continue;
      rows.push({
        role: "secondary",
        rockId: rock.id,
        rockName: rock.name,
        share: link.share,
        base: rock.rs,
        source: "asteroid",
        clusters: clusterCells(rock.rs, sizes, rock.maxCluster),
      });
    }
    if (shipOre.secondary.length === 0) notes.push("no-secondary");
    if (!rows.some((row) => row.role === "secondary")) notes.push("never-secondary");
    return { ...base, ok: true, oreName: name, rows, notes };
  }

  if (groundOre) {
    const baseRs = ores.ground[groundOre.class];
    rows.push({
      role: "deposit",
      rockId: groundOre.id,
      rockName: groundOre.class === "roc" ? "ROC" : "FPS",
      share: [100, 100],
      base: baseRs,
      source: groundOre.class,
      clusters: clusterCells(baseRs, sizes, null),
    });
    notes.push("ground-deposit");
  } else {
    for (const cls of ["hand", "roc"] as const) {
      rows.push({
        role: "deposit",
        rockId: cls,
        rockName: cls === "roc" ? "ROC" : "FPS",
        share: null,
        base: ores.ground[cls],
        source: cls,
        clusters: clusterCells(ores.ground[cls], sizes, null),
      });
    }
    notes.push("ship-ore-surface");
  }
  return { ...base, ok: true, oreName: name, rows, notes };
}

export interface OreTip {
  key: string;
  params?: Record<string, string | number>;
}

export interface OreAdvice {
  ok: boolean;
  error?: string;
  oreId: string;
  oreName: string;
  shipId: string;
  shipName: string;
  rs: number | null;
  resistance: number;
  instability: number;
  typical: MiningAdvice | null;
  hard: MiningAdvice | null;
  closest: MiningAdvice | null;
  tips: OreTip[];
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Orbita crack-model rock numbers (0..100) from the community ore modifiers. */
export function oreRock(ore: ShipOre): { resistance: number; instability: number } {
  return {
    resistance: Math.round(clamp(40 + 35 * ore.resistance, 0, 100) * 10) / 10,
    instability: Math.round(clamp(ore.instability / 10, 0, 100) * 10) / 10,
  };
}

/** Ores a ship can work: ship-mining ores for head-equipped ships, the modelled deposits for the ROC. */
export function advisorOres(
  ores: OreCatalog,
  mining: MiningCatalog,
  ship: MiningShip,
): Array<{ id: string; name: string }> {
  if (ship.role === "deposit") {
    return mining.signatures
      .filter((row) => row.kind === "deposit" && row.oreId === null)
      .map((row) => ({ id: row.id, name: oreName(ores, row.id) }));
  }
  return ores.shipOres.map((ore) => ({ id: ore.id, name: ore.name }));
}

export function adviseOre(
  ores: OreCatalog,
  mining: MiningCatalog,
  input: { oreId: string; shipId: string },
): OreAdvice {
  const ship = mining.ships.find((item) => item.id === input.shipId);
  const empty: OreAdvice = {
    ok: false,
    oreId: input.oreId,
    oreName: oreName(ores, input.oreId),
    shipId: input.shipId,
    shipName: ship?.name ?? "",
    rs: null,
    resistance: 0,
    instability: 0,
    typical: null,
    hard: null,
    closest: null,
    tips: [],
  };
  if (!ship) return { ...empty, error: "unknown-ship" };

  let resistance: number;
  let instability: number;
  let rs: number | null = null;
  let rarity: string | null = null;
  const shipOre = ores.shipOres.find((ore) => ore.id === input.oreId);
  if (ship.role === "deposit") {
    const row = mining.signatures.find((item) => item.kind === "deposit" && item.id === input.oreId && item.oreId === null);
    if (!row) return { ...empty, error: "ore-not-for-ship" };
    resistance = (row.resMin + row.resMax) / 2;
    instability = (row.instMin + row.instMax) / 2;
    rs = ores.ground.roc;
  } else {
    if (!shipOre) return { ...empty, error: "ore-not-for-ship" };
    ({ resistance, instability } = oreRock(shipOre));
    rs = shipOre.rs;
    rarity = shipOre.rarity;
  }

  const mass = clamp(ship.role === "deposit" ? 6 : 2000, ship.minMass, ship.maxMass);
  const typicalAdvice = adviseMining(mining, { mass, resistance, instability, shipId: ship.id });
  const hardAdvice = adviseMining(mining, {
    mass,
    resistance: clamp(resistance + 8, 0, 100),
    instability: clamp(instability + 10, 0, 100),
    shipId: ship.id,
  });
  const typical = typicalAdvice.recommendations[0] ?? null;
  const hard = hardAdvice.recommendations[0] ?? null;

  const tips: OreTip[] = [];
  if (rs) tips.push({ key: "scan", params: { rs } });
  if (instability >= 70) tips.push({ key: "veryUnstable" });
  else if (instability >= 35) tips.push({ key: "unstable" });
  else tips.push({ key: "stable" });
  if (resistance >= 60) tips.push({ key: "highResistance" });
  else if (resistance <= 22) tips.push({ key: "lowResistance" });
  if (rarity === "legendary" || rarity === "epic") tips.push({ key: "valuable" });
  if (input.oreId === "quantainium") tips.push({ key: "quantainium" });
  if (shipOre && shipOre.secondary.length > 0) {
    tips.push({ key: "secondary", params: { names: shipOre.secondary.map((item) => oreName(ores, item.id)).join(", ") } });
  }
  if (ship.id === "mole") tips.push({ key: "mole" });
  if (ship.role === "deposit") tips.push({ key: "roc" });
  if (ship.id === "golem") tips.push({ key: "golem" });

  return {
    ...empty,
    ok: true,
    rs,
    resistance,
    instability,
    typical,
    hard,
    closest: typical || hard ? null : typicalAdvice.closest,
    tips,
  };
}
