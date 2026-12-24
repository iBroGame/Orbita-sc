export type SalvageMode = "hull_scrape" | "fracture" | "disintegrate";

export const SALVAGE_MODES: readonly SalvageMode[] = [
  "hull_scrape",
  "fracture",
  "disintegrate",
] as const;

export type SalvageCommand =
  | "SALVAGE_MODE_TOGGLE"
  | "SALVAGE_BEAM_SPACING"
  | "SALVAGE_GIMBAL_TOGGLE"
  | "SALVAGE_FRACTURE_ACTIVATE"
  | "SALVAGE_EJECT_BOX";

export interface SalvageShip {
  id: "vulture" | "fortune" | "reclaimer";
  name: string;
  bufferScu: number;
}

export const SALVAGE_SHIPS: readonly SalvageShip[] = [
  { id: "vulture", name: "Drake Vulture", bufferScu: 13 },
  { id: "fortune", name: "MISC Fortune", bufferScu: 14 },
  { id: "reclaimer", name: "Aegis Reclaimer", bufferScu: 240 },
] as const;

export interface SalvageState {
  shipId: SalvageShip["id"];
  mode: SalvageMode;
  bufferUsed: number;
  gimbalLocked: boolean;
  beamWide: boolean;
  boxesEjected: number;
}

export const INITIAL_SALVAGE: SalvageState = {
  shipId: "vulture",
  mode: "hull_scrape",
  bufferUsed: 0,
  gimbalLocked: false,
  beamWide: false,
  boxesEjected: 0,
};

export function bufferCapacity(shipId: SalvageShip["id"]): number {
  return SALVAGE_SHIPS.find((s) => s.id === shipId)?.bufferScu ?? 13;
}

export function stepSalvageBuffer(state: SalvageState, delta: number): SalvageState {
  const cap = bufferCapacity(state.shipId);
  const next = Math.max(0, Math.min(cap, state.bufferUsed + delta));
  return { ...state, bufferUsed: next };
}

export function resetSalvageBuffer(state: SalvageState): SalvageState {
  return { ...state, bufferUsed: 0 };
}

export function cycleSalvageMode(mode: SalvageMode): SalvageMode {
  const idx = SALVAGE_MODES.indexOf(mode);
  return SALVAGE_MODES[(idx + 1) % SALVAGE_MODES.length];
}

export function applySalvageCommand(state: SalvageState, cmd: SalvageCommand): SalvageState {
  switch (cmd) {
    case "SALVAGE_MODE_TOGGLE":
      return { ...state, mode: cycleSalvageMode(state.mode) };
    case "SALVAGE_BEAM_SPACING":
      return { ...state, beamWide: !state.beamWide };
    case "SALVAGE_GIMBAL_TOGGLE":
      return { ...state, gimbalLocked: !state.gimbalLocked };
    case "SALVAGE_FRACTURE_ACTIVATE":
      return { ...state, mode: "fracture" };
    case "SALVAGE_EJECT_BOX":
      return {
        ...state,
        bufferUsed: Math.max(0, state.bufferUsed - 1),
        boxesEjected: state.boxesEjected + 1,
      };
  }
}
