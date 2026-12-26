/**
 * Orbita v1.2.9: live-mode view rules.
 *
 * In live (bridge, non-demo) mode the cockpit shows only values that arrived in
 * SC 5.0 telemetry. Anything not received yet (or not provided by the API) is
 * shown as "—" instead of the demo defaults from INITIAL_MFD_SHIP / INITIAL_ACTOR.
 */
export const LIVE_DASH = "—";

export type LiveSeen = Record<string, true>;

/** Keys tracked as "received from live telemetry". */
export const LIVE_FIELD_KEYS = [
  "shipName",
  "hullPct",
  "shields",
  "masterMode",
  "cruiseOn",
  "quantum",
  "speedMs",
  "hydroFuelPct",
  "qtFuelPct",
  "doorsOpen",
  "exteriorLocked",
  "lightsOn",
  "powerOn",
  "gearDown",
  "vtolOn",
  "hp",
  "water",
  "food",
  "balance",
  "crimeStat",
  "location",
  "contract",
  "clientFps",
  "serverFps",
  "pingMs",
] as const;

/** Demo values that must never be visible in live mode before telemetry arrives. */
export const DEMO_PLACEHOLDER_VALUES = [
  "ANVIL F7A HORNET MK II",
  "2 485 600",
  "2485600",
  "135 000",
  "Stanton · Crusader · Yela Orbit",
  "VHRT Group Bounty",
  "eu-w1-042",
] as const;

export function markSeen(prev: LiveSeen, keys: Array<string | false | null | undefined>): LiveSeen {
  let changed = false;
  const next: LiveSeen = { ...prev };
  for (const k of keys) {
    if (k && !next[k]) {
      next[k] = true;
      changed = true;
    }
  }
  return changed ? next : prev;
}

/** True when the value may be displayed: demo mode always, live mode only once seen. */
export function liveKnown(live: boolean, seen: LiveSeen, key: string): boolean {
  return !live || Boolean(seen[key]);
}

export function showNum(live: boolean, seen: LiveSeen, key: string, value: number | string, suffix = ""): string {
  return liveKnown(live, seen, key) ? `${value}${suffix}` : LIVE_DASH;
}

export function showText(live: boolean, seen: LiveSeen, key: string, value: string): string {
  return liveKnown(live, seen, key) ? value : LIVE_DASH;
}

export function showBool(live: boolean, seen: LiveSeen, key: string, value: boolean, yes: string, no: string): string {
  return liveKnown(live, seen, key) ? (value ? yes : no) : LIVE_DASH;
}
