import { describe, expect, it } from "vitest";
import { SALVAGE_DECK_ACTIONS, SALVAGE_DECK_GROUPS, SALVAGE_SHIP_THEME_NAME, salvageDeckActionsAreOfficial } from "../shared/salvageDeck";
import { SC50_ACTION_CATALOG, resolveSc50Action } from "../shared/telemetry50";
import { detectShipBrand } from "../shared/shipBrand";

describe("salvage control deck", () => {
  it("wires every official SC 5.0 salvage action exactly once", () => {
    const official = SC50_ACTION_CATALOG.filter((a) => a.category === "salvage" || a.id === "v_set_salvage_mode").map((a) => a.id).sort();
    const wired = SALVAGE_DECK_ACTIONS.map((a) => a.id).sort();
    expect(wired).toEqual(official);
    expect(new Set(wired).size).toBe(wired.length);
    expect(salvageDeckActionsAreOfficial()).toBe(true);
  });

  it("resolves every deck action through the bridge whitelist", () => {
    for (const a of SALVAGE_DECK_ACTIONS) {
      const r = resolveSc50Action(a.id);
      expect(r.ok, a.id).toBe(true);
      if (r.ok) expect(r.actionName).toBe(a.id);
    }
  });

  it("assigns each action to a known group and labels it in RU and EN", () => {
    for (const a of SALVAGE_DECK_ACTIONS) {
      expect(SALVAGE_DECK_GROUPS).toContain(a.group);
      expect(a.ru.length).toBeGreaterThan(0);
      expect(a.en.length).toBeGreaterThan(0);
    }
  });

  it("themes salvage hulls by manufacturer", () => {
    expect(detectShipBrand(SALVAGE_SHIP_THEME_NAME.vulture)).toBe("drake");
    expect(detectShipBrand(SALVAGE_SHIP_THEME_NAME.fortune)).toBe("misc");
    expect(detectShipBrand(SALVAGE_SHIP_THEME_NAME.reclaimer)).toBe("aegis");
  });
});
