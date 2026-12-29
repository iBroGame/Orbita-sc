/**
 * Ship manufacturer detection for the brand-themed MFD (Orbita v1.2).
 * Pure helper: no DOM, no React — unit-tested in tests/ship-brand.test.ts.
 */

export type ShipBrand =
  | "anvil"
  | "drake"
  | "aegis"
  | "origin"
  | "rsi"
  | "crusader"
  | "misc"
  | "argo"
  | "generic";

export const SHIP_BRANDS: readonly ShipBrand[] = [
  "anvil",
  "drake",
  "aegis",
  "origin",
  "rsi",
  "crusader",
  "misc",
  "argo",
] as const;

export const BRAND_LABELS: Record<ShipBrand, string> = {
  anvil: "ANVIL",
  drake: "DRAKE",
  aegis: "AEGIS",
  origin: "ORIGIN",
  rsi: "RSI",
  crusader: "CRUSADER",
  misc: "MISC",
  argo: "ARGO",
  generic: "MFD",
};

/** Manufacturer strings as SC 5.0 telemetry reports them (vehicle.manufacturer). */
const MANUFACTURER_PATTERNS: Array<[ShipBrand, RegExp]> = [
  ["anvil", /\banvil\b/],
  ["drake", /\bdrake\b|interplanetary/],
  ["aegis", /\baegis\b/],
  ["origin", /\borigin\b/],
  ["rsi", /\brsi\b|roberts\s*space/],
  ["crusader", /crusader\s*industries/],
  ["misc", /\bmisc\b|mirai|musashi/],
  ["argo", /\bargo\b/],
];

/** Model names / class-name prefixes (ANVL_, DRAK_, AEGS_, ORIG_, RSI_, CRUS_, MISC_, MRAI_, ARGO_). */
const MODEL_PATTERNS: Array<[ShipBrand, RegExp]> = [
  [
    "anvil",
    /\b(anvl|anvil|hornet|f7a|f7c|f7cm|f7cr|f7cs|f8|f8c|lightning|paladin|arrow|carrack|valkyrie|terrapin|hurricane|hawk|pisces|c8|c8r|c8x|liberator|crucible|spartan|centurion|ballista|asgard)\b/,
  ],
  [
    "drake",
    /\b(drak|drake|cutlass|vulture|corsair|buccaneer|herald|caterpillar|cutter|dragonfly|mule|kraken|ironclad|clipper|pitbull|go1337)\b/,
  ],
  [
    "aegis",
    /\b(aegs|aegis|gladius|avenger|vanguard|sabre|eclipse|redeemer|retaliator|reclaimer|hammerhead|idris|nautilus|vulcan|javelin|titan)\b/,
  ],
  [
    "origin",
    /\b(orig|origin|100i|125a|135c|300i|315p|325a|350r|400i|600i|890|890j|jump|85x|m50|x1)\b/,
  ],
  [
    "rsi",
    /\b(rsi|constellation|andromeda|aquila|phoenix|taurus|galaxy|zeus|polaris|aurora|scorpius|perseus|mantis|orion|apollo|ursa|lynx)\b/,
  ],
  [
    "crusader",
    /\b(crus|crusader|mercury|star\s*runner|msr|hercules|starlifter|c2|m2|a2|spirit|c1|a1|e1|ares|intrepid|genesis)\b/,
  ],
  [
    "misc",
    /\b(misc|mirai|mrai|freelancer|prospector|hull|starlancer|starfarer|reliant|razor|expanse|fortune|odyssey|endeavor|fury|guardian|pulse)\b/,
  ],
  ["argo", /\b(argo|mole|raft|mpuv|srv|csv|atlas)\b/],
];

function normalize(value: string | null | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_\-/.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detect the ship manufacturer for MFD theming.
 * @param shipName vehicle.name / class name / display name from SC 5.0 telemetry (or demo selector)
 * @param manufacturer optional vehicle.manufacturer from SC 5.0 telemetry (takes priority when recognised)
 */
export function detectShipBrand(shipName: string | null | undefined, manufacturer?: string | null): ShipBrand {
  const mfr = normalize(manufacturer);
  if (mfr) {
    for (const [brand, re] of MANUFACTURER_PATTERNS) if (re.test(mfr)) return brand;
  }
  const name = normalize(shipName);
  if (!name) return "generic";
  // Manufacturer written into the name itself ("DRAKE Cutlass Black")
  for (const [brand, re] of MANUFACTURER_PATTERNS) {
    if (brand === "crusader") continue; // "Crusader" is also a planet — only trust explicit manufacturer field
    if (re.test(name)) return brand;
  }
  for (const [brand, re] of MODEL_PATTERNS) if (re.test(name)) return brand;
  return "generic";
}

export interface DemoShipOption {
  brand: ShipBrand;
  shipName: string;
}

/** Quick-switch list for Demo mode so every brand theme can be previewed. */
export const DEMO_SHIPS: readonly DemoShipOption[] = [
  { brand: "anvil", shipName: "ANVIL F7A HORNET MK II" },
  { brand: "anvil", shipName: "ANVIL PALADIN" },
  { brand: "drake", shipName: "DRAKE CUTLASS BLACK" },
  { brand: "drake", shipName: "DRAKE CORSAIR" },
  { brand: "aegis", shipName: "AEGIS GLADIUS" },
  { brand: "aegis", shipName: "AEGIS VANGUARD WARDEN" },
  { brand: "origin", shipName: "ORIGIN 400I" },
  { brand: "origin", shipName: "ORIGIN 600I" },
  { brand: "rsi", shipName: "RSI GALAXY" },
  { brand: "rsi", shipName: "RSI CONSTELLATION ANDROMEDA" },
  { brand: "crusader", shipName: "CRUSADER MERCURY STAR RUNNER" },
  { brand: "crusader", shipName: "CRUSADER C1 SPIRIT" },
  { brand: "misc", shipName: "MISC FREELANCER" },
  { brand: "misc", shipName: "MISC PROSPECTOR" },
  { brand: "argo", shipName: "ARGO MOLE" },
  { brand: "argo", shipName: "ARGO RAFT" },
] as const;

// ===== Control deck context logic (shared so it is unit-testable) =====

export type DeckGroup = "combat" | "ship" | "systems" | "luna";
export const DECK_GROUPS: readonly DeckGroup[] = ["combat", "ship", "systems", "luna"] as const;

/**
 * Context key derived from telemetry.
 * v1.2.5: the first deck tab is the mode panel (SCM combat buttons / NAV flight buttons under the
 * SCM<->NAV drag toggle), so switching to NAV keeps the pilot on that tab. Gear down -> ship.
 */
export function deckContextKey(masterMode: "SCM" | "NAV", gearDown: boolean): "combat" | "ship" {
  void masterMode;
  if (gearDown) return "ship";
  return "combat";
}

/**
 * Decide the deck group after a telemetry context change.
 * A manual user choice is respected until the *context itself* changes; even then a manual
 * choice of "systems"/"luna" is kept (the pilot is working there), only combat<->ship auto-flips.
 */
export function nextDeckGroup(
  current: DeckGroup,
  manual: boolean,
  prevContext: "combat" | "ship",
  nextContext: "combat" | "ship",
): DeckGroup {
  if (prevContext === nextContext) return current;
  // The Luna tab hosts the live voice dialog: never yank the pilot away from it
  // (e.g. a voice "gear down" command would otherwise unmount the voice panel).
  if (current === "luna") return current;
  if (manual && (current === "systems" || current === "luna")) return current;
  return nextContext;
}
