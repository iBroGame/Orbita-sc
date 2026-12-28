export type MfdPageId = "shields" | "systems" | "ship" | "luna";

export const MFD_PAGES: readonly MfdPageId[] = ["shields", "systems", "ship", "luna"] as const;

export interface MfdSubsystem {
  id: "reactor" | "coolers" | "shields" | "quantum" | "weapons";
  tempC: number;
  loadPct: number;
  status: "OK" | "WARN";
}

export interface MfdShipState {
  shipName: string;
  hullPct: number;
  shields: { front: number; rear: number; left: number; right: number };
  pips: { wep: number; eng: number; shd: number; maxTotal: number; maxRail: number };
  masterMode: "SCM" | "NAV";
  cruiseOn: boolean;
  /** true = Lag PIP, false = Lead PIP (weapons.settings.use_lag_pips). */
  lagPips: boolean;
  /** true = staggered / sequential fire, false = salvo (weapons.settings.staggered_fire). */
  staggeredFire: boolean;
  quantum: "READY" | "SPOOLING" | "ENGAGED";
  /** Quantum travel target, only present while aligning or travelling (SC 5.0 telemetry). */
  quantumDestination?: string;
  speedMs: number;
  hydroFuelPct: number;
  qtFuelPct: number;
  doorsOpen: boolean;
  exteriorLocked: boolean;
  lightsOn: boolean;
  powerOn: boolean;
  enginesOn: boolean;
  gearDown: boolean;
  vtolOn: boolean;
  atcRequested: boolean;
  decoy: number;
  decoyMax: number;
  noise: number;
  noiseMax: number;
  irSig: number;
  emSig: number;
  subsystems: MfdSubsystem[];
}

export const INITIAL_MFD_SHIP: MfdShipState = {
  shipName: "ANVIL F7A HORNET MK II",
  hullPct: 98,
  shields: { front: 94, rear: 100, left: 88, right: 92 },
  pips: { wep: 8, eng: 6, shd: 8, maxTotal: 24, maxRail: 10 },
  masterMode: "SCM",
  cruiseOn: false,
  lagPips: false,
  staggeredFire: false,
  quantum: "READY",
  speedMs: 186,
  hydroFuelPct: 84,
  qtFuelPct: 76,
  doorsOpen: false,
  exteriorLocked: true,
  lightsOn: true,
  powerOn: true,
  enginesOn: true,
  gearDown: false,
  vtolOn: false,
  atcRequested: false,
  decoy: 32,
  decoyMax: 48,
  noise: 6,
  noiseMax: 8,
  irSig: 4_820,
  emSig: 6_140,
  subsystems: [
    { id: "reactor", tempC: 318, loadPct: 92, status: "OK" },
    { id: "coolers", tempC: 246, loadPct: 68, status: "OK" },
    { id: "shields", tempC: 289, loadPct: 74, status: "OK" },
    { id: "quantum", tempC: 195, loadPct: 18, status: "OK" },
    { id: "weapons", tempC: 342, loadPct: 81, status: "OK" },
  ],
};

export type MfdActionId =
  | "v_doors_open_all"
  | "v_doors_close_all"
  | "v_doors_lock_toggle"
  | "v_lights_toggle"
  | "v_atc_request"
  | "pc_mobiglas"
  | "v_power_toggle"
  | "v_engines_toggle"
  | "v_toggle_landing_gear"
  | "v_toggle_vtol"
  | "v_master_mode_cycle"
  | "v_quantum_engage"
  | "v_radar_ping_hold"
  | "v_shield_focus_fwd"
  | "v_shield_focus_aft"
  | "v_shield_reset"
  | "v_shield_focus_left"
  | "v_shield_focus_right";

export function adjustPowerPip(
  state: MfdShipState,
  rail: "wep" | "eng" | "shd",
  delta: 1 | -1,
): MfdShipState {
  const { wep, eng, shd, maxTotal, maxRail } = state.pips;
  const total = wep + eng + shd;
  const cur = state.pips[rail];
  const nextVal = Math.max(0, Math.min(maxRail, cur + delta));
  if (nextVal === cur) return state;
  if (delta > 0 && total >= maxTotal) return state;

  const nextPips = { ...state.pips, [rail]: nextVal };
  const emSig = 2_400 + nextPips.wep * 210 + nextPips.eng * 160 + nextPips.shd * 190;
  return { ...state, pips: nextPips, emSig };
}

export function applyMfdAction(
  prev: MfdShipState,
  action: MfdActionId,
): { next: MfdShipState; alertKind?: "gearWarn" | "atc" | "ping" | "mobiglas" } {
  switch (action) {
    case "v_doors_open_all":
      return { next: { ...prev, doorsOpen: true, exteriorLocked: false } };
    case "v_doors_close_all":
      return { next: { ...prev, doorsOpen: false } };
    case "v_doors_lock_toggle":
      return { next: { ...prev, exteriorLocked: !prev.exteriorLocked } };
    case "v_lights_toggle":
      return { next: { ...prev, lightsOn: !prev.lightsOn } };
    case "v_atc_request":
      return { next: { ...prev, atcRequested: !prev.atcRequested }, alertKind: "atc" };
    case "pc_mobiglas":
      return { next: prev, alertKind: "mobiglas" };
    case "v_power_toggle": {
      const powerOn = !prev.powerOn;
      return {
        next: {
          ...prev,
          powerOn,
          enginesOn: powerOn ? prev.enginesOn : false,
          lightsOn: powerOn ? prev.lightsOn : false,
        },
      };
    }
    case "v_engines_toggle": {
      const enginesOn = !prev.enginesOn;
      return { next: { ...prev, enginesOn, speedMs: enginesOn ? (prev.masterMode === "NAV" ? 960 : 186) : 0 } };
    }
    case "v_toggle_landing_gear": {
      const gearDown = !prev.gearDown;
      return {
        next: { ...prev, gearDown },
        alertKind: gearDown && prev.speedMs > 120 ? "gearWarn" : undefined,
      };
    }
    case "v_toggle_vtol":
      return { next: { ...prev, vtolOn: !prev.vtolOn } };
    case "v_master_mode_cycle": {
      const masterMode = prev.masterMode === "SCM" ? "NAV" : "SCM";
      return { next: { ...prev, masterMode, speedMs: prev.enginesOn ? (masterMode === "NAV" ? 960 : 186) : 0 } };
    }
    case "v_quantum_engage": {
      const quantum =
        prev.quantum === "READY"
          ? "SPOOLING"
          : prev.quantum === "SPOOLING"
            ? "ENGAGED"
            : "READY";
      return {
        next: {
          ...prev,
          quantum,
          masterMode: quantum === "READY" ? prev.masterMode : "NAV",
        },
      };
    }
    case "v_radar_ping_hold":
      return { next: prev, alertKind: "ping" };
    case "v_shield_focus_fwd":
      return {
        next: {
          ...prev,
          shields: {
            front: Math.min(100, prev.shields.front + 20),
            rear: Math.max(20, prev.shields.rear - 15),
            left: prev.shields.left,
            right: prev.shields.right,
          },
        },
      };
    case "v_shield_focus_aft":
      return {
        next: {
          ...prev,
          shields: {
            front: Math.max(20, prev.shields.front - 15),
            rear: Math.min(100, prev.shields.rear + 20),
            left: prev.shields.left,
            right: prev.shields.right,
          },
        },
      };
    case "v_shield_focus_left":
      return {
        next: {
          ...prev,
          shields: {
            front: prev.shields.front,
            rear: prev.shields.rear,
            left: Math.min(100, prev.shields.left + 20),
            right: Math.max(20, prev.shields.right - 15),
          },
        },
      };
    case "v_shield_focus_right":
      return {
        next: {
          ...prev,
          shields: {
            front: prev.shields.front,
            rear: prev.shields.rear,
            left: Math.max(20, prev.shields.left - 15),
            right: Math.min(100, prev.shields.right + 20),
          },
        },
      };
    case "v_shield_reset": {
      const avg = Math.round((prev.shields.front + prev.shields.rear + prev.shields.left + prev.shields.right) / 4);
      return {
        next: {
          ...prev,
          shields: { front: avg, rear: avg, left: avg, right: avg },
        },
      };
    }
    default:
      return { next: prev };
  }
}


// ===== SC 4.0+ Resource Network power management =====
export type PowerRail = "weapons" | "engines" | "shields" | "coolers" | "radar" | "lifeSupport" | "quantum";
export const POWER_RAILS: readonly PowerRail[] = ["weapons", "engines", "shields", "coolers", "radar", "lifeSupport", "quantum"] as const;
export interface RailState { pips: number; max: number; on: boolean }
export interface PowerState { pool: number; rails: Record<PowerRail, RailState> }
export type PowerPreset = "balance" | "combat" | "stealth" | "travel";

const PRESET_PIPS: Record<PowerPreset, Record<PowerRail, number>> = {
  balance: { weapons: 4, engines: 4, shields: 4, coolers: 3, radar: 2, lifeSupport: 1, quantum: 0 },
  combat: { weapons: 6, engines: 4, shields: 6, coolers: 4, radar: 2, lifeSupport: 1, quantum: 0 },
  stealth: { weapons: 2, engines: 3, shields: 1, coolers: 2, radar: 1, lifeSupport: 1, quantum: 0 },
  travel: { weapons: 0, engines: 6, shields: 2, coolers: 3, radar: 1, lifeSupport: 1, quantum: 4 },
};
const RAIL_MAX: Record<PowerRail, number> = { weapons: 8, engines: 8, shields: 8, coolers: 6, radar: 4, lifeSupport: 2, quantum: 4 };

export function powerPreset(preset: PowerPreset, pool = 24): PowerState {
  const rails = {} as Record<PowerRail, RailState>;
  for (const r of POWER_RAILS) rails[r] = { pips: PRESET_PIPS[preset][r], max: RAIL_MAX[r], on: true };
  if (preset === "stealth") rails.quantum.on = false;
  if (preset === "travel") rails.weapons.on = false;
  return { pool, rails };
}

export const INITIAL_POWER: PowerState = powerPreset("balance");

export function powerUsed(p: PowerState): number {
  return POWER_RAILS.reduce((s, r) => s + (p.rails[r].on ? p.rails[r].pips : 0), 0);
}

export function adjustRail(p: PowerState, rail: PowerRail, delta: number): PowerState {
  const cur = p.rails[rail];
  if (!cur.on) return p;
  let next = Math.max(0, Math.min(cur.max, cur.pips + delta));
  const free = p.pool - powerUsed(p);
  if (next - cur.pips > free) next = cur.pips + Math.max(0, free);
  if (next === cur.pips) return p;
  return { ...p, rails: { ...p.rails, [rail]: { ...cur, pips: next } } };
}

export function setRailPips(p: PowerState, rail: PowerRail, target: number): PowerState {
  return adjustRail(p, rail, target - p.rails[rail].pips);
}

export function toggleRail(p: PowerState, rail: PowerRail): PowerState {
  const cur = p.rails[rail];
  if (!cur.on) {
    const free = p.pool - powerUsed(p);
    return { ...p, rails: { ...p.rails, [rail]: { ...cur, on: true, pips: Math.min(cur.pips, Math.max(0, free)) } } };
  }
  return { ...p, rails: { ...p.rails, [rail]: { ...cur, on: false } } };
}

const eff = (p: PowerState, r: PowerRail) => (p.rails[r].on ? p.rails[r].pips : 0);

export function powerSignature(p: PowerState): { ir: number; em: number; temps: Record<"reactor" | "coolers" | "shields" | "quantum" | "weapons", number> } {
  const used = powerUsed(p);
  const cool = eff(p, "coolers");
  const em = Math.round(1200 + used * 180 + eff(p, "radar") * 420 + eff(p, "shields") * 160 + eff(p, "weapons") * 140 + eff(p, "quantum") * 300);
  const heat = 140 + used * 9;
  const ir = Math.max(600, Math.round(heat * 18 - cool * 260 + eff(p, "weapons") * 120));
  const coolF = 1 - cool * 0.06;
  return {
    ir,
    em,
    temps: {
      reactor: Math.round((180 + used * 7) * coolF + 40),
      coolers: Math.round(120 + cool * 22),
      shields: Math.round((150 + eff(p, "shields") * 22) * coolF + 30),
      quantum: Math.round((110 + eff(p, "quantum") * 35) * coolF + 30),
      weapons: Math.round((160 + eff(p, "weapons") * 26) * coolF + 30),
    },
  };
}

export function powerCommand(rail: PowerRail, kind: "INC" | "DEC" | "TOGGLE"): string {
  return `POWER_${rail.replace(/([A-Z])/g, "_$1").toUpperCase()}_${kind}`;
}

// ===== SC 4.0 Master Modes: only two — NAV (flight) and SCM (combat) =====
export type MasterMode = "SCM" | "NAV";
export const MASTER_SPEED: Record<MasterMode, number> = { SCM: 186, NAV: 1150 };
export function masterModePower(mode: MasterMode, pool = 24): PowerState {
  const pips: Record<PowerRail, number> =
    mode === "SCM"
      ? { weapons: 6, engines: 4, shields: 6, coolers: 4, radar: 2, lifeSupport: 1, quantum: 0 }
      : { weapons: 0, engines: 8, shields: 0, coolers: 4, radar: 2, lifeSupport: 1, quantum: 4 };
  const rails = {} as Record<PowerRail, RailState>;
  for (const r of POWER_RAILS) rails[r] = { pips: pips[r], max: RAIL_MAX[r], on: pips[r] > 0 };
  return { pool, rails };
}
export function applyMasterMode(ship: MfdShipState, mode: MasterMode): { ship: MfdShipState; power: PowerState; command: string } {
  return {
    ship: { ...ship, masterMode: mode, speedMs: ship.enginesOn ? MASTER_SPEED[mode] : 0 },
    power: masterModePower(mode),
    command: `MASTER_MODE_${mode}`,
  };
}


// ===== Hold-to-confirm Hazard Zone =====
export const HAZARD_HOLD_MS = 1500;
export type HazardAction = "QT_ABORT" | "SHIP_EJECT" | "SHIP_SELF_DESTRUCT";
export const HAZARD_ACTIONS: readonly HazardAction[] = ["QT_ABORT", "SHIP_EJECT", "SHIP_SELF_DESTRUCT"] as const;

export function shouldTriggerHold(elapsedMs: number, thresholdMs = HAZARD_HOLD_MS): boolean {
  return Number.isFinite(elapsedMs) && elapsedMs >= thresholdMs;
}

// ===== v1.2.5: SCM (БОЙ) <-> NAV (ПОЛЁТ) drag toggle =====
/** Fraction of the slider travel the thumb must cross before release switches the mode. */
export const MODE_SLIDER_THRESHOLD = 0.6;
/** Minimum pointer travel (px) that counts as a drag rather than a tap. */
export const MODE_SLIDER_MIN_DRAG_PX = 10;

/**
 * Decide the master mode after the pilot releases the slider thumb.
 * `progress` is the thumb position: 0 = SCM end (left), 1 = NAV end (right).
 * A plain tap (dragged = false) never changes the mode, so combat taps cannot flip it by accident.
 */
export function resolveModeSliderRelease(current: MasterMode, progress: number, dragged: boolean): MasterMode {
  if (!dragged || !Number.isFinite(progress)) return current;
  const p = Math.max(0, Math.min(1, progress));
  if (current === "SCM") return p >= MODE_SLIDER_THRESHOLD ? "NAV" : "SCM";
  return p <= 1 - MODE_SLIDER_THRESHOLD ? "SCM" : "NAV";
}

/** Bridge command that sets the master mode directly (SC 5.0 v_master_mode_set_nav / v_master_mode_set_scm). */
export function masterModeCommand(mode: MasterMode): "MASTER_MODE_NAV" | "MASTER_MODE_SCM" {
  return mode === "NAV" ? "MASTER_MODE_NAV" : "MASTER_MODE_SCM";
}


// ===== v1.2.13: single key presses via the bridge tray (stream-deck style) =====
export type KeyCommand =
  | "power_weapons"
  | "power_engines"
  | "power_shields"
  | "power_reset"
  | "power_weapons_dec"
  | "power_engines_dec"
  | "power_shields_dec"
  | "cm_decoy"
  | "cm_noise"
  | "repair_all";

export function keyResultText(command: string, status: string, lang: string): string {
  const ru = lang === "ru";
  switch (status) {
    case "GAME_NOT_FOCUSED":
      return ru ? "Клавиша не отправлена: окно Star Citizen не в фокусе" : "Key not sent: Star Citizen window is not focused";
    case "NOT_BOUND":
      return command === "repair_all"
        ? (ru ? "Ремонт: назначь клавишу на «Mfd Quick Action Repair All» в настройках управления SC" : "Repair: assign a key to \"Mfd Quick Action Repair All\" in SC keybindings")
        : (ru ? "Для этой команды в SC не назначена клавиша" : "No key assigned to this command in SC");
    case "NOT_KEYBOARD":
      return ru ? "Команда назначена не на клавиатуру — мост не может её нажать" : "Command is bound to a non-keyboard input";
    case "KEYS_UNAVAILABLE":
      return ru ? "Мост не может нажимать клавиши (нужен orbita-bridge.exe 1.2.13)" : "Bridge cannot press keys (orbita-bridge.exe 1.2.13 required)";
    case "RATE_LIMITED":
      return ru ? "Слишком часто — подожди немного" : "Too fast, wait a moment";
    default:
      return `${command}: ${status}`;
  }
}


// ===== v1.2.14: Wi-Fi hint & Luna offline voice pack =====
export function isPrivateLanHost(raw: string): boolean {
  const s = String(raw || "").trim();
  const m = s.match(/(?:^|\/|\b)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:[:/]|$)/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 192 && b === 168) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function shouldShowWifiHint(input: {
  mode: "demo" | "bridge";
  status: string;
  wsUrl: string;
  connectionType?: string | null;
  failedAttempts: number;
}): boolean {
  if (input.mode !== "bridge" || input.status === "connected") return false;
  if (input.connectionType === "cellular") return true;
  return input.failedAttempts >= 1 && isPrivateLanHost(input.wsUrl);
}

export const LUNA_VOICE_KEYS = [
  "voice_on",
  "bridge_connected",
  "bridge_lost",
  "power_on",
  "power_off",
  "missile_lock",
  "missile_incoming",
  "cm_decoy",
  "cm_noise",
  "cm_low",
  "cm_empty",
  "shields_low",
  "shields_down",
  "shields_full",
  "hull_warn",
  "hull_crit",
  "under_attack",
  "mode_scm",
  "mode_nav",
  "autopilot_on",
  "autopilot_off",
  "coupled_off",
  "coupled_on",
  "vtol_on",
  "vtol_off",
  "gear_down",
  "gear_up",
  "atc_landing",
  "doors_toggle",
  "lights_on",
  "lights_off",
  "qt_spool",
  "qt_ready",
  "qt_engaged",
  "fuel_low",
  "qfuel_low",
  "power_balanced",
  "power_weapons",
  "power_shields",
  "power_engines",
  "radar_ping",
  "vitals_low",
  "ship_destroyed",
] as const;

export type LunaVoiceKey = (typeof LUNA_VOICE_KEYS)[number];

export function lunaClipUrl(lang: string, key: LunaVoiceKey): string {
  const folder = lang === "ru" ? "ru" : "en";
  return `./audio/luna/${folder}/${key}.mp3`;
}
