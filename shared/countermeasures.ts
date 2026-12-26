/**
 * Orbita v1.2.9: countermeasure counters (DECOY / NOISE).
 *
 * The SC 5.0 Telemetry API reports only the remaining charges per pod
 * (weapons.countermeasures[].amount); there is no capacity field. The bridge now
 * sums all pods of one type. The maximum shown by the app is the highest total
 * seen since the current ship appeared (a freshly seen ship is normally full),
 * so a full ship reads 50/50 and drops to 46/50 after firing. The peak resets
 * when the ship (className / shipName) changes. Current can never exceed max.
 */

export interface CmPeakState {
  /** Ship the peaks belong to (className or shipName). */
  shipKey: string | null;
  decoy: number | null;
  noise: number | null;
  decoyPeak: number | null;
  noisePeak: number | null;
}

export const EMPTY_CM_PEAK: CmPeakState = {
  shipKey: null,
  decoy: null,
  noise: null,
  decoyPeak: null,
  noisePeak: null,
};

/** Warn when the remaining charges are at or below this share of the observed max. */
export const CM_WARN_RATIO = 0.25;

export const CM_DASH = "—";

function clean(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.round(n));
}

export function applyCmSample(
  prev: CmPeakState,
  sample: { shipKey?: string | null; decoy?: number; noise?: number },
): CmPeakState {
  const key = sample.shipKey ? String(sample.shipKey) : prev.shipKey;
  let next: CmPeakState = { ...prev };
  if (key && prev.shipKey && key !== prev.shipKey) {
    next = { ...EMPTY_CM_PEAK, shipKey: key };
  } else if (key && !prev.shipKey) {
    next.shipKey = key;
  }
  const d = clean(sample.decoy);
  if (d !== null) {
    next.decoy = d;
    next.decoyPeak = Math.max(next.decoyPeak ?? 0, d);
  }
  const n = clean(sample.noise);
  if (n !== null) {
    next.noise = n;
    next.noisePeak = Math.max(next.noisePeak ?? 0, n);
  }
  return next;
}

export interface CmDisplay {
  text: string;
  warn: boolean;
  current: number | null;
  max: number | null;
}

/** current/max where max = max(observed peak, current). "—" when current is unknown. */
export function cmDisplay(current: number | null | undefined, peak: number | null | undefined): CmDisplay {
  const c = clean(current);
  if (c === null) return { text: CM_DASH, warn: false, current: null, max: null };
  const p = clean(peak);
  const max = Math.max(p ?? 0, c);
  const warn = max > 0 && c <= max * CM_WARN_RATIO;
  return { text: `${c}/${max}`, warn, current: c, max };
}

/** Demo mode: fixed demo capacity, current clamped so it never exceeds max. */
export function demoCmDisplay(current: number, max: number): CmDisplay {
  const m = Math.max(0, Math.round(Number.isFinite(max) ? max : 0));
  const c = Math.min(m, Math.max(0, Math.round(Number.isFinite(current) ? current : 0)));
  const warn = m > 0 && c <= m * CM_WARN_RATIO;
  return { text: `${c}/${m}`, warn, current: c, max: m };
}
