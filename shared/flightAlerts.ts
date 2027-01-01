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
  /**
   * Aggregate doors.open_state. SC 5.0 reports ONE state for every door of the
   * ship, interior doors included, so an open cabin door sets it to OPENED.
   * Kept for the "Doors / ramp" tile only; never used for the cockpit alert.
   */
  doorsOpen?: boolean | null;
  /**
   * Exterior doors / airlocks / ramps only. SC 5.0 telemetry has no such field,
   * so this is null/unknown today and the door alert stays off instead of
   * false-alarming on interior doors.
   */
  exteriorDoorsOpen?: boolean | null;
  speedMs?: number | null;
}

/** The door alert condition must hold this long before the banner shows. */
export const DOOR_ALERT_DEBOUNCE_MS = 3000;
/** A drop of the condition shorter than this does not end the open event. */
export const DOOR_ALERT_EVENT_GAP_MS = 2000;

/** Raw (not debounced) door condition: exterior door known open and ship moving. */
export function doorAlertCondition(i: Pick<AlertInput, "exteriorDoorsOpen" | "speedMs">): boolean {
  return (
    i.exteriorDoorsOpen === true &&
    typeof i.speedMs === "number" &&
    Number.isFinite(i.speedMs) &&
    Math.abs(i.speedMs) > DOOR_MOVING_SPEED_MS
  );
}

export interface DoorAlertState {
  /** When the current open event's condition started; null = no event. */
  sinceMs: number | null;
  /** When the condition last dropped while the event is still open. */
  clearedAtMs: number | null;
  /** Luna already announced this open event. */
  announced: boolean;
}

export const EMPTY_DOOR_ALERT: DoorAlertState = { sinceMs: null, clearedAtMs: null, announced: false };

/** Advance the door-alert event with the latest condition sample. */
export function stepDoorAlert(prev: DoorAlertState, condition: boolean, nowMs: number): DoorAlertState {
  if (condition) {
    if (prev.sinceMs !== null) {
      if (prev.clearedAtMs === null) return prev;
      // Short drop inside the same event: keep start time and announced flag.
      if (nowMs - prev.clearedAtMs < DOOR_ALERT_EVENT_GAP_MS) {
        return { sinceMs: prev.sinceMs, clearedAtMs: null, announced: prev.announced };
      }
    }
    return { sinceMs: nowMs, clearedAtMs: null, announced: false };
  }
  if (prev.sinceMs === null) return prev === EMPTY_DOOR_ALERT ? prev : EMPTY_DOOR_ALERT;
  const clearedAt = prev.clearedAtMs ?? nowMs;
  if (nowMs - clearedAt >= DOOR_ALERT_EVENT_GAP_MS) return EMPTY_DOOR_ALERT;
  return { sinceMs: prev.sinceMs, clearedAtMs: clearedAt, announced: prev.announced };
}

/** Banner visible only while the condition holds and has held >= DOOR_ALERT_DEBOUNCE_MS. */
export function doorAlertVisible(s: DoorAlertState, condition: boolean, nowMs: number): boolean {
  if (!condition || s.sinceMs === null || s.clearedAtMs !== null) return false;
  return nowMs - s.sinceMs >= DOOR_ALERT_DEBOUNCE_MS;
}

/** Say-once: true only the first time the debounced alert is visible in an open event. */
export function takeDoorAnnouncement(s: DoorAlertState, visible: boolean): { state: DoorAlertState; announce: boolean } {
  if (!visible || s.announced) return { state: s, announce: false };
  return { state: { ...s, announced: true }, announce: true };
}

/**
 * One alert at a time: missile > low fuel > exterior door open while moving.
 * doorAlertReady = debounced door alert from stepDoorAlert/doorAlertVisible.
 * The aggregate doorsOpen is deliberately ignored (it counts interior doors).
 */
export function pickCockpitAlert(i: AlertInput, doorAlertReady = false): CockpitAlert {
  if (missileWarningActive(i.missile)) return "missile";
  const low = (v: number | null | undefined) => typeof v === "number" && Number.isFinite(v) && v <= LOW_FUEL_PCT;
  if (low(i.hydroFuelPct) || low(i.qtFuelPct)) return "fuel";
  if (doorAlertReady && doorAlertCondition(i)) {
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
