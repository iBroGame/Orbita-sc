// Standalone JS mirror of shared/telemetry50.ts for orbita-bridge.
export const SC50_MAX_HOLD_MS = 10_000;

export const SC50_ALLOWED_ACTION_IDS = new Set([
  // Flight & IFCS
  "v_toggle_landing_system",
  "v_vtol_toggle",
  "v_vtol_on",
  "v_vtol_off",
  "v_transform_deploy",
  "v_transform_retract",
  "v_ifcs_vector_decoupling_toggle",
  "v_ifcs_toggle_esp",
  "v_ifcs_gravity_compensation_toggle",
  "v_ifcs_toggle_gforce_safety",
  "v_ifcs_throttle_swap_mode",
  "v_ifcs_speed_limiter_toggle",
  "v_ifcs_proximity_assist_toggle",
  "v_ifcs_stability_toggle",
  "v_ifcs_core_toggle",
  "v_ifcs_wind_compensation_toggle",
  "v_ifcs_command_toggle",
  // Exterior & Comms
  "v_lights",
  "v_light_amplification_toggle",
  "v_toggle_all_doors",
  "v_open_all_doors",
  "v_close_all_doors",
  "v_lock_all_doors",
  "v_unlock_all_doors",
  "v_lights_on",
  "v_lights_off",
  "v_deploy_landing_system",
  "v_retract_landing_system",
  "v_toggle_all_doorlocks",
  "v_atc_request",
  "v_starmap",
  // Power
  "v_power_toggle",
  "v_power_toggle_thrusters",
  "v_power_toggle_weapons",
  "v_power_toggle_shields",
  // Master Mode & Quantum
  "v_master_mode_cycle",
  "v_master_mode_set_nav",
  "v_master_mode_set_scm",
  "v_toggle_quantum_mode",
  "v_set_quantum_mode",
  "v_toggle_qdrive_engagement",
  // Operator Modes
  "v_set_flight_mode",
  "v_set_guns_mode",
  "v_set_scan_mode",
  "v_set_mining_mode",
  "v_set_salvage_mode",
  "v_set_refuel_mode",
  // Weapons UI toggles
  "v_weapon_gimbals_state_toggle",
  "v_weapon_staggered_fire_toggle",
  "v_enter_remote_turret_1",
  "v_enter_remote_turret_2",
  "v_enter_remote_turret_3",
  "turret_remote_exit",
  "v_weapon_pip_prec_line_toggle",
  "v_weapon_pip_combination_type_toggle",
  "v_weapon_pip_toggle_lead_lag",
  "v_weapon_pip_fade_toggle",
  "v_weapon_ui_scale_toggle",
  // Scanning
  "v_invoke_ping",
  "v_scanning_trigger_scan",
  "v_inc_scan_focus_level",
  "v_dec_scan_focus_level",
  // Mining
  "v_mining_use_consumable1",
  "v_mining_use_consumable2",
  "v_mining_use_consumable3",
  "v_mining_use_permanent_modifier",
  "v_jettison_volatile_cargo",
  // Salvage
  "v_salvage_toggle_gimbal_mode",
  "v_salvage_reset_gimbal",
  "v_salvage_cycle_modifiers_left",
  "v_salvage_cycle_modifiers_right",
  "v_salvage_cycle_modifiers_structural",
  "v_salvage_increase_beam_spacing",
  "v_salvage_decrease_beam_spacing",
  "v_salvage_toggle_beam_spacing_axis",
  // Hazard
  "v_eject",
  "v_emergency_exit",
  "v_self_destruct",
]);

export const SC50_HOLDABLE_ACTION_IDS = new Set([
  "v_invoke_ping",
  "v_scanning_trigger_scan",
]);

export const SC50_ACTION_ALIASES = {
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

export function resolveSc50Action(rawAction, requestedHoldMs, extraAllowed, extraHoldable) {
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

  let holdMs;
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

function pct01(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return undefined;
  return Math.max(0, Math.min(100, Math.round(val <= 1.001 ? val * 100 : val)));
}

function gaugePct(g) {
  if (!g || typeof g !== "object") return undefined;
  if (typeof g.current !== "number" || !Number.isFinite(g.current)) return undefined;
  if (typeof g.max === "number" && g.max > 0) {
    return Math.max(0, Math.min(100, Math.round((g.current / g.max) * 100)));
  }
  return pct01(g.current);
}

function mapDeploymentDown(val) {
  if (val === 3 || val === 2 || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING") return true;
  if (val === 1 || val === 4 || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" || val === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING") return false;
  return undefined;
}

function mapQuantumState(val) {
  const s = String(val ?? "");
  if (val === 4 || s === "QUANTUM_TRAVEL_STATE_TRAVELING") return { ui: "ENGAGED", raw: "TRAVELING" };
  if (val === 3 || s === "QUANTUM_TRAVEL_STATE_ALIGNING") return { ui: "SPOOLING", raw: "ALIGNING" };
  if (val === 5 || s === "QUANTUM_TRAVEL_STATE_COOLDOWN") return { ui: "SPOOLING", raw: "COOLDOWN" };
  if (val === 1 || s === "QUANTUM_TRAVEL_STATE_OFF") return { ui: "READY", raw: "OFF" };
  return { ui: "READY", raw: "IDLE" };
}

function mapCruise(settings) {
  const c = settings && typeof settings === "object" ? settings.ifcs_cruise_mode : undefined;
  if (c === undefined || c === null) return undefined;
  if (typeof c === "boolean") return c;
  if (typeof c === "object" && typeof c.active === "boolean") return c.active;
  return undefined;
}

function mapMasterMode(val) {
  if (val === 1 || val === "VEHICLE_MASTER_MODE_NAVIGATION") return "NAV";
  if (val === 2 || val === 3 || val === "VEHICLE_MASTER_MODE_SCM" || val === "VEHICLE_MASTER_MODE_STEALTH") return "SCM";
  return undefined;
}

function mapGameState(val) {
  if (val === 3 || val === "GAME_STATE_IN_GAME") return "IN_GAME";
  if (val === 2 || val === "GAME_STATE_LOADING") return "LOADING";
  if (val === 1 || val === "GAME_STATE_FRONT_END") return "FRONT_END";
  return "UNSPECIFIED";
}

function mapShields(s) {
  if (!s || typeof s !== "object") return undefined;
  const overall = pct01(s.level) ?? 0;
  const faces = Array.isArray(s.faces) ? s.faces.map((f) => pct01(f) ?? overall) : [];
  if (faces.length >= 4) return { front: faces[0], rear: faces[1], left: faces[2], right: faces[3], overall };
  if (faces.length === 2) return { front: faces[0], rear: faces[1], left: overall, right: overall, overall };
  if (faces.length === 1) return { front: faces[0], rear: faces[0], left: faces[0], right: faces[0], overall };
  return { front: overall, rear: overall, left: overall, right: overall, overall };
}

/**
 * Exterior doors / airlocks / ramps only. The SC 5.0 schema
 * (sc.game.telemetry.v1, SDK sc-5.0.4/5.0.5) has a single aggregate
 * VehicleDoorState { open_state, lock_state } for all doors, interior included,
 * and no per-door or exterior-only field. Returns undefined unless a future
 * schema adds an explicit exterior field, so the cockpit door alert never
 * fires on interior doors.
 */
export function readExteriorDoorsOpen(doors) {
  if (!doors || typeof doors !== "object") return undefined;
  const d = doors;
  const ext = d.exterior && typeof d.exterior === "object" ? d.exterior.open_state : undefined;
  const v = d.exterior_open_state ?? ext;
  if (v === 1 || v === "DOOR_OPEN_STATE_OPENED") return true;
  if (v === 2 || v === "DOOR_OPEN_STATE_CLOSED") return false;
  return undefined;
}

export function normalizeTelemetryFrame(raw, source = "sc50") {
  const header = raw.header || {};
  const game = raw.game || {};
  const packet = {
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

    const ann = {};
    if (vs.annunciators && typeof vs.annunciators === "object") {
      for (const k of ["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"]) {
        const v = vs.annunciators[k];
        if (v !== undefined && v !== 0 && v !== "ANNUNCIATOR_STATE_UNSPECIFIED") {
          ann[k] = String(v).replace(/^ANNUNCIATOR_STATE_/, "");
        }
      }
    }

    // v1.2.9: a ship can carry several pods of the same type; sum them (was: last pod wins).
    let decoy;
    let noise;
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
    const rawWeapons = Array.isArray(raw.weapons?.weapons) ? raw.weapons.weapons : [];
    const weaponsSummary = rawWeapons.length > 0
      ? {
          total: rawWeapons.length,
          powered: rawWeapons.filter((w) => Boolean(w?.is_powered)).length,
          ready: rawWeapons.filter((w) => Boolean(w?.ready_to_fire)).length,
        }
      : undefined;

    // Optional forward-compatible power pool / signature extraction (not present in CIG sc.game.telemetry.v1 types.proto,
    // but handled cleanly — including exact 0 values — if added in a future CIG API revision).
    const rawSig = vs.signatures || vs.signature;
    const signatures = rawSig && typeof rawSig === "object" && (
      typeof rawSig.ir === "number" || typeof rawSig.em === "number" || typeof rawSig.cs === "number"
    )
      ? {
          ir: typeof rawSig.ir === "number" && Number.isFinite(rawSig.ir) ? Math.round(rawSig.ir) : undefined,
          em: typeof rawSig.em === "number" && Number.isFinite(rawSig.em) ? Math.round(rawSig.em) : undefined,
          cs: typeof rawSig.cs === "number" && Number.isFinite(rawSig.cs) ? Math.round(rawSig.cs) : undefined,
        }
      : undefined;

    const rawPool = vs.power_pool || vs.powerPool;
    const powerPool = rawPool && typeof rawPool === "object" && typeof rawPool.max === "number"
      ? {
          used: typeof rawPool.used === "number" ? Math.round(rawPool.used) : undefined,
          max: Math.round(rawPool.max),
          rails: rawPool.rails && typeof rawPool.rails === "object" ? rawPool.rails : undefined,
        }
      : undefined;

    packet.vehicle = {
      shipName: String(vs.name || vs.class_name || "UNKNOWN SHIP").toUpperCase(),
      className: vs.class_name ? String(vs.class_name) : undefined,
      manufacturer: vs.manufacturer ? String(vs.manufacturer) : undefined,
      hullPct: pct01(vs.health),
      shields: mapShields(vs.shields),
      masterMode: mm ? mapMasterMode(mm.mode) : undefined,
      masterModeSpooled: mm ? Boolean(mm.spooled) : undefined,
      cruiseOn: mapCruise(fl.settings),
      cruiseAvailable: fl.settings?.ifcs_cruise_mode && typeof fl.settings.ifcs_cruise_mode === "object"
        ? Boolean(fl.settings.ifcs_cruise_mode.enabled)
        : undefined,
      quantum: qtMapped?.ui,
      quantumState: qtMapped?.raw,
      quantumSpoolPct: qt ? pct01(qt.spool_ratio) : undefined,
      quantumCalibrationPct: qt ? pct01(qt.calibration_ratio) : undefined,
      quantumDestination: qt?.destination?.display_name || qt?.destination?.id || undefined,
      quantumEtaSec: typeof qt?.eta_seconds === "number" ? Math.round(qt.eta_seconds) : undefined,
      // v1.2.10: distance left to the planned arrival (only set while travelling).
      quantumRemainingM: typeof qt?.remaining_distance_m === "number" && Number.isFinite(qt.remaining_distance_m)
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
      weaponsSummary,
      signatures,
      powerPool,
      capabilities: {
        powerPips: Boolean(powerPool),
        signatures: Boolean(signatures),
        componentTemps: false,
      },
      annunciators: Object.keys(ann).length > 0 ? ann : undefined,
    };
  }

  const actor = raw.actor;
  if (actor && typeof actor === "object") {
    const vitals = actor.vitals || {};
    const st = actor.state || {};
    const locParts = Array.isArray(st.location?.hierarchy)
      ? st.location.hierarchy.map((x) => x?.display_name || x?.id).filter(Boolean)
      : [];
    const bodyTemp = typeof vitals.body_temperature?.current === "number"
      ? Math.round(vitals.body_temperature.current * 10) / 10
      : undefined;

    const contractInfo = trackContractFrame(st);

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
      contract: contractInfo.title,
      contractTracked: contractInfo.tracked,
      contractObjective: contractInfo.objective,
      contractObjectivesDone: contractInfo.objectivesDone,
      contractObjectivesTotal: contractInfo.objectivesTotal,
      contractEndsAtMs: contractInfo.endsAtMs,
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
      .map((e) => String(e?.type || "").replace(/^GAME_EVENT_TYPE_/, ""))
      .filter(Boolean);
  }

  return packet;
}

// ---------------------------------------------------------------------------
// Orbita v1.2.8: directional commands for toggle buttons.
// The door button used to send the game's v_toggle_all_doors. We now send the
// explicit v_open_all_doors / v_close_all_doors chosen from the latest live
// door state, so one press always moves the doors the opposite way.
// Same for locks, lights, landing gear and VTOL (explicit on/off commands).
// When the state is unknown, fall back to the native toggle.
// ---------------------------------------------------------------------------
const DIRECTIONAL = {
  v_toggle_all_doors: { field: "doorsOpen", whenTrue: "v_close_all_doors", whenFalse: "v_open_all_doors", toggle: "v_toggle_all_doors" },
  v_open_all_doors: { field: "doorsOpen", whenTrue: "v_close_all_doors", whenFalse: "v_open_all_doors", toggle: "v_toggle_all_doors" },
  v_close_all_doors: { field: "doorsOpen", whenTrue: "v_close_all_doors", whenFalse: "v_open_all_doors", toggle: "v_toggle_all_doors" },
  v_toggle_all_doorlocks: { field: "exteriorLocked", whenTrue: "v_unlock_all_doors", whenFalse: "v_lock_all_doors", toggle: "v_toggle_all_doorlocks" },
  v_lights: { field: "lightsOn", whenTrue: "v_lights_off", whenFalse: "v_lights_on", toggle: "v_lights" },
  v_toggle_landing_system: { field: "gearDown", whenTrue: "v_retract_landing_system", whenFalse: "v_deploy_landing_system", toggle: "v_toggle_landing_system" },
  v_vtol_toggle: { field: "vtolOn", whenTrue: "v_vtol_off", whenFalse: "v_vtol_on", toggle: "v_vtol_toggle" },
};

/**
 * Picks the explicit command for a toggle-style action from the latest vehicle state.
 * Explicit open/close requests from the UI are treated as "toggle the doors" too:
 * the UI derives them from a displayed state that may be stale, the bridge uses
 * the freshest telemetry it has.
 */
export function chooseDirectionalAction(actionName, vehicle, liveActions) {
  const rule = DIRECTIONAL[actionName];
  if (!rule) return { action: actionName, fallback: null };
  const state = vehicle ? vehicle[rule.field] : undefined;
  let action;
  if (state === true) action = rule.whenTrue;
  else if (state === false) action = rule.whenFalse;
  else action = rule.toggle;
  if (liveActions && liveActions.size > 0 && !liveActions.has(action)) {
    action = liveActions.has(rule.toggle) || action === rule.toggle ? rule.toggle : action;
  }
  return { action, fallback: action === rule.toggle ? null : rule.toggle };
}

// ---------------------------------------------------------------------------
// Orbita v1.2.8: tracked contract.
// ActorContract.details is sent only once per revision ("keep the last details
// received"), and tracked_contract is only set while the player tracks one.
// ---------------------------------------------------------------------------
// v1.2.10: objective progress of the tracked contract (ContractDetails).
function objectiveFields(d) {
  const out = {};
  const text = d.current_objective && typeof d.current_objective === "object" ? d.current_objective.text : undefined;
  if (typeof text === "string" && text.trim()) out.objective = text.trim();
  const total = Number(d.objectives_total);
  const done = Number(d.objectives_completed);
  if (Number.isFinite(total) && total > 0) {
    out.objectivesTotal = Math.round(total);
    out.objectivesDone = Number.isFinite(done) ? Math.max(0, Math.min(Math.round(total), Math.round(done))) : 0;
  }
  const ends = d.ends_at_unix_ms === undefined || d.ends_at_unix_ms === null ? NaN : Number(d.ends_at_unix_ms);
  if (Number.isFinite(ends) && ends > 0) out.endsAtMs = ends;
  return out;
}

export function createContractTracker() {
  let revision = null;
  let details = null;
  return {
    /** Returns { tracked: boolean, title: string } for an actor.state object. */
    update(actorState) {
      const tc = actorState?.tracked_contract;
      if (!tc || typeof tc !== "object") {
        revision = null;
        details = null;
        return { tracked: false, title: "" };
      }
      const rev = typeof tc.revision === "number" ? tc.revision : null;
      if (tc.details && typeof tc.details === "object") {
        details = tc.details;
        revision = rev;
      } else if (rev !== null && revision !== null && rev !== revision) {
        // New revision whose details have not arrived yet: drop the old title.
        details = null;
        revision = rev;
      }
      const d = details;
      if (!d) return { tracked: true, title: "" };
      const extra = objectiveFields(d);
      const total = Number(d.objectives_total ?? 0);
      const done = Number(d.objectives_completed ?? 0);
      const hasCurrent = Boolean(d.current_objective && (d.current_objective.text || d.current_objective.text === ""));
      // Still tracked by the game, but every visible objective is complete and none is active.
      const finished = total > 0 && done >= total && !d.current_objective;
      void hasCurrent;
      if (finished) return { tracked: false, title: "" };
      return { tracked: true, title: d.title ? String(d.title) : "", ...extra };
    },
  };
}

const defaultContractTracker = createContractTracker();
export function trackContractFrame(actorState) {
  return defaultContractTracker.update(actorState);
}
