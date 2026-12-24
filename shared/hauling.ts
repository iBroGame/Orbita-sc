export type HaulingStatus = "pending" | "loaded" | "delivered";

export interface HaulingContract {
  id: string;
  commodity: string;
  scu: number;
  pickup: string;
  dropoff: string;
  status: HaulingStatus;
  createdAt: number;
}

export interface HaulingSummary {
  totalScu: number;
  loadedScu: number;
  deliveredScu: number;
  remainingScu: number;
  pendingCount: number;
  loadedCount: number;
  deliveredCount: number;
  progressPct: number;
}

export interface NewHaulingInput {
  commodity: string;
  scu: number;
  pickup: string;
  dropoff: string;
}

export const HAULING_STORAGE_KEY = "orbita.hauling.v1";

export const SAMPLE_HAULING_CONTRACTS: readonly HaulingContract[] = [
  {
    id: "haul-sample-1",
    commodity: "Processed Food",
    scu: 24,
    pickup: "Seraphim Station",
    dropoff: "Orison · August Dunlow",
    status: "loaded",
    createdAt: 1,
  },
  {
    id: "haul-sample-2",
    commodity: "Titanium",
    scu: 16,
    pickup: "Baijini Point",
    dropoff: "Area18 · Riker Memorial",
    status: "pending",
    createdAt: 2,
  },
] as const;

export function addHaulingContract(
  list: readonly HaulingContract[],
  input: NewHaulingInput,
  now = Date.now(),
): HaulingContract[] {
  const commodity = input.commodity.trim();
  const scu = Math.max(1, Math.min(9999, Math.round(Number(input.scu) || 0)));
  if (!commodity || scu <= 0) return [...list];

  const entry: HaulingContract = {
    id: `haul-${now}-${Math.random().toString(36).slice(2, 6)}`,
    commodity,
    scu,
    pickup: input.pickup.trim() || "—",
    dropoff: input.dropoff.trim() || "—",
    status: "pending",
    createdAt: now,
  };
  return [entry, ...list];
}

export function nextHaulingStatus(status: HaulingStatus): HaulingStatus {
  if (status === "pending") return "loaded";
  if (status === "loaded") return "delivered";
  return "pending";
}

export function cycleHaulingStatus(list: readonly HaulingContract[], id: string): HaulingContract[] {
  return list.map((item) => (item.id === id ? { ...item, status: nextHaulingStatus(item.status) } : item));
}

export function setHaulingStatus(
  list: readonly HaulingContract[],
  id: string,
  status: HaulingStatus,
): HaulingContract[] {
  return list.map((item) => (item.id === id ? { ...item, status } : item));
}

export function removeHaulingContract(list: readonly HaulingContract[], id: string): HaulingContract[] {
  return list.filter((item) => item.id !== id);
}

export function clearDeliveredContracts(list: readonly HaulingContract[]): HaulingContract[] {
  return list.filter((item) => item.status !== "delivered");
}

export function summarizeHauling(list: readonly HaulingContract[]): HaulingSummary {
  let totalScu = 0;
  let loadedScu = 0;
  let deliveredScu = 0;
  let pendingCount = 0;
  let loadedCount = 0;
  let deliveredCount = 0;

  for (const item of list) {
    const scu = Math.max(0, item.scu);
    totalScu += scu;
    if (item.status === "loaded") {
      loadedScu += scu;
      loadedCount += 1;
    } else if (item.status === "delivered") {
      deliveredScu += scu;
      deliveredCount += 1;
    } else {
      pendingCount += 1;
    }
  }

  const remainingScu = Math.max(0, totalScu - deliveredScu);
  const progressPct = totalScu > 0 ? Math.round((deliveredScu / totalScu) * 100) : 0;

  return {
    totalScu,
    loadedScu,
    deliveredScu,
    remainingScu,
    pendingCount,
    loadedCount,
    deliveredCount,
    progressPct,
  };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadHaulingContracts(storage?: StorageLike | null): HaulingContract[] {
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) return [...SAMPLE_HAULING_CONTRACTS];
  try {
    const raw = store.getItem(HAULING_STORAGE_KEY);
    if (!raw) return [...SAMPLE_HAULING_CONTRACTS];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...SAMPLE_HAULING_CONTRACTS];
    return parsed.filter(
      (item): item is HaulingContract =>
        Boolean(
          item &&
            typeof item.id === "string" &&
            typeof item.commodity === "string" &&
            typeof item.scu === "number" &&
            (item.status === "pending" || item.status === "loaded" || item.status === "delivered"),
        ),
    );
  } catch {
    return [...SAMPLE_HAULING_CONTRACTS];
  }
}

export function saveHaulingContracts(list: readonly HaulingContract[], storage?: StorageLike | null): void {
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(HAULING_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}
