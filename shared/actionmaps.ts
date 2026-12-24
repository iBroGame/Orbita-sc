export type OrbitaCommandId =
  | "v_toggle_landing_gear"
  | "v_toggle_vtol"
  | "v_power_toggle"
  | "v_engines_toggle"
  | "v_master_mode_cycle"
  | "v_quantum_engage"
  | "v_lights_toggle"
  | "v_doors_open_all"
  | "v_doors_close_all"
  | "v_doors_lock_toggle"
  | "v_atc_request"
  | "pc_mobiglas"
  | "v_radar_ping_hold"
  | "v_shield_focus_fwd"
  | "v_shield_focus_aft"
  | "v_shield_reset"
  | "v_shield_focus_left"
  | "v_shield_focus_right"
  | "v_self_destruct"
  | "v_eject"
  | "v_mining_toggle"
  | "v_salvage_mode_toggle"
  | "v_salvage_beam_spacing"
  | "v_salvage_gimbal_toggle"
  | "v_salvage_fracture";

export interface ResolvedBinding {
  command: OrbitaCommandId;
  actionmap: string;
  scAction: string;
  key: string;
  rawInput: string;
  source: "default" | "custom";
}

export interface ActionMapsParseResult {
  profileName: string;
  bindings: Record<OrbitaCommandId, ResolvedBinding>;
  customCount: number;
  totalRebindsFound: number;
  unmappedCustom: Array<{ actionmap: string; action: string; key: string; rawInput: string }>;
}

export const SC_CHANNELS = ["LIVE", "PTU", "EPTU", "HOTFIX"] as const;

export function buildActionMapsPaths(
  installRoot = "C:\\Program Files\\Roberts Space Industries\\StarCitizen",
): string[] {
  const cleanRoot = installRoot.replace(/[\\/]+$/, "");
  const sep = cleanRoot.includes("\\") ? "\\" : "/";
  return SC_CHANNELS.map((ch) =>
    [cleanRoot, ch, "USER", "Client", "0", "Profiles", "default", "actionmaps.xml"].join(sep),
  );
}

export const STANDARD_ACTIONMAPS_PATHS: readonly string[] = [
  ...buildActionMapsPaths("C:\\Program Files\\Roberts Space Industries\\StarCitizen"),
  ...buildActionMapsPaths("D:\\Program Files\\Roberts Space Industries\\StarCitizen"),
  ...buildActionMapsPaths("D:\\StarCitizen"),
];

export const SC_DEFAULT_BINDINGS: Record<
  OrbitaCommandId,
  { actionmap: string; scAction: string; key: string; rawInput: string }
> = {
  v_toggle_landing_gear: { actionmap: "spaceship_general", scAction: "v_toggle_landing_system", key: "N", rawInput: "kb1_n" },
  v_toggle_vtol: { actionmap: "spaceship_movement", scAction: "v_ifcs_toggle_vtol", key: "K", rawInput: "kb1_k" },
  v_power_toggle: { actionmap: "spaceship_power", scAction: "v_power_toggle", key: "U", rawInput: "kb1_u" },
  v_engines_toggle: { actionmap: "spaceship_power", scAction: "v_power_toggle_thrusters", key: "I", rawInput: "kb1_i" },
  v_master_mode_cycle: { actionmap: "spaceship_movement", scAction: "v_master_mode_cycle", key: "B", rawInput: "kb1_b" },
  v_quantum_engage: { actionmap: "spaceship_quantum", scAction: "v_toggle_qdrive_engagement", key: "LMB", rawInput: "mouse1" },
  v_lights_toggle: { actionmap: "spaceship_general", scAction: "v_lights", key: "L", rawInput: "kb1_l" },
  v_doors_open_all: { actionmap: "spaceship_general", scAction: "v_open_all_doors", key: "RAlt+O", rawInput: "kb1_ralt+o" },
  v_doors_close_all: { actionmap: "spaceship_general", scAction: "v_close_all_doors", key: "RAlt+C", rawInput: "kb1_ralt+c" },
  v_doors_lock_toggle: { actionmap: "spaceship_general", scAction: "v_lock_all_doors", key: "RAlt+L", rawInput: "kb1_ralt+l" },
  v_atc_request: { actionmap: "spaceship_general", scAction: "v_atc_request", key: "LAlt+N", rawInput: "kb1_lalt+n" },
  pc_mobiglas: { actionmap: "player", scAction: "mobiglas", key: "F1", rawInput: "kb1_f1" },
  v_radar_ping_hold: { actionmap: "spaceship_radar", scAction: "v_invoke_ping", key: "Tab", rawInput: "kb1_tab" },
  v_shield_focus_fwd: { actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_forward", key: "Num8", rawInput: "kb1_np_8" },
  v_shield_focus_aft: { actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_back", key: "Num2", rawInput: "kb1_np_2" },
  v_shield_reset: { actionmap: "spaceship_defensive", scAction: "v_shield_reset_level", key: "Num5", rawInput: "kb1_np_5" },
  v_shield_focus_left: { actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_left", key: "Num4", rawInput: "kb1_np_4" },
  v_shield_focus_right: { actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_right", key: "Num6", rawInput: "kb1_np_6" },
  v_self_destruct: { actionmap: "spaceship_general", scAction: "v_self_destruct", key: "BackSpace", rawInput: "kb1_backspace" },
  v_eject: { actionmap: "spaceship_general", scAction: "v_eject", key: "Y", rawInput: "kb1_y" },
  v_mining_toggle: { actionmap: "spaceship_mining", scAction: "v_toggle_mining_mode", key: "M", rawInput: "kb1_m" },
  v_salvage_mode_toggle: { actionmap: "spaceship_salvage", scAction: "v_salvage_cycle_modifiers_all", key: "LAlt+W", rawInput: "kb1_lalt+w" },
  v_salvage_beam_spacing: { actionmap: "spaceship_salvage", scAction: "v_salvage_beam_spacing_abs", key: "LAlt+A", rawInput: "kb1_lalt+a" },
  v_salvage_gimbal_toggle: { actionmap: "spaceship_salvage", scAction: "v_salvage_toggle_gimbal_mode", key: "G", rawInput: "kb1_g" },
  v_salvage_fracture: { actionmap: "spaceship_salvage", scAction: "v_salvage_toggle_fire_fracture", key: "LAlt+W", rawInput: "kb1_lalt+w" },
};

const SC_ACTION_ALIASES: Record<string, OrbitaCommandId> = {
  // Landing gear & VTOL
  v_toggle_landing_system: "v_toggle_landing_gear",
  v_toggle_landing_gear: "v_toggle_landing_gear",
  v_ifcs_toggle_vtol: "v_toggle_vtol",
  v_toggle_vtol: "v_toggle_vtol",
  // Power & Engines
  v_power_toggle: "v_power_toggle",
  v_flightready: "v_power_toggle",
  v_power_toggle_thrusters: "v_engines_toggle",
  v_engines_toggle: "v_engines_toggle",
  // Master modes & Quantum
  v_master_mode_cycle: "v_master_mode_cycle",
  v_master_mode_cycle_long: "v_master_mode_cycle",
  v_toggle_qdrive_engagement: "v_quantum_engage",
  v_quantum_engage: "v_quantum_engage",
  // Lights & Doors
  v_lights: "v_lights_toggle",
  v_lights_toggle: "v_lights_toggle",
  v_toggle_cabin_lights: "v_lights_toggle",
  v_open_all_doors: "v_doors_open_all",
  v_doors_open_all: "v_doors_open_all",
  v_close_all_doors: "v_doors_close_all",
  v_doors_close_all: "v_doors_close_all",
  v_lock_all_doors: "v_doors_lock_toggle",
  v_doors_lock_toggle: "v_doors_lock_toggle",
  // ATC, mobiGlas, Radar
  v_atc_request: "v_atc_request",
  v_atc_loading_area_request: "v_atc_request",
  mobiglas: "pc_mobiglas",
  pc_mobiglas: "pc_mobiglas",
  v_invoke_ping: "v_radar_ping_hold",
  v_radar_ping_hold: "v_radar_ping_hold",
  // Shields
  v_shield_raise_level_forward: "v_shield_focus_fwd",
  v_shield_focus_fwd: "v_shield_focus_fwd",
  v_shield_raise_level_back: "v_shield_focus_aft",
  v_shield_focus_aft: "v_shield_focus_aft",
  v_shield_reset_level: "v_shield_reset",
  v_shield_reset: "v_shield_reset",
  v_shield_raise_level_left: "v_shield_focus_left",
  v_shield_focus_left: "v_shield_focus_left",
  v_shield_raise_level_right: "v_shield_focus_right",
  v_shield_focus_right: "v_shield_focus_right",
  // Hazard
  v_self_destruct: "v_self_destruct",
  v_eject: "v_eject",
  // Mining & Salvage
  v_toggle_mining_mode: "v_mining_toggle",
  v_mining_toggle: "v_mining_toggle",
  v_salvage_cycle_modifiers_all: "v_salvage_mode_toggle",
  v_salvage_mode_toggle: "v_salvage_mode_toggle",
  v_salvage_beam_spacing_abs: "v_salvage_beam_spacing",
  v_salvage_beam_spacing: "v_salvage_beam_spacing",
  v_salvage_toggle_gimbal_mode: "v_salvage_gimbal_toggle",
  v_salvage_gimbal_toggle: "v_salvage_gimbal_toggle",
  v_salvage_toggle_fire_fracture: "v_salvage_fracture",
  v_salvage_fracture: "v_salvage_fracture",
};

const KEY_TOKEN_MAP: Record<string, string> = {
  lalt: "LAlt",
  ralt: "RAlt",
  lctrl: "LCtrl",
  rctrl: "RCtrl",
  lshift: "LShift",
  rshift: "RShift",
  tab: "Tab",
  space: "Space",
  backspace: "BackSpace",
  enter: "Enter",
  escape: "Esc",
  insert: "Ins",
  delete: "Del",
  home: "Home",
  end: "End",
  pgup: "PgUp",
  pgdn: "PgDn",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  mouse1: "LMB",
  mouse2: "RMB",
  mouse3: "MMB",
  mouse4: "M4",
  mouse5: "M5",
  mwheel_up: "WheelUp",
  mwheel_down: "WheelDn",
};

export function formatScKeybind(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  // Unbound entries in Star Citizen actionmaps.xml look like "kb1_ " or "js1_ "
  if (/^(kb|js|gp|mo)\d+_\s*$/i.test(trimmed)) return null;

  const stripped = trimmed.replace(/^kb\d+_/i, "");
  if (!stripped.trim()) return null;

  // Handle joystick / gamepad pass-through cleanly
  if (/^(js|gp)\d+_/i.test(stripped)) {
    return stripped.toUpperCase();
  }

  const parts = stripped
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  return parts
    .map((part) => {
      const lower = part.toLowerCase();
      if (KEY_TOKEN_MAP[lower]) return KEY_TOKEN_MAP[lower];
      if (lower.startsWith("np_")) return "Num" + lower.slice(3).toUpperCase();
      if (/^f\d{1,2}$/.test(lower)) return lower.toUpperCase();
      if (lower.length === 1) return lower.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("+");
}

function readAttr(tagAttrs: string, attrName: string): string {
  const rx = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = tagAttrs.match(rx);
  return (m?.[1] ?? m?.[2] ?? "").trim();
}

export function createDefaultBindings(): Record<OrbitaCommandId, ResolvedBinding> {
  const out = {} as Record<OrbitaCommandId, ResolvedBinding>;
  for (const [cmd, def] of Object.entries(SC_DEFAULT_BINDINGS) as Array<
    [OrbitaCommandId, (typeof SC_DEFAULT_BINDINGS)[OrbitaCommandId]]
  >) {
    out[cmd] = {
      command: cmd,
      actionmap: def.actionmap,
      scAction: def.scAction,
      key: def.key,
      rawInput: def.rawInput,
      source: "default",
    };
  }
  return out;
}

export function parseActionMapsXml(xml: string): ActionMapsParseResult {
  const bindings = createDefaultBindings();
  const profileMatch = xml.match(/<ActionMaps\b([^>]*)>/i);
  const profileName = (profileMatch ? readAttr(profileMatch[1], "profileName") : "") || "default";

  let customCount = 0;
  let totalRebindsFound = 0;
  const unmappedCustom: ActionMapsParseResult["unmappedCustom"] = [];
  const overridden = new Set<OrbitaCommandId>();

  const mapRx = /<actionmap\b([^>]*)>([\s\S]*?)<\/actionmap>/gi;
  let mapMatch: RegExpExecArray | null;
  while ((mapMatch = mapRx.exec(xml)) !== null) {
    const mapName = readAttr(mapMatch[1], "name");
    const mapBody = mapMatch[2];

    const actionRx = /<action\b([^>]*)>([\s\S]*?)<\/action>/gi;
    let actMatch: RegExpExecArray | null;
    while ((actMatch = actionRx.exec(mapBody)) !== null) {
      const actionName = readAttr(actMatch[1], "name");
      const actBody = actMatch[2];

      const rebindRx = /<rebind\b([^>]*?)\/?\s*>/gi;
      let rbMatch: RegExpExecArray | null;
      while ((rbMatch = rebindRx.exec(actBody)) !== null) {
        const rawInput = readAttr(rbMatch[1], "input");
        const formatted = formatScKeybind(rawInput);
        if (!formatted) continue;

        totalRebindsFound += 1;
        const targetCmd = SC_ACTION_ALIASES[actionName];
        if (targetCmd) {
          // Prefer keyboard bindings over joystick if both exist
          const isKb = /^kb\d+_/i.test(rawInput);
          if (!overridden.has(targetCmd) || isKb) {
            bindings[targetCmd] = {
              command: targetCmd,
              actionmap: mapName || bindings[targetCmd].actionmap,
              scAction: actionName,
              key: formatted,
              rawInput,
              source: "custom",
            };
            if (!overridden.has(targetCmd)) {
              overridden.add(targetCmd);
              customCount += 1;
            }
          }
        } else {
          unmappedCustom.push({
            actionmap: mapName,
            action: actionName,
            key: formatted,
            rawInput,
          });
        }
      }
    }
  }

  return {
    profileName,
    bindings,
    customCount,
    totalRebindsFound,
    unmappedCustom,
  };
}
