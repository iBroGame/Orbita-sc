/**
 * Salvage Control Deck catalog (Orbita v1.2.1).
 * Every entry is an official SC 5.0 TriggerGameAction ID from SC50_ACTION_CATALOG
 * (shared/telemetry50.ts) — no invented commands.
 */
import { SC50_ALLOWED_ACTION_IDS } from "./telemetry50";

export type SalvageDeckGroup = "mode" | "modifiers" | "beams" | "gimbal";

export interface SalvageDeckAction {
  id: string;
  group: SalvageDeckGroup;
  ru: string;
  en: string;
  icon: "mode" | "modLeft" | "modRight" | "modStruct" | "beamPlus" | "beamMinus" | "axis" | "gimbal" | "gimbalReset";
}

export const SALVAGE_DECK_ACTIONS: readonly SalvageDeckAction[] = [
  { id: "v_set_salvage_mode", group: "mode", ru: "Режим сальважа", en: "Salvage mode", icon: "mode" },
  { id: "v_salvage_cycle_modifiers_left", group: "modifiers", ru: "Модификатор левый", en: "Left modifier", icon: "modLeft" },
  { id: "v_salvage_cycle_modifiers_right", group: "modifiers", ru: "Модификатор правый", en: "Right modifier", icon: "modRight" },
  { id: "v_salvage_cycle_modifiers_structural", group: "modifiers", ru: "Структурный модиф.", en: "Structural modifier", icon: "modStruct" },
  { id: "v_salvage_decrease_beam_spacing", group: "beams", ru: "Свести лучи", en: "Beams closer", icon: "beamMinus" },
  { id: "v_salvage_increase_beam_spacing", group: "beams", ru: "Развести лучи", en: "Beams wider", icon: "beamPlus" },
  { id: "v_salvage_toggle_beam_spacing_axis", group: "beams", ru: "Ось разнесения", en: "Spacing axis", icon: "axis" },
  { id: "v_salvage_toggle_gimbal_mode", group: "gimbal", ru: "Режим подвеса", en: "Gimbal mode", icon: "gimbal" },
  { id: "v_salvage_reset_gimbal", group: "gimbal", ru: "Сброс подвеса", en: "Reset gimbal", icon: "gimbalReset" },
] as const;

export const SALVAGE_DECK_GROUPS: readonly SalvageDeckGroup[] = ["mode", "modifiers", "beams", "gimbal"] as const;

/** True when every deck action is in the official SC 5.0 whitelist. */
export function salvageDeckActionsAreOfficial(): boolean {
  return SALVAGE_DECK_ACTIONS.every((a) => SC50_ALLOWED_ACTION_IDS.has(a.id));
}

/** Salvage hull -> ship name used for manufacturer theming. */
export const SALVAGE_SHIP_THEME_NAME: Record<"vulture" | "fortune" | "reclaimer", string> = {
  vulture: "DRAKE VULTURE",
  fortune: "MISC FORTUNE",
  reclaimer: "AEGIS RECLAIMER",
};
