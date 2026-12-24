import type { ReactNode } from "react";

export type ShipSilhouetteKind =
  | "hornet"
  | "paladin"
  | "galaxy"
  | "cutlass"
  | "light_fighter"
  | "industrial"
  | "heavy_cargo"
  | "generic";

export function resolveShipSilhouette(shipName: string): ShipSilhouetteKind {
  const n = String(shipName || "").toLowerCase();
  if (/\b(f7a|f7c|f7|hornet)\b/.test(n)) return "hornet";
  if (/\bpaladin\b/.test(n)) return "paladin";
  if (/\bgalaxy\b/.test(n)) return "galaxy";
  if (/\bcutlass\b/.test(n)) return "cutlass";
  if (/\b(prospector|mole|vulture|reclaimer|fortune|orion|arrastra|srv|vulcan|expanse|expanse)\b/.test(n)) {
    return "industrial";
  }
  if (/\b(arrow|gladius|avenger|sabre|scorpius|buccaneer|blade|talon|khartu|hawk|mustang|aurora|300i|315p|325a|350r|m50|razor|fury|wolf|firebird|mirai|san'tok|santok|defender|reliant|pisces)\b/.test(n)) {
    return "light_fighter";
  }
  if (/\b(c2|m2|a2|hercules|caterpillar|constellation|andromeda|aquila|phoenix|taurus|starlancer|corsair|carrack|hull|freelancer|zeus|spirit|c1|a1|e1|mercury|msr|raft|ironclad|polaris|idris|hammerhead|perseus|redeemer|valkyrie|vanguard|retaliator|eclipse|600i|890|400i|starfarer|reclaimer|asgard|tac)\b/.test(n)) {
    return "heavy_cargo";
  }
  return "generic";
}

const FILL = "rgba(56,214,245,0.13)";
const STROKE = "#38d6f5";
const DETAIL = "rgba(56,214,245,0.48)";

const SHAPES: Record<ShipSilhouetteKind, ReactNode> = {
  // Anvil F7A / F7C Hornet — swept wings, chin nose, twin tail booms & central ball turret
  hornet: (
    <>
      <path
        d="M120 62 L126 76 L130 98 L166 124 L166 136 L142 134 L138 148 L143 166 L132 166 L128 152 L112 152 L108 166 L97 166 L102 148 L98 134 L74 136 L74 124 L110 98 L114 76 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <ellipse cx="120" cy="96" rx="4.5" ry="10" fill="rgba(56,214,245,0.2)" stroke={DETAIL} strokeWidth="1" />
      <circle cx="120" cy="126" r="7" fill="none" stroke={DETAIL} strokeWidth="1.1" />
      <line x1="120" y1="68" x2="120" y2="152" stroke={DETAIL} strokeWidth="1" />
      <line x1="90" y1="125" x2="106" y2="125" stroke={DETAIL} strokeWidth="1" />
      <line x1="134" y1="125" x2="150" y2="125" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // Anvil Paladin — heavy armored gunship with broad fuselage, dorsal turret ring & quad nacelles
  paladin: (
    <>
      <path
        d="M120 60 L134 74 L138 96 L166 108 L169 138 L155 144 L148 136 L144 166 L130 172 L110 172 L96 166 L92 136 L85 144 L71 138 L74 108 L102 96 L106 74 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M111 76 L120 69 L129 76 L127 92 L113 92 Z" fill="rgba(56,214,245,0.2)" stroke={DETAIL} strokeWidth="1" />
      <circle cx="120" cy="120" r="10" fill="none" stroke={DETAIL} strokeWidth="1.2" />
      <line x1="115" y1="106" x2="115" y2="120" stroke={DETAIL} strokeWidth="1.2" />
      <line x1="125" y1="106" x2="125" y2="120" stroke={DETAIL} strokeWidth="1.2" />
      <rect x="77" y="114" width="9" height="22" rx="2" fill="none" stroke={DETAIL} strokeWidth="1" />
      <rect x="154" y="114" width="9" height="22" rx="2" fill="none" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // RSI Galaxy — large triangular arrowhead capital hull with side modular bays
  galaxy: (
    <>
      <path
        d="M120 56 L131 78 L146 102 L168 128 L168 148 L154 156 L144 152 L140 172 L100 172 L96 152 L86 156 L72 148 L72 128 L94 102 L109 78 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M120 66 L136 108 L156 144 L120 156 L84 144 L104 108 Z" fill="none" stroke={DETAIL} strokeWidth="1" />
      <rect x="108" y="114" width="24" height="26" rx="2" fill="rgba(56,214,245,0.14)" stroke={DETAIL} strokeWidth="1" />
      <line x1="120" y1="62" x2="120" y2="170" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // Drake Cutlass — twin forward canards, boxy cargo hull, twin rear side-mounted VTOL engines
  cutlass: (
    <>
      <path
        d="M111 62 L129 62 L134 78 L152 84 L152 94 L136 96 L138 118 L158 122 L162 154 L148 158 L146 138 L136 140 L134 170 L106 170 L104 140 L94 138 L92 158 L78 154 L82 122 L102 118 L104 96 L88 94 L88 84 L106 78 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="111" y="76" width="18" height="16" rx="2" fill="rgba(56,214,245,0.2)" stroke={DETAIL} strokeWidth="1" />
      <rect x="109" y="106" width="22" height="46" rx="1.5" fill="none" stroke={DETAIL} strokeWidth="1" />
      <line x1="84" y1="138" x2="94" y2="138" stroke={DETAIL} strokeWidth="1.1" />
      <line x1="146" y1="138" x2="156" y2="138" stroke={DETAIL} strokeWidth="1.1" />
    </>
  ),

  // Light Fighter — Arrow / Gladius / Sabre / Avenger delta dart silhouette
  light_fighter: (
    <>
      <path
        d="M120 58 L127 84 L166 134 L162 146 L132 138 L127 168 L113 168 L108 138 L78 146 L74 134 L113 84 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M120 74 L124 98 L120 106 L116 98 Z" fill="rgba(56,214,245,0.24)" stroke={DETAIL} strokeWidth="1" />
      <line x1="120" y1="64" x2="120" y2="164" stroke={DETAIL} strokeWidth="1" />
      <line x1="94" y1="126" x2="146" y2="126" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // Industrial / Mining / Salvage — Prospector / MOLE / Vulture twin-arm / bulbous utility frame
  industrial: (
    <>
      <path
        d="M104 64 L114 64 L115 84 L125 84 L126 64 L136 64 L142 90 L154 102 L154 148 L142 166 L98 166 L86 148 L86 102 L98 90 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="94" y="106" width="14" height="36" rx="3" fill="none" stroke={DETAIL} strokeWidth="1.1" />
      <rect x="132" y="106" width="14" height="36" rx="3" fill="none" stroke={DETAIL} strokeWidth="1.1" />
      <circle cx="120" cy="100" r="8" fill="rgba(56,214,245,0.2)" stroke={DETAIL} strokeWidth="1" />
      <line x1="120" y1="112" x2="120" y2="162" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // Heavy Cargo / Multicrew — Hercules / Constellation / Carrack / Corsair / Starlancer
  heavy_cargo: (
    <>
      <path
        d="M120 58 L136 74 L142 104 L164 120 L164 148 L146 154 L142 172 L98 172 L94 154 L76 148 L76 120 L98 104 L104 74 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <rect x="106" y="88" width="28" height="66" rx="3" fill="none" stroke={DETAIL} strokeWidth="1.1" />
      <line x1="106" y1="110" x2="134" y2="110" stroke={DETAIL} strokeWidth="1" />
      <line x1="106" y1="132" x2="134" y2="132" stroke={DETAIL} strokeWidth="1" />
      <line x1="120" y1="64" x2="120" y2="168" stroke={DETAIL} strokeWidth="1" />
    </>
  ),

  // Universal clean spacecraft silhouette for unknown / other ships
  generic: (
    <>
      <path
        d="M120 62 L132 90 L164 124 L158 140 L134 136 L128 168 L112 168 L106 136 L82 140 L76 124 L108 90 Z"
        fill={FILL}
        stroke={STROKE}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <line x1="120" y1="70" x2="120" y2="162" stroke={DETAIL} strokeWidth="1" />
      <circle cx="120" cy="112" r="6" fill="none" stroke={DETAIL} strokeWidth="1" />
    </>
  ),
};

export function ShipSilhouette({ shipName }: { shipName: string }) {
  const kind = resolveShipSilhouette(shipName);
  return (
    <g data-testid="ship-silhouette" data-silhouette={kind}>
      {SHAPES[kind]}
    </g>
  );
}
