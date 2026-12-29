import { describe, expect, it } from "vitest";
import {
  BRAND_LABELS,
  DECK_GROUPS,
  DEMO_SHIPS,
  deckContextKey,
  detectShipBrand,
  nextDeckGroup,
  SHIP_BRANDS,
} from "../shared/shipBrand";

describe("detectShipBrand", () => {
  it("detects Anvil ships by model and manufacturer prefix", () => {
    for (const n of ["ANVIL F7A HORNET MK II", "Hornet", "ANVL_Hornet_F7A_Mk2", "Paladin", "Anvil Arrow", "Carrack", "Valkyrie", "Terrapin"]) {
      expect(detectShipBrand(n), n).toBe("anvil");
    }
  });

  it("detects Drake ships", () => {
    for (const n of ["DRAKE CUTLASS BLACK", "DRAK_Cutlass_Black", "Vulture", "Corsair", "Buccaneer", "Herald", "Caterpillar", "Drake Interplanetary Cutter"]) {
      expect(detectShipBrand(n), n).toBe("drake");
    }
  });

  it("detects Aegis ships", () => {
    for (const n of ["Aegis Gladius", "AEGS_Avenger_Titan", "Vanguard Warden", "Sabre", "Eclipse", "Redeemer"]) {
      expect(detectShipBrand(n), n).toBe("aegis");
    }
  });

  it("detects Origin ships", () => {
    for (const n of ["Origin 300i", "ORIG_400i", "600i Explorer", "890 Jump", "100i"]) {
      expect(detectShipBrand(n), n).toBe("origin");
    }
  });

  it("detects RSI ships", () => {
    for (const n of ["RSI Constellation Andromeda", "Galaxy", "Zeus Mk II", "Polaris", "Aurora MR", "Scorpius"]) {
      expect(detectShipBrand(n), n).toBe("rsi");
    }
  });

  it("detects Crusader, MISC/Mirai and Argo ships", () => {
    for (const n of ["Crusader Mercury Star Runner", "CRUS_Starlifter_C2", "C1 Spirit", "Ares Inferno"]) expect(detectShipBrand(n), n).toBe("crusader");
    for (const n of ["MISC Freelancer", "Prospector", "Hull C", "MISC_Starlancer_MAX", "Mirai Fury"]) expect(detectShipBrand(n), n).toBe("misc");
    for (const n of ["ARGO MOLE", "RAFT", "MPUV Cargo", "ARGO_SRV"]) expect(detectShipBrand(n), n).toBe("argo");
  });

  it("prefers the explicit SC 5.0 manufacturer field", () => {
    expect(detectShipBrand("UNKNOWN SHIP", "Drake Interplanetary")).toBe("drake");
    expect(detectShipBrand("", "Crusader Industries")).toBe("crusader");
    expect(detectShipBrand("something", "Roberts Space Industries")).toBe("rsi");
    expect(detectShipBrand("something", "Origin Jumpworks")).toBe("origin");
  });

  it("falls back to generic for unknown or empty names", () => {
    expect(detectShipBrand("")).toBe("generic");
    expect(detectShipBrand(null)).toBe("generic");
    expect(detectShipBrand("UNKNOWN SHIP")).toBe("generic");
  });

  it("every demo quick-switch ship resolves to its listed brand and all brands are covered", () => {
    for (const s of DEMO_SHIPS) expect(detectShipBrand(s.shipName), s.shipName).toBe(s.brand);
    const covered = new Set(DEMO_SHIPS.map((s) => s.brand));
    for (const b of SHIP_BRANDS) {
      expect(covered.has(b), b).toBe(true);
      expect(BRAND_LABELS[b]).toBeTruthy();
    }
  });
});

describe("control deck context switching", () => {
  it("keeps SCM and NAV on the mode panel and sends gear down to ship", () => {
    expect(deckContextKey("SCM", false)).toBe("combat");
    expect(deckContextKey("NAV", false)).toBe("combat");
    expect(deckContextKey("SCM", true)).toBe("ship");
    expect(DECK_GROUPS).toEqual(["combat", "ship", "systems", "luna"]);
  });

  it("auto-switches combat<->ship on context change", () => {
    expect(nextDeckGroup("combat", false, "combat", "ship")).toBe("ship");
    expect(nextDeckGroup("ship", true, "ship", "combat")).toBe("combat");
  });

  it("keeps a manual Systems/Luna selection when the context changes and never changes without a context change", () => {
    expect(nextDeckGroup("systems", true, "combat", "ship")).toBe("systems");
    expect(nextDeckGroup("luna", true, "ship", "combat")).toBe("luna");
    expect(nextDeckGroup("luna", false, "ship", "combat")).toBe("luna");
    expect(nextDeckGroup("ship", true, "combat", "combat")).toBe("ship");
  });
});
