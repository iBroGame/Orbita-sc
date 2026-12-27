import { normalizeTelemetryFrame, SC50_ALLOWED_ACTION_IDS, SC50_HOLDABLE_ACTION_IDS } from "./telemetry-normalizer.mjs";

/**
 * Built-in Star Citizen Alpha 5.0 Telemetry simulator for --demo mode and automated testing.
 * Emits authentic TelemetryStreamResponse-shaped frames and handles TriggerGameAction calls.
 */
export class Sc50DemoSimulator {
  constructor() {
    this.seq = 0;
    this.demoEndsAt = Date.now() + 25 * 60 * 1000;
    this.state = {
      shipName: "Anvil F7A Hornet Mk II",
      className: "ANVL_Hornet_F7A_Mk2",
      manufacturer: "Anvil Aerospace",
      health: 0.96,
      shields: [0.92, 0.98, 0.86, 0.90],
      masterMode: "VEHICLE_MASTER_MODE_SCM",
      cruiseOn: false,
      lagPips: false,
      staggeredFire: false,
      remoteTurret: 0,
      quantumState: "QUANTUM_TRAVEL_STATE_IDLE",
      qtSpool: 0.0,
      qtRemaining: 0,
      missileWarn: false,
      speed: 184,
      hydroFuel: 0.84,
      qtFuel: 0.76,
      boostReserves: 0.91,
      doorsOpen: false,
      doorsLocked: true,
      lightsOn: true,
      gearDown: false,
      vtolOn: false,
      power: {
        powerplants: true,
        engines: true,
        weapons: true,
        coolers: true,
        life_support: true,
        gravity_generators: true,
        sensors: true,
        shield_generators: true,
        shield_emitters: true,
      },
      decoy: 32,
      noise: 6,
      uec: 2485600,
      crimeStat: 0,
      hp: 98,
      o2: 99,
      hunger: 78,
      thirst: 83,
    };
  }

  listActions() {
    return [...SC50_ALLOWED_ACTION_IDS].map((action_name) => ({
      action_name,
      category: action_name.startsWith("v_mining") ? "mining" : action_name.startsWith("v_salvage") ? "salvage" : "vehicle",
      holdable: SC50_HOLDABLE_ACTION_IDS.has(action_name),
    }));
  }

  triggerAction(actionName, holdMs) {
    const s = this.state;
    switch (actionName) {
      case "v_toggle_landing_system":
        s.gearDown = !s.gearDown;
        break;
      case "v_deploy_landing_system":
        s.gearDown = true;
        break;
      case "v_retract_landing_system":
        s.gearDown = false;
        break;
      case "v_vtol_toggle":
        s.vtolOn = !s.vtolOn;
        break;
      case "v_vtol_on":
        s.vtolOn = true;
        break;
      case "v_vtol_off":
        s.vtolOn = false;
        break;
      case "v_lights":
        s.lightsOn = !s.lightsOn;
        break;
      case "v_lights_on":
        s.lightsOn = true;
        break;
      case "v_lights_off":
        s.lightsOn = false;
        break;
      case "v_toggle_all_doors":
        s.doorsOpen = !s.doorsOpen;
        if (s.doorsOpen) s.doorsLocked = false;
        break;
      case "v_toggle_all_doorlocks":
        s.doorsLocked = !s.doorsLocked;
        break;
      case "v_open_all_doors":
        s.doorsOpen = true;
        s.doorsLocked = false;
        break;
      case "v_close_all_doors":
        s.doorsOpen = false;
        break;
      case "v_lock_all_doors":
        s.doorsLocked = true;
        break;
      case "v_unlock_all_doors":
        s.doorsLocked = false;
        break;
      case "v_power_toggle":
        s.power.powerplants = !s.power.powerplants;
        if (!s.power.powerplants) {
          s.power.engines = false;
          s.power.weapons = false;
          s.power.shield_generators = false;
          s.lightsOn = false;
          s.speed = 0;
        } else {
          s.power.engines = true;
          s.power.shield_generators = true;
        }
        break;
      case "v_power_toggle_thrusters":
        s.power.engines = !s.power.engines;
        s.speed = s.power.engines ? (s.masterMode === "VEHICLE_MASTER_MODE_NAVIGATION" ? 960 : 184) : 0;
        break;
      case "v_power_toggle_weapons":
        s.power.weapons = !s.power.weapons;
        break;
      case "v_power_toggle_shields":
        s.power.shield_generators = !s.power.shield_generators;
        s.power.shield_emitters = s.power.shield_generators;
        break;
      case "v_enter_remote_turret_1":
        s.remoteTurret = 1;
        break;
      case "v_enter_remote_turret_2":
        s.remoteTurret = 2;
        break;
      case "v_enter_remote_turret_3":
        s.remoteTurret = 3;
        break;
      case "turret_remote_exit":
        s.remoteTurret = 0;
        break;
      case "v_weapon_pip_toggle_lead_lag":
        s.lagPips = !s.lagPips;
        break;
      case "v_weapon_pip_set_lag":
        s.lagPips = true;
        break;
      case "v_weapon_pip_set_lead":
        s.lagPips = false;
        break;
      case "v_weapon_staggered_fire_toggle":
        s.staggeredFire = !s.staggeredFire;
        break;
      case "v_weapon_staggered_fire_on":
        s.staggeredFire = true;
        break;
      case "v_weapon_staggered_fire_off":
        s.staggeredFire = false;
        break;
      case "v_ifcs_throttle_swap_mode":
        s.cruiseOn = !s.cruiseOn;
        break;
      case "v_ifcs_throttle_set_sticky":
        s.cruiseOn = true;
        break;
      case "v_ifcs_throttle_set_normal":
        s.cruiseOn = false;
        break;
      case "v_set_mining_mode":
        s.operatorScanMining = "ACTOR_OPERATOR_MODE_MINING";
        break;
      case "v_set_scan_mode":
        s.operatorScanMining = "ACTOR_OPERATOR_MODE_SCANNING";
        break;
      case "v_set_quantum_mode":
        s.operatorMode = "QUANTUM";
        break;
      case "v_master_mode_set_nav":
        s.masterMode = "VEHICLE_MASTER_MODE_NAVIGATION";
        s.speed = s.power.engines ? 960 : 0;
        break;
      case "v_master_mode_set_scm":
        s.masterMode = "VEHICLE_MASTER_MODE_SCM";
        s.quantumState = "QUANTUM_TRAVEL_STATE_IDLE";
        s.qtSpool = 0;
        s.speed = s.power.engines ? 184 : 0;
        break;
      case "v_master_mode_cycle":
        return this.triggerAction(
          s.masterMode === "VEHICLE_MASTER_MODE_SCM" ? "v_master_mode_set_nav" : "v_master_mode_set_scm",
          holdMs,
        );
      case "v_toggle_qdrive_engagement":
        if (s.quantumState === "QUANTUM_TRAVEL_STATE_IDLE") {
          s.masterMode = "VEHICLE_MASTER_MODE_NAVIGATION";
          s.quantumState = "QUANTUM_TRAVEL_STATE_ALIGNING";
          s.qtSpool = 0.65;
        } else if (s.quantumState === "QUANTUM_TRAVEL_STATE_ALIGNING") {
          s.quantumState = "QUANTUM_TRAVEL_STATE_TRAVELING";
          s.qtSpool = 1.0;
        } else {
          s.quantumState = "QUANTUM_TRAVEL_STATE_IDLE";
          s.qtSpool = 0;
        }
        break;
      default:
        break;
    }
    return { status: "TRIGGER_GAME_ACTION_STATUS_OK", message: `demo:${actionName}${holdMs ? `(${holdMs}ms)` : ""}` };
  }

  /** v1.2.10 demo only: periodic quantum trip (align -> travel -> idle) and short missile warnings. */
  demoSequence(s) {
    const cycle = this.seq % 600; // 60 s at 10 Hz
    if (cycle === 200) {
      s.quantumState = "QUANTUM_TRAVEL_STATE_ALIGNING";
      s.qtSpool = 0.2;
      s.qtCal = 0;
    } else if (cycle > 200 && cycle < 260 && s.quantumState === "QUANTUM_TRAVEL_STATE_ALIGNING") {
      s.qtSpool = Math.min(1, 0.2 + (cycle - 200) / 75);
      s.qtCal = Math.min(1, (cycle - 200) / 60);
    } else if (cycle === 260) {
      s.quantumState = "QUANTUM_TRAVEL_STATE_TRAVELING";
      s.qtSpool = 1;
      s.qtCal = 1;
      s.qtRemaining = 32.4e9;
    } else if (cycle > 260 && cycle < 380 && s.quantumState === "QUANTUM_TRAVEL_STATE_TRAVELING") {
      s.qtRemaining = Math.max(0, 32.4e9 * (1 - (cycle - 260) / 120));
    } else if (cycle === 380) {
      s.quantumState = "QUANTUM_TRAVEL_STATE_IDLE";
      s.qtSpool = 0;
      s.qtCal = 0;
      s.qtRemaining = 0;
    }
    s.missileWarn = (cycle >= 60 && cycle < 100) || (cycle >= 450 && cycle < 490);
  }

  nextFrame() {
    this.seq += 1;
    const s = this.state;
    const t = this.seq * 0.15;
    this.demoSequence(s);

    // Gentle realistic shield recharge & speed drift
    if (s.power.powerplants && s.power.shield_generators) {
      s.shields = s.shields.map((f) => Math.min(1.0, f + 0.002));
    }
    const targetSpeed = !s.power.engines
      ? 0
      : s.masterMode === "VEHICLE_MASTER_MODE_NAVIGATION"
        ? 960 + Math.sin(t) * 14
        : 184 + Math.sin(t) * 6;
    s.speed = s.speed + (targetSpeed - s.speed) * 0.25;

    const raw = {
      header: { sequence: this.seq, game_time_unix_ms: Date.now() },
      game: {
        state: "GAME_STATE_IN_GAME",
        menu_open: false,
        game_mode: "SC_Default",
        debug: {
          fps: 74 + Math.sin(t * 0.7) * 5,
          server: { fps: 28.6 + Math.cos(t * 0.5) * 0.8 },
          network: { ping_ms: 36 + Math.sin(t * 0.3) * 3 },
          shard_name: "eu-w1-demo",
        },
      },
      actor: {
        vitals: {
          health: { current: s.hp, max: 100 },
          oxygen: { current: s.o2, max: 100 },
          hunger: { current: s.hunger, max: 100 },
          thirst: { current: s.thirst, max: 100 },
          body_temperature: { current: 36.8, max: 42 },
          heart_rate: 72 + Math.sin(t * 0.5) * 4,
        },
        state: {
          locomotion: "ACTOR_LOCOMOTION_STATE_SEATED",
          crew_role: "ACTOR_CREW_ROLE_PILOT",
          seat_name: "Pilot",
          uec_balance: s.uec,
          operator_mode: s.remoteTurret
            ? "ACTOR_OPERATOR_MODE_TURRET"
            : s.operatorScanMining
              ? s.operatorScanMining
            : s.masterMode === "VEHICLE_MASTER_MODE_NAVIGATION"
              ? "ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION"
              : "ACTOR_OPERATOR_MODE_FLIGHT",
          location: {
            hierarchy: [
              { id: "stanton", display_name: "Stanton" },
              { id: "crusader", display_name: "Crusader" },
              { id: "yela", display_name: "Yela Orbit" },
            ],
            armistice_zone: false,
          },
          tracked_contract: {
            revision: 1,
            details: {
              title: "VHRT Group Bounty — Yela Belt",
              current_objective: { text: "Destroy hostile targets" },
              objectives_completed: 1,
              objectives_total: 3,
              ends_at_unix_ms: this.demoEndsAt,
            },
          },
          crime_stat: s.crimeStat,
          player_name: "OrbitaPilot",
        },
      },
      vehicle: {
        state: {
          name: s.shipName,
          class_name: s.className,
          manufacturer: s.manufacturer,
          type: "VEHICLE_TYPE_SPACESHIP",
          lights_enabled: s.lightsOn,
          health: s.health,
          doors: {
            open_state: s.doorsOpen ? "DOOR_OPEN_STATE_OPENED" : "DOOR_OPEN_STATE_CLOSED",
            lock_state: s.doorsLocked ? "DOOR_LOCK_STATE_LOCKED" : "DOOR_LOCK_STATE_UNLOCKED",
          },
          power: s.power,
          shields: {
            level: s.shields.reduce((a, b) => a + b, 0) / s.shields.length,
            faces: s.shields,
          },
          master_mode: {
            mode: s.masterMode,
            spooled: true,
          },
          quantum_travel: {
            state: s.quantumState,
            spool_ratio: s.qtSpool,
            calibration_ratio: typeof s.qtCal === "number" ? s.qtCal : s.qtSpool,
            destination: { id: "seraphim", display_name: "Seraphim Station" },
            eta_seconds: s.quantumState === "QUANTUM_TRAVEL_STATE_TRAVELING" ? Math.max(0, Math.round(s.qtRemaining / 2.0e8)) : undefined,
            remaining_distance_m: s.quantumState === "QUANTUM_TRAVEL_STATE_TRAVELING" ? Math.round(s.qtRemaining) : undefined,
          },
          annunciators: s.missileWarn ? { misl: "ANNUNCIATOR_STATE_MAJOR_FLASHING" } : undefined,
          flight: {
            settings: {
              ifcs_cruise_mode: { enabled: true, active: Boolean(s.cruiseOn) },
            },
            state: {
              is_landed: false,
              gear: s.gearDown ? "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" : "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
              vtol: s.vtolOn ? "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" : "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
            },
            instruments: {
              speed: s.speed,
              hydrogen_fuel: s.hydroFuel,
              quantum_fuel: s.qtFuel,
              boost: { engaged: false, output: 0, reserves: s.boostReserves, critical: false },
              altitude: 14200,
              radar_altitude: 14200,
              heading: 128,
            },
          },
        },
      },
      weapons: {
        settings: {
          staggered_fire: Boolean(s.staggeredFire),
          use_lag_pips: Boolean(s.lagPips),
        },
        countermeasures: [
          { type: "COUNTERMEASURE_TYPE_DECOY", amount: s.decoy },
          { type: "COUNTERMEASURE_TYPE_NOISE", amount: s.noise },
        ],
      },
    };

    return normalizeTelemetryFrame(raw, "demo");
  }
}
