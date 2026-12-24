import { describe, expect, it } from "vitest";
import { parseShopLocation, planShoppingRoute } from "../shared/shopping";

describe("shopping route planner", () => {
  it("parses Stanton, Pyro, and Nyx shop locations into planetary hubs", () => {
    expect(parseShopLocation("Dumpers Depot, Area18")).toMatchObject({ system: "Stanton", hub: "ArcCorp" });
    expect(parseShopLocation("Cousin Crow's - Providence Platform - Orison", "Stanton")).toMatchObject({ system: "Stanton", hub: "Crusader" });
    expect(parseShopLocation("Ship Parts - Checkmate", "Pyro")).toMatchObject({ system: "Pyro", hub: "Checkmate (Pyro II)" });
    expect(parseShopLocation("Teach's Item Shop - Levski", "Nyx")).toMatchObject({ system: "Nyx" });
  });

  it("minimizes stops using greedy set cover and prefers Stanton when available", () => {
    const plan = planShoppingRoute([
      {
        id: "w1",
        name: "CF-337 Panther",
        type: "weapon",
        size: 3,
        qty: 2,
        offers: [
          { shop: "CenterMass, Area18", system: "Stanton", price: 18500 },
          { shop: "Ship Parts - Checkmate", system: "Pyro", price: 18000 },
        ],
      },
      {
        id: "s1",
        name: "FR-66",
        type: "shield",
        size: 1,
        qty: 2,
        offers: [
          { shop: "CenterMass, Area18", system: "Stanton", price: 24000 },
          { shop: "Cousin Crow's, Orison", system: "Stanton", price: 24000 },
        ],
      },
      {
        id: "q1",
        name: "Atlas",
        type: "quantum",
        size: 1,
        qty: 1,
        offers: [
          { shop: "Platinum Bay, HUR-L5", system: "Stanton", price: 17900 },
        ],
      },
    ]);

    expect(plan.totalStops).toBe(2);
    expect(plan.systemsVisited).toEqual(["Stanton"]);
    expect(plan.totalItems).toBe(5);
    expect(plan.totalPrice).toBe(18500 * 2 + 24000 * 2 + 17900);
    expect(plan.totalJumps).toBe(1);
    expect(plan.stops[0].shop).toBe("CenterMass, Area18");
    expect(plan.stops[0].items).toHaveLength(2);
  });

  it("tracks unavailable items and merges duplicate item quantities", () => {
    const plan = planShoppingRoute([
      { id: "p1", name: "JS-300", type: "power", qty: 1, offers: [{ shop: "Grim HEX", system: "Stanton", price: 32000 }] },
      { id: "p1", name: "JS-300", type: "power", qty: 1, offers: [{ shop: "Grim HEX", system: "Stanton", price: 32000 }] },
      { id: "rare", name: "Unknown Comp", type: "cooler", qty: 1, offers: [] },
    ]);

    expect(plan.totalStops).toBe(1);
    expect(plan.stops[0].items[0].qty).toBe(2);
    expect(plan.totalPrice).toBe(64000);
    expect(plan.unavail).toHaveLength(1);
    expect(plan.unavail[0].id).toBe("rare");
  });
});
