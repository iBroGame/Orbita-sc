// Official Star Citizen Alpha 5.0 Telemetry API (sc.game.telemetry.v1) protocol helpers & action catalog.
// Based directly on cig-oss/starcitizen-sdk (api.proto, types.proto, fields.toml) and cig-oss/sc-stardeck-plugin.

export const SC50_DEFAULT_GRPC_TARGET = "127.0.0.1:2942";
export const ORBITA_BRIDGE_DEFAULT_PORT = 2943;
export const SC50_MAX_HOLD_MS = 10_000;

export interface Sc50ActionDef {
  id: string;
  category: "flight" | "exterior" | "power" | "quantum" | "mode" | "mining" | "salvage" | "scan" | "hazard" | "misc";
  holdable?: boolean;
  defaultHoldMs?: number;
  hazard?: boolean;
}

/**
 * Verified Star Citizen 5.0 TriggerGameAction IDs from CIG StarDeck & sc-field-catalog.
 */
export const SC50_ACTION_CATALOG: readonly Sc50ActionDef[] = [
  // Flight & IFCS
  { id: "v_toggle_landing_system", category: "flight" },
  { id: "v_vtol_toggle", category: "flight" },
  { id: "v_vtol_on", category: "flight" },
  { id: "v_vtol_off", category: "flight" },
  { id: "v_transform_deploy", category: "flight" },
  { id: "v_transform_retract", category: "flight" },
  { id: "v_ifcs_vector_decoupling_toggle", category: "flight" },
  { id: "v_ifcs_toggle_esp", category: "flight" },
  { id: "v_ifcs_gravity_compensation_toggle", category: "flight" },
  { id: "v_ifcs_toggle_gforce_safety", category: "flight" },
  { id: "v_ifcs_throttle_swap_mode", category: "flight" },
  { id: "v_ifcs_speed_limiter_toggle", category: "flight" },
  { id: "v_ifcs_proximity_assist_toggle", category: "flight" },
  { id: "v_ifcs_stability_toggle", category: "flight" },
  { id: "v_ifcs_core_toggle", category: "flight" },
  { id: "v_ifcs_wind_compensation_toggle", category: "flight" },
  { id: "v_ifcs_command_toggle", category: "flight" },

  // Exterior & Comms
  { id: "v_lights", category: "exterior" },
  { id: "v_light_amplification_toggle", category: "exterior" },
  { id: "v_toggle_all_doors", category: "exterior" },
  { id: "v_open_all_doors", category: "exterior" },
  { id: "v_close_all_doors", category: "exterior" },
  { id: "v_lock_all_doors", category: "exterior" },
  { id: "v_unlock_all_doors", category: "exterior" },
  { id: "v_lights_on", category: "exterior" },
  { id: "v_lights_off", category: "exterior" },
  { id: "v_deploy_landing_system", category: "flight" },
  { id: "v_retract_landing_system", category: "flight" },
  { id: "v_toggle_all_doorlocks", category: "exterior" },
  { id: "v_atc_request", category: "exterior" },
  { id: "v_starmap", category: "misc" },

  // Power
  { id: "v_power_toggle", category: "power" },
  { id: "v_power_toggle_thrusters", category: "power" },
  { id: "v_power_toggle_weapons", category: "power" },
  { id: "v_power_toggle_shields", category: "power" },

  // Master Mode & Quantum
  { id: "v_master_mode_cycle", category: "mode" },
  { id: "v_master_mode_set_nav", category: "mode" },
  { id: "v_master_mode_set_scm", category: "mode" },
  { id: "v_toggle_quantum_mode", category: "quantum" },
  { id: "v_set_quantum_mode", category: "quantum" },
  { id: "v_toggle_qdrive_engagement", category: "quantum" },

  // Operator Modes
  { id: "v_set_flight_mode", category: "mode" },
  { id: "v_set_guns_mode", category: "mode" },
  { id: "v_set_scan_mode", category: "mode" },
  { id: "v_set_mining_mode", category: "mode" },
  { id: "v_set_salvage_mode", category: "mode" },
  { id: "v_set_refuel_mode", category: "mode" },

  // Weapons UI / non-combat toggles
  { id: "v_weapon_gimbals_state_toggle", category: "misc" },
  { id: "v_weapon_staggered_fire_toggle", category: "misc" },
  { id: "v_enter_remote_turret_1", category: "misc" },
  { id: "v_enter_remote_turret_2", category: "misc" },
  { id: "v_enter_remote_turret_3", category: "misc" },
  // Exit Remote Turret (default Y) — turret_main action; forwarded if the game accepts it.
  { id: "turret_remote_exit", category: "misc" },
  { id: "v_weapon_pip_prec_line_toggle", category: "misc" },
  { id: "v_weapon_pip_combination_type_toggle", category: "misc" },
  { id: "v_weapon_pip_toggle_lead_lag", category: "misc" },
  { id: "v_weapon_pip_fade_toggle", category: "misc" },
  { id: "v_weapon_ui_scale_toggle", category: "misc" },

  // Scanning
  { id: "v_invoke_ping", category: "scan", holdable: true, defaultHoldMs: 800 },
  { id: "v_scanning_trigger_scan", category: "scan", holdable: true, defaultHoldMs: 500 },
  { id: "v_inc_scan_focus_level", category: "scan" },
  { id: "v_dec_scan_focus_level", category: "scan" },

  // Mining
  { id: "v_mining_use_consumable1", category: "mining" },
  { id: "v_mining_use_consumable2", category: "mining" },
  { id: "v_mining_use_consumable3", category: "mining" },
  { id: "v_mining_use_permanent_modifier", category: "mining" },
  { id: "v_jettison_volatile_cargo", category: "mining", hazard: true },

  // Salvage
  { id: "v_salvage_toggle_gimbal_mode", category: "salvage" },
  { id: "v_salvage_reset_gimbal", category: "salvage" },
  { id: "v_salvage_cycle_modifiers_left", category: "salvage" },
  { id: "v_salvage_cycle_modifiers_right", category: "salvage" },
  { id: "v_salvage_cycle_modifiers_structural", category: "salvage" },
  { id: "v_salvage_increase_beam_spacing", category: "salvage" },
  { id: "v_salvage_decrease_beam_spacing", category: "salvage" },
  { id: "v_salvage_toggle_beam_spacing_axis", category: "salvage" },

  // Hazard
  { id: "v_eject", category: "hazard", hazard: true },
  { id: "v_emergency_exit", category: "hazard", hazard: true },
  { id: "v_self_destruct", category: "hazard", hazard: true },
] as const;

export const SC50_ALLOWED_ACTION_IDS: ReadonlySet<string> = new Set(SC50_ACTION_CATALOG.map((a) => a.id));
export const SC50_HOLDABLE_ACTION_IDS: ReadonlySet<string> = new Set(
  SC50_ACTION_CATALOG.filter((a) => a.holdable).map((a) => a.id),
);

/**
 * Legacy Orbita UI action aliases -> official CIG SC 5.0 TriggerGameAction IDs.
 */
export const SC50_ACTION_ALIASES: Readonly<Record<string, { action: string; holdMs?: number }>> = {
  v_toggle_landing_gear: { action: "v_toggle_landing_system" },
  v_toggle_vtol: { action: "v_vtol_toggle" },
  v_lights_toggle: { action: "v_lights" },
  v_doors_open_all: { action: "v_open_all_doors" },
  v_doors_close_all: { action: "v_close_all_doors" },
  v_doors_lock_toggle: { action: "v_toggle_all_doorlocks" },
  v_engines_toggle: { action: "v_power_toggle_thrusters" },
  v_quantum_engage: { action: "v_toggle_qdrive_engagement" },
  v_radar_ping_hold: { action: "v_invoke_ping", holdMs: 800 },
  pc_mobiglas: { action: "v_starmap" },
  MASTER_MODE_NAV: { action: "v_master_mode_set_nav" },
  MASTER_MODE_SCM: { action: "v_master_mode_set_scm" },
  // Cruise control (IFCS sticky throttle) toggle — StarDeck field ifcs_cruise -> v_ifcs_throttle_swap_mode
  CRUISE_TOGGLE: { action: "v_ifcs_throttle_swap_mode" },
  v_cruise_toggle: { action: "v_ifcs_throttle_swap_mode" },
  // Quantum jump: engage the quantum drive (default bind: hold LMB in NAV + QT operator mode)
  QUANTUM_JUMP: { action: "v_toggle_qdrive_engagement" },
  POWER_ENGINES_TOGGLE: { action: "v_power_toggle_thrusters" },
  POWER_WEAPONS_TOGGLE: { action: "v_power_toggle_weapons" },
  POWER_SHIELDS_TOGGLE: { action: "v_power_toggle_shields" },
  v_shield_focus_fwd: { action: "v_shield_raise_level_forward" },
  v_shield_focus_aft: { action: "v_shield_raise_level_back" },
  v_shield_reset: { action: "v_shield_reset_level" },
  v_shield_focus_left: { action: "v_shield_raise_level_left" },
  v_shield_focus_right: { action: "v_shield_raise_level_right" },
  QT_ABORT: { action: "v_toggle_qdrive_engagement" },
  SHIP_EJECT: { action: "v_eject" },
  SHIP_SELF_DESTRUCT: { action: "v_self_destruct" },
};

const SAFE_ACTION_RE = /^[a-z][a-z0-9_]{1,63}$/;

export function resolveSc50Action(
  rawAction: string,
  requestedHoldMs?: number,
  extraAllowed?: ReadonlySet<string>,
  extraHoldable?: ReadonlySet<string>,
): { ok: true; actionName: string; holdMs?: number } | { ok: false; error: string } {
  const trimmed = String(rawAction || "").trim();
  if (!trimmed) return { ok: false, error: "empty_action" };

  const alias = SC50_ACTION_ALIASES[trimmed];
  const actionName = alias ? alias.action : trimmed;

  if (!SAFE_ACTION_RE.test(actionName)) {
    return { ok: false, error: "invalid_action_format" };
  }

  const allowed = SC50_ALLOWED_ACTION_IDS.has(actionName) || Boolean(extraAllowed?.has(actionName));
  if (!allowed) {
    return { ok: false, error: "action_not_whitelisted" };
  }

  let holdMs: number | undefined;
  const candidateHold = typeof requestedHoldMs === "number" && Number.isFinite(requestedHoldMs)
    ? Math.round(requestedHoldMs)
    : alias?.holdMs;

  if (candidateHold && candidateHold > 0) {
    const canHold = SC50_HOLDABLE_ACTION_IDS.has(actionName) || Boolean(extraHoldable?.has(actionName));
    if (canHold) {
      holdMs = Math.max(50, Math.min(SC50_MAX_HOLD_MS, candidateHold));
    }
  }

  return { ok: true, actionName, holdMs };
}

export interface NormalizedVehiclePower {
  powerplants: boolean;
  engines: boolean;
  weapons: boolean;
  coolers: boolean;
  lifeSupport: boolean;
  gravityGenerators: boolean;
  sensors: boolean;
  shieldGenerators: boolean;
  shieldEmitters: boolean;
}

export interface NormalizedTelemetryPacket {
  type: "telemetry";
  source: "sc50" | "demo";
  seq: number;
  gameTimeMs: number;
  gameState: "FRONT_END" | "LOADING" | "IN_GAME" | "UNSPECIFIED";
  menuOpen: boolean;
  vehicle?: {
    shipName: string;
    className?: string;
    manufacturer?: string;
    hullPct?: number;
    shields?: { front: number; rear: number; left: number; right: number; overall: number };
    masterMode?: "SCM" | "NAV";
    masterModeSpooled?: boolean;
    /** IFCS cruise control (ifcs_cruise_mode.active). undefined when the game sends no flight settings. */
    cruiseOn?: boolean;
    cruiseAvailable?: boolean;
    /** weapons.settings.use_lag_pips: true = Lag PIP, false = Lead PIP. */
    lagPips?: boolean;
    /** weapons.settings.staggered_fire. */
    staggeredFire?: boolean;
    quantum?: "READY" | "SPOOLING" | "ENGAGED";
    quantumState?: string;
    quantumSpoolPct?: number;
    quantumCalibrationPct?: number;
    quantumDestination?: string;
    quantumEtaSec?: number;
    /** v1.2.10: quantum_travel.remaining_distance_m, only while travelling. */
    quantumRemainingM?: number;
    speedMs?: number;
    altitudeM?: number;
    radarAltitudeM?: number;
    headingDeg?: number;
    boostEngaged?: boolean;
    boostReservesPct?: number;
    boostCritical?: boolean;
    hydroFuelPct?: number;
    qtFuelPct?: number;
    doorsOpen?: boolean;
    /** Exterior doors/airlocks/ramps only; undefined when telemetry has no exterior field. */
    exteriorDoorsOpen?: boolean;
    exteriorLocked?: boolean;
    lightsOn?: boolean;
    powerOn?: boolean;
    enginesOn?: boolean;
    gearDown?: boolean;
    vtolOn?: boolean;
    isLanded?: boolean;
    powerState?: NormalizedVehiclePower;
    decoy?: number;
    noise?: number;
    weaponsSummary?: { total: number; powered: number; ready: number };
    signatures?: { ir?: number; em?: number; cs?: number };
    powerPool?: {
      used?: number;
      max: number;
      rails?: Partial<Record<"weapons" | "engines" | "shields" | "coolers" | "radar" | "lifeSupport" | "quantum", { pips?: number; max?: number; on?: boolean }>>;
    };
    capabilities?: {
      powerPips: boolean;
      signatures: boolean;
      componentTemps: boolean;
    };
    annunciators?: Record<string, string>;
  };
  actor?: {
    hp?: number;
    o2?: number;
    water?: number;
    food?: number;
    bpm?: number;
    tempC?: number;
    balance?: number;
    crimeStat?: number;
    location?: string;
    armistice?: boolean;
    playerName?: string;
    operatorMode?: string;
    locomotion?: string;
    contract?: string;
    /** v1.2.8: false when the player tracks no contract (or the tracked one is finished). */
    contractTracked?: boolean;
    /** v1.2.10: tracked contract objective progress (bridge tracker). */
    contractObjective?: string;
    contractObjectivesDone?: number;
    contractObjectivesTotal?: number;
    contractEndsAtMs?: number;
  };
  debug?: {
    clientFps?: number;
    serverFps?: number;
    pingMs?: number;
    shard?: string;
  };
  events?: string[];
}

function pct01(val: unknown): number | undefined {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  return Math.max(0, Math.min(100, Math.round(val <= 1.001 ? val * 100 : val)));
}

function gaugePct(g: unknown): number | undefined {
  if (!g || typeof g !== "object") return undefined;
  const obj = g as { current?: number; max?: number };
  if (typeof obj.current !== "number" || !Number.isFinite(obj.current)) return undefined;
  if (typeof obj.max === "number" && obj.max > 0) {
    return Math.max(0, Math.min(100, Math.round((obj.current / obj.max) * 100)));
  }
  return pct01(obj.current);
}

function enumName(val: unknown, fallback = "UNSPECIFIED"): string {
  if (typeof val === "string") return val;
  if (typeof val === "number") return String(val);
  return fallback;
}

function mapDeploymentDown(val: unknown): boolean | undefined {
  if (val === 3 || val === 2 || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING") {
    return true;
  }
  if (val === 1 || val === 4 || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING") {
    return false;
  }
  return undefined;
}

function mapQuantumState(val: unknown): { ui: "READY" | "SPOOLING" | "ENGAGED"; raw: string } {
  const s = enumName(val);
  if (val === 4 || s === "QUANTUM_TRAVEL_STATE_TRAVELING") return { ui: "ENGAGED", raw: "TRAVELING" };
  if (val === 3 || s === "QUANTUM_TRAVEL_STATE_ALIGNING") return { ui: "SPOOLING", raw: "ALIGNING" };
  if (val === 5 || s === "QUANTUM_TRAVEL_STATE_COOLDOWN") return { ui: "SPOOLING", raw: "COOLDOWN" };
  if (val === 1 || s === "QUANTUM_TRAVEL_STATE_OFF") return { ui: "READY", raw: "OFF" };
  return { ui: "READY", raw: "IDLE" };
}

function mapCruise(settings: unknown): boolean | undefined {
  const c = settings && typeof settings === "object" ? (settings as { ifcs_cruise_mode?: unknown }).ifcs_cruise_mode : undefined;
  if (c === undefined || c === null) return undefined;
  if (typeof c === "boolean") return c;
  if (typeof c === "object" && typeof (c as { active?: unknown }).active === "boolean") {
    return (c as { active: boolean }).active;
  }
  return undefined;
}

function mapMasterMode(val: unknown): "SCM" | "NAV" | undefined {
  if (val === 1 || val === "VEHICLE_MASTER_MODE_NAVIGATION") return "NAV";
  if (val === 2 || val === 3 || val === "VEHICLE_MASTER_MODE_SCM" || val === "VEHICLE_MASTER_MODE_STEALTH") return "SCM";
  return undefined;
}

function mapGameState(val: unknown): "FRONT_END" | "LOADING" | "IN_GAME" | "UNSPECIFIED" {
  if (val === 3 || val === "GAME_STATE_IN_GAME") return "IN_GAME";
  if (val === 2 || val === "GAME_STATE_LOADING") return "LOADING";
  if (val === 1 || val === "GAME_STATE_FRONT_END") return "FRONT_END";
  return "UNSPECIFIED";
}

function mapShields(shields: unknown): { front: number; rear: number; left: number; right: number; overall: number } | undefined {
  if (!shields || typeof shields !== "object") return undefined;
  const s = shields as { level?: number; faces?: number[] };
  const overall = pct01(s.level) ?? 0;
  const faces = Array.isArray(s.faces) ? s.faces.map((f) => pct01(f) ?? overall) : [];
  if (faces.length >= 4) {
    return { front: faces[0], rear: faces[1], left: faces[2], right: faces[3], overall };
  }
  if (faces.length === 2) {
    return { front: faces[0], rear: faces[1], left: overall, right: overall, overall };
  }
  if (faces.length === 1) {
    return { front: faces[0], rear: faces[0], left: faces[0], right: faces[0], overall };
  }
  return { front: overall, rear: overall, left: overall, right: overall, overall };
}

/**
 * Normalizes a raw protobuf TelemetryStreamResponse (decoded with keepCase: true) into Orbita's compact JSON packet.
 */
/**
 * Exterior doors / airlocks / ramps only. The SC 5.0 schema
 * (sc.game.telemetry.v1, SDK sc-5.0.4/5.0.5) has a single aggregate
 * VehicleDoorState { open_state, lock_state } for all doors, interior included,
 * and no per-door or exterior-only field. Returns undefined unless a future
 * schema adds an explicit exterior field, so the cockpit door alert never
 * fires on interior doors.
 */
export function readExteriorDoorsOpen(doors: unknown): boolean | undefined {
  if (!doors || typeof doors !== "object") return undefined;
  const d = doors as Record<string, unknown>;
  const ext = d.exterior && typeof d.exterior === "object" ? (d.exterior as Record<string, unknown>).open_state : undefined;
  const v = d.exterior_open_state ?? ext;
  if (v === 1 || v === "DOOR_OPEN_STATE_OPENED") return true;
  if (v === 2 || v === "DOOR_OPEN_STATE_CLOSED") return false;
  return undefined;
}

export function normalizeTelemetryFrame(
  raw: Record<string, any>,
  source: "sc50" | "demo" = "sc50",
): NormalizedTelemetryPacket {
  const header = raw.header || {};
  const game = raw.game || {};
  const packet: NormalizedTelemetryPacket = {
    type: "telemetry",
    source,
    seq: Number(header.sequence ?? 0),
    gameTimeMs: Number(header.game_time_unix_ms ?? Date.now()),
    gameState: mapGameState(game.state),
    menuOpen: Boolean(game.menu_open),
  };

  const vs = raw.vehicle?.state;
  if (vs && typeof vs === "object") {
    const fl = vs.flight || {};
    const inst = fl.instruments || {};
    const flState = fl.state || {};
    const qt = vs.quantum_travel;
    const pwr = vs.power;
    const doors = vs.doors;
    const mm = vs.master_mode;

    const qtMapped = qt ? mapQuantumState(qt.state) : undefined;
    const shields = mapShields(vs.shields);
    const ann: Record<string, string> = {};
    if (vs.annunciators && typeof vs.annunciators === "object") {
      for (const k of ["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"]) {
        const v = vs.annunciators[k];
        if (v !== undefined && v !== 0 && v !== "ANNUNCIATOR_STATE_UNSPECIFIED") {
          ann[k] = String(v).replace(/^ANNUNCIATOR_STATE_/, "");
        }
      }
    }

    // v1.2.9: a ship can carry several pods of the same type; sum them (was: last pod wins).
    let decoy: number | undefined;
    let noise: number | undefined;
    const cms = raw.weapons?.countermeasures;
    if (Array.isArray(cms)) {
      for (const cm of cms) {
        if (!cm || typeof cm !== "object") continue;
        const amt = Number(cm.amount ?? 0);
        const n = Number.isFinite(amt) ? Math.max(0, Math.round(amt)) : 0;
        if (cm.type === 1 || cm.type === "COUNTERMEASURE_TYPE_DECOY") decoy = (decoy ?? 0) + n;
        if (cm.type === 2 || cm.type === "COUNTERMEASURE_TYPE_NOISE") noise = (noise ?? 0) + n;
      }
    }

    packet.vehicle = {
      shipName: String(vs.name || vs.class_name || "UNKNOWN SHIP").toUpperCase(),
      className: vs.class_name ? String(vs.class_name) : undefined,
      manufacturer: vs.manufacturer ? String(vs.manufacturer) : undefined,
      hullPct: pct01(vs.health),
      shields,
      masterMode: mm ? mapMasterMode(mm.mode) : undefined,
      masterModeSpooled: mm ? Boolean(mm.spooled) : undefined,
      cruiseOn: mapCruise(fl.settings),
      cruiseAvailable:
        fl.settings?.ifcs_cruise_mode && typeof fl.settings.ifcs_cruise_mode === "object"
          ? Boolean(fl.settings.ifcs_cruise_mode.enabled)
          : undefined,
      quantum: qtMapped?.ui,
      quantumState: qtMapped?.raw,
      quantumSpoolPct: qt ? pct01(qt.spool_ratio) : undefined,
      quantumCalibrationPct: qt ? pct01(qt.calibration_ratio) : undefined,
      quantumDestination: qt?.destination?.display_name || qt?.destination?.id || undefined,
      quantumEtaSec: typeof qt?.eta_seconds === "number" ? Math.round(qt.eta_seconds) : undefined,
      quantumRemainingM:
        typeof qt?.remaining_distance_m === "number" && Number.isFinite(qt.remaining_distance_m)
          ? Math.max(0, qt.remaining_distance_m)
          : undefined,
      speedMs: typeof inst.speed === "number" && Number.isFinite(inst.speed) ? Math.round(inst.speed) : undefined,
      altitudeM: typeof inst.altitude === "number" && Number.isFinite(inst.altitude) ? Math.round(inst.altitude) : undefined,
      radarAltitudeM: typeof inst.radar_altitude === "number" && Number.isFinite(inst.radar_altitude) ? Math.round(inst.radar_altitude) : undefined,
      headingDeg: typeof inst.heading === "number" && Number.isFinite(inst.heading) ? Math.round(inst.heading) : undefined,
      boostEngaged: inst.boost ? Boolean(inst.boost.engaged) : undefined,
      boostReservesPct: inst.boost ? pct01(inst.boost.reserves) : undefined,
      boostCritical: inst.boost ? Boolean(inst.boost.critical) : undefined,
      hydroFuelPct: pct01(inst.hydrogen_fuel),
      qtFuelPct: pct01(inst.quantum_fuel),
      doorsOpen:
        doors?.open_state === 1 || doors?.open_state === "DOOR_OPEN_STATE_OPENED"
          ? true
          : doors?.open_state === 2 || doors?.open_state === "DOOR_OPEN_STATE_CLOSED"
            ? false
            : undefined,
      exteriorDoorsOpen: readExteriorDoorsOpen(doors),
      exteriorLocked:
        doors?.lock_state === 2 || doors?.lock_state === "DOOR_LOCK_STATE_LOCKED"
          ? true
          : doors?.lock_state === 1 || doors?.lock_state === "DOOR_LOCK_STATE_UNLOCKED"
            ? false
            : undefined,
      lightsOn: typeof vs.lights_enabled === "boolean" ? vs.lights_enabled : undefined,
      powerOn: pwr ? Boolean(pwr.powerplants) : undefined,
      enginesOn: pwr ? Boolean(pwr.engines) : undefined,
      gearDown: mapDeploymentDown(flState.gear),
      vtolOn: mapDeploymentDown(flState.vtol),
      isLanded: typeof flState.is_landed === "boolean" ? flState.is_landed : undefined,
      powerState: pwr
        ? {
            powerplants: Boolean(pwr.powerplants),
            engines: Boolean(pwr.engines),
            weapons: Boolean(pwr.weapons),
            coolers: Boolean(pwr.coolers),
            lifeSupport: Boolean(pwr.life_support),
            gravityGenerators: Boolean(pwr.gravity_generators),
            sensors: Boolean(pwr.sensors),
            shieldGenerators: Boolean(pwr.shield_generators),
            shieldEmitters: Boolean(pwr.shield_emitters),
          }
        : undefined,
      decoy,
      noise,
      lagPips:
        raw.weapons?.settings && typeof raw.weapons.settings.use_lag_pips === "boolean"
          ? raw.weapons.settings.use_lag_pips
          : undefined,
      staggeredFire:
        raw.weapons?.settings && typeof raw.weapons.settings.staggered_fire === "boolean"
          ? raw.weapons.settings.staggered_fire
          : undefined,
      annunciators: Object.keys(ann).length > 0 ? ann : undefined,
    };
  }

  const actor = raw.actor;
  if (actor && typeof actor === "object") {
    const vitals = actor.vitals || {};
    const st = actor.state || {};
    const locParts = Array.isArray(st.location?.hierarchy)
      ? st.location.hierarchy.map((x: any) => x?.display_name || x?.id).filter(Boolean)
      : [];
    const bodyTemp = typeof vitals.body_temperature?.current === "number"
      ? Math.round(vitals.body_temperature.current * 10) / 10
      : undefined;

    packet.actor = {
      hp: gaugePct(vitals.health),
      o2: gaugePct(vitals.oxygen),
      food: gaugePct(vitals.hunger),
      water: gaugePct(vitals.thirst),
      bpm: typeof vitals.heart_rate === "number" ? Math.round(vitals.heart_rate) : undefined,
      tempC: bodyTemp,
      balance: st.uec_balance !== undefined ? Number(st.uec_balance) : undefined,
      crimeStat: typeof st.crime_stat === "number" ? st.crime_stat : undefined,
      location: locParts.length > 0 ? locParts.join(" · ") : undefined,
      armistice: typeof st.location?.armistice_zone === "boolean" ? st.location.armistice_zone : undefined,
      playerName: st.player_name ? String(st.player_name) : undefined,
      operatorMode: st.operator_mode ? String(st.operator_mode).replace(/^ACTOR_OPERATOR_MODE_/, "") : undefined,
      locomotion: st.locomotion ? String(st.locomotion).replace(/^ACTOR_LOCOMOTION_STATE_/, "") : undefined,
      contract: st.tracked_contract?.details?.title ? String(st.tracked_contract.details.title) : undefined,
      ...sharedContractObjectives(st.tracked_contract),
    };
  }

  const dbg = game.debug;
  if (dbg && typeof dbg === "object") {
    packet.debug = {
      clientFps: typeof dbg.fps === "number" ? Math.round(dbg.fps) : undefined,
      serverFps: typeof dbg.server?.fps === "number" ? Math.round(dbg.server.fps * 10) / 10 : undefined,
      pingMs: typeof dbg.network?.ping_ms === "number" ? Math.round(dbg.network.ping_ms) : undefined,
      shard: dbg.shard_name || dbg.shard_id || undefined,
    };
  }

  if (Array.isArray(raw.events?.events) && raw.events.events.length > 0) {
    packet.events = raw.events.events
      .map((e: any) => String(e?.type || "").replace(/^GAME_EVENT_TYPE_/, ""))
      .filter(Boolean);
  }

  return packet;
}

/**
 * Turns user input like "192.168.1.42:2943", "192.168.1.42", or "ws://192.168.1.42:2943/ws" into a clean ws:// URL.
 */
export function buildBridgeWsUrl(rawHost: string, token?: string): string {
  let s = String(rawHost || "").trim();
  if (!s) s = `127.0.0.1:${ORBITA_BRIDGE_DEFAULT_PORT}`;
  if (!/^wss?:\/\//i.test(s)) {
    s = s.replace(/^https?:\/\//i, "");
    const hasPort = /:\d+(\/|$)/.test(s);
    const hasPath = s.includes("/");
    if (!hasPort && !hasPath) s = `${s}:${ORBITA_BRIDGE_DEFAULT_PORT}`;
    s = `ws://${s}`;
  }
  try {
    const u = new URL(s);
    if (!u.pathname || u.pathname === "/") u.pathname = "/ws";
    const cleanToken = String(token || "").trim();
    if (cleanToken) u.searchParams.set("token", cleanToken);
    return u.toString();
  } catch {
    return s;
  }
}

// v1.2.10: objective progress from ActorContract.details (stateless; the bridge keeps details across revisions).
function sharedContractObjectives(tc: unknown): {
  contractObjective?: string;
  contractObjectivesDone?: number;
  contractObjectivesTotal?: number;
  contractEndsAtMs?: number;
} {
  const d = (tc as { details?: Record<string, unknown> } | undefined)?.details;
  if (!d || typeof d !== "object") return {};
  const out: ReturnType<typeof sharedContractObjectives> = {};
  const co = d.current_objective as { text?: unknown } | undefined;
  if (co && typeof co.text === "string" && co.text.trim()) out.contractObjective = co.text.trim();
  const total = Number(d.objectives_total);
  const done = Number(d.objectives_completed);
  if (Number.isFinite(total) && total > 0) {
    out.contractObjectivesTotal = Math.round(total);
    out.contractObjectivesDone = Number.isFinite(done) ? Math.max(0, Math.min(Math.round(total), Math.round(done))) : 0;
  }
  const ends = d.ends_at_unix_ms === undefined || d.ends_at_unix_ms === null ? NaN : Number(d.ends_at_unix_ms);
  if (Number.isFinite(ends) && ends > 0) out.contractEndsAtMs = ends;
  return out;
}
