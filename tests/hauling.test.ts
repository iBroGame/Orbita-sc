import { describe, expect, it } from "vitest";
import {
  addHaulingContract,
  clearDeliveredContracts,
  cycleHaulingStatus,
  loadHaulingContracts,
  removeHaulingContract,
  saveHaulingContracts,
  summarizeHauling,
  type StorageLike,
} from "../shared/hauling.ts";

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe("Hauling SCU checklist", () => {
  it("adds contracts, cycles statuses, and computes loaded/remaining/delivered SCU", () => {
    let list = addHaulingContract([], {
      commodity: "Titanium",
      scu: 24,
      pickup: "Baijini Point",
      dropoff: "Area18",
    }, 100);
    list = addHaulingContract(list, {
      commodity: "Processed Food",
      scu: 16,
      pickup: "Seraphim",
      dropoff: "Orison",
    }, 200);

    expect(list).toHaveLength(2);
    expect(summarizeHauling(list)).toMatchObject({
      totalScu: 40,
      loadedScu: 0,
      deliveredScu: 0,
      remainingScu: 40,
      progressPct: 0,
    });

    // Cycle first item (16 SCU) pending -> loaded
    list = cycleHaulingStatus(list, list[0].id);
    expect(list[0].status).toBe("loaded");
    expect(summarizeHauling(list)).toMatchObject({
      loadedScu: 16,
      deliveredScu: 0,
      remainingScu: 40,
    });

    // Cycle first item loaded -> delivered
    list = cycleHaulingStatus(list, list[0].id);
    expect(list[0].status).toBe("delivered");
    expect(summarizeHauling(list)).toMatchObject({
      loadedScu: 0,
      deliveredScu: 16,
      remainingScu: 24,
      progressPct: 40,
    });

    // Clear delivered removes only delivered contracts
    list = clearDeliveredContracts(list);
    expect(list).toHaveLength(1);
    expect(list[0].commodity).toBe("Titanium");

    // Remove remaining contract
    list = removeHaulingContract(list, list[0].id);
    expect(list).toHaveLength(0);
  });

  it("persists and reloads contracts via storage", () => {
    const store = makeMemoryStorage();
    const initial = loadHaulingContracts(store);
    expect(initial.length).toBeGreaterThan(0);

    const updated = addHaulingContract(initial, {
      commodity: "Medical Supplies",
      scu: 12,
      pickup: "Port Tressler",
      dropoff: "New Babbage",
    }, 300);
    saveHaulingContracts(updated, store);

    const reloaded = loadHaulingContracts(store);
    expect(reloaded).toHaveLength(updated.length);
    expect(reloaded[0].commodity).toBe("Medical Supplies");
    expect(reloaded[0].scu).toBe(12);
  });
});
