/**
 * Orbita v1.2.10: cockpit alerts, contract objective line and quantum progress.
 * Pure helpers so the rules are unit-testable. All inputs come from SC 5.0
 * telemetry; unknown values never raise an alert.
 */

export type CockpitAlert = "missile" | "fuel" | "door" | null;

export const LOW_FUEL_PCT = 15;
export const DOOR_MOVING_SPEED_MS = 5;

/** annunciators.misl is active for MINOR_* / MAJOR_* states only. */
export function missileWarningActive(misl: string | undefined | null): boolean {
  if (!misl) return false;
  const s = String(misl).toUpperCase();
  return s.includes("MINOR") || s.includes("MAJOR");
}

export interface AlertInput {
  missile?: string | null;
  hydroFuelPct?: number | null;
  qtFuelPct?: number | null;
  doorsOpen?: boolean | null;
  speedMs?: number | null;
}

/** One alert at a time: missile > low fuel > doors open while moving. */
export function pickCockpitAlert(i: AlertInput): CockpitAlert {
  if (missileWarningActive(i.missile)) return "missile";
  const low = (v: number | null | undefined) => typeof v === "number" && Number.isFinite(v) && v <= LOW_FUEL_PCT;
  if (low(i.hydroFuelPct) || low(i.qtFuelPct)) return "fuel";
  if (
    i.doorsOpen === true &&
    typeof i.speedMs === "number" &&
    Number.isFinite(i.speedMs) &&
    Math.abs(i.speedMs) > DOOR_MOVING_SPEED_MS
  ) {
    return "door";
  }
  return null;
}

/** "12.3 km", "456 km", "12.3 Mm", "1.23 Gm". */
export function formatDistance(m: number | null | undefined): string {
  if (typeof m !== "number" || !Number.isFinite(m) || m < 0) return "—";
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  if (km < 100) return `${km.toFixed(1)} km`;
  if (m < 1e6) return `${Math.round(km).toLocaleString("en-US").replace(/,/g, " ")} km`;
  const mm = m / 1e6;
  if (mm < 1000) return `${mm < 100 ? mm.toFixed(1) : Math.round(mm)} Mm`;
  const gm = m / 1e9;
  return `${gm < 100 ? gm.toFixed(2) : Math.round(gm)} Gm`;
}

export function formatEta(sec: number | null | undefined): string {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec < 0) return "—";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return (h > 0 ? `${h}:` : "") + `${mm}:${String(r).padStart(2, "0")}`;
}

/** Quantum block is shown only while aligning/spooling or travelling (not cooldown/idle). */
export function quantumProgressVisible(quantumState: string | undefined | null): boolean {
  const s = String(quantumState ?? "").toUpperCase();
  return s === "ALIGNING" || s === "TRAVELING" || s === "SPOOLING";
}

/** Contract time left from ends_at_unix_ms and the game clock; null when absent or expired. */
export function contractTimeLeftSec(endsAtMs: number | undefined | null, nowMs: number | undefined | null): number | null {
  if (typeof endsAtMs !== "number" || !Number.isFinite(endsAtMs) || endsAtMs <= 0) return null;
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  const left = Math.round((endsAtMs - now) / 1000);
  return left > 0 ? left : null;
}
