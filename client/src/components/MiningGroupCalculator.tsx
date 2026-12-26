import { useMemo, useState } from "react";
import {
  adviseWingForRock,
  analyzeFleetCapability,
  type FleetShipSpec,
  type MiningCatalog,
  type WingCrackResult,
} from "@shared/mining";
import { oreName, type OreCatalog } from "@shared/ores";
import { num } from "../format";
import { useI18n } from "../i18n";

interface Props {
  catalog: MiningCatalog;
  ores: OreCatalog;
}

type CalcMode = "rock" | "fleet";

function IconLaser() {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M2 15L8 9M8 9L14 3M11 3h4v4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="8" cy="9" r="1.8" fill="currentColor" />
    </svg>
  );
}

function IconShip() {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M9 2L14.5 13L9 10.5L3.5 13L9 2Z" strokeLinejoin="round" />
    </svg>
  );
}

function IconGadget() {
  return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <polygon points="9,2 15,5.5 15,12.5 9,16 3,12.5 3,5.5" strokeLinejoin="round" />
      <circle cx="9" cy="9" r="2" />
    </svg>
  );
}

function IconTip() {
  return (
    <svg viewBox="0 0 18 18" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="9" cy="9" r="7" />
      <path d="M9 8v4M9 5.5v.5" strokeLinecap="round" />
    </svg>
  );
}

function normalizeFleet(fleet: FleetShipSpec[], shipId: string, delta: number, headsPerShip?: number): FleetShipSpec[] {
  const next = fleet.map((f) => ({ ...f }));
  const idx = next.findIndex((f) => f.shipId === shipId);
  if (idx >= 0) {
    const newCount = Math.max(0, Math.min(6, next[idx].count + delta));
    if (newCount === 0) next.splice(idx, 1);
    else {
      next[idx].count = newCount;
      if (headsPerShip !== undefined) next[idx].headsPerShip = headsPerShip;
    }
  } else if (delta > 0) {
    next.push({ shipId, count: Math.min(6, delta), headsPerShip: headsPerShip ?? (shipId === "mole" ? 3 : 1) });
  }
  return next;
}

function setMoleHeads(fleet: FleetShipSpec[], heads: number): FleetShipSpec[] {
  return fleet.map((f) => (f.shipId === "mole" ? { ...f, headsPerShip: heads } : f));
}

function formatOreLabel(ores: OreCatalog, sigId: string, lang: "ru" | "en"): string {
  const baseId = sigId.replace(/-deposit$/, "");
  const name = oreName(ores, baseId, lang);
  if (name && name !== baseId) return name;
  return baseId
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

export function MiningGroupCalculator({ catalog, ores }: Props) {
  const { t, lang } = useI18n();
  const w = t.mining.wing;

  const [mode, setMode] = useState<CalcMode>("rock");

  // Mode 1: Under the Rock state
  const [rockKind, setRockKind] = useState<"asteroid" | "deposit">("asteroid");
  const [selectedOre, setSelectedOre] = useState<string>("quantainium");
  const [mass, setMass] = useState<number>(14000);
  const [resistance, setResistance] = useState<number>(52);
  const [instability, setInstability] = useState<number>(42);
  const [wingMode, setWingMode] = useState<"custom" | "auto">("custom");
  const [rockFleet, setRockFleet] = useState<FleetShipSpec[]>([{ shipId: "golem", count: 2 }]);

  // Mode 2: From Our Fleet state
  const [myFleet, setMyFleet] = useState<FleetShipSpec[]>([{ shipId: "golem", count: 2 }]);
  const [fleetGadgetMode, setFleetGadgetMode] = useState<"auto" | "none" | string>("auto");

  const sigOptions = useMemo(
    () => catalog.signatures.filter((s) => s.id !== "inert" && s.kind === rockKind),
    [catalog.signatures, rockKind],
  );

  const visibleShips = useMemo(() => {
    const order = ["mole", "prospector", "golem", "roc", "roc-ds"];
    const ordered = order
      .map((id) => catalog.ships.find((s) => s.id === id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    const extras = catalog.ships.filter((s) => !order.includes(s.id));
    return [...ordered, ...extras];
  }, [catalog.ships]);

  const rockShips = useMemo(
    () => visibleShips.filter((s) => (rockKind === "deposit" ? s.role === "deposit" : s.role !== "deposit")),
    [visibleShips, rockKind],
  );

  const handleKindChange = (nextKind: "asteroid" | "deposit") => {
    setRockKind(nextKind);
    if (nextKind === "deposit") {
      setSelectedOre("hadanite");
      setMass(14);
      setResistance(42);
      setInstability(24);
      setRockFleet([{ shipId: "roc", count: 1 }]);
    } else {
      setSelectedOre("quantainium");
      setMass(14000);
      setResistance(52);
      setInstability(42);
      setRockFleet([{ shipId: "golem", count: 2 }]);
    }
  };

  const handleOreChange = (sigId: string) => {
    setSelectedOre(sigId);
    if (sigId === "custom") return;
    const row = catalog.signatures.find((s) => s.id === sigId);
    if (!row) return;
    setResistance(Math.round((row.resMin + row.resMax) / 2));
    setInstability(Math.round((row.instMin + row.instMax) / 2));
  };

  const wingAdvice = useMemo(
    () =>
      adviseWingForRock(catalog, {
        mass: Math.max(rockKind === "deposit" ? 0.5 : 50, Number(mass) || 1000),
        resistance: Math.min(100, Math.max(0, Number(resistance) || 0)),
        instability: Math.min(100, Math.max(0, Number(instability) || 0)),
        kind: rockKind,
        fleet: wingMode === "custom" ? rockFleet : null,
      }),
    [catalog, mass, resistance, instability, rockKind, wingMode, rockFleet],
  );

  const fleetCap = useMemo(
    () =>
      analyzeFleetCapability(catalog, {
        fleet: myFleet,
        allowGadget: fleetGadgetMode !== "none",
        gadgetId: fleetGadgetMode === "auto" || fleetGadgetMode === "none" ? undefined : fleetGadgetMode,
      }),
    [catalog, myFleet, fleetGadgetMode],
  );

  const moleAlts = useMemo(
    () => wingAdvice.alternatives.filter((a) => a.moleEquivalent),
    [wingAdvice.alternatives],
  );

  const renderUnitCards = (res: WingCrackResult) => (
    <div className="wg-units">
      <div className="wg-subhead">{w.perShipTitle}</div>
      {res.units.map((u, idx) => (
        <div key={`${u.shipId}-${idx}`} className="wg-unit-card">
          <div className="wg-unit-top">
            <span className="wg-unit-name mono">
              <IconShip />
              <span>
                {u.turretIndex && u.turretTotal
                  ? `${u.shipName} · ${w.turret} ${u.turretIndex}/${u.turretTotal}`
                  : `#${idx + 1} ${u.shipName}`}
              </span>
            </span>
            <span className={`wg-role-badge is-${u.role}`}>{w.roles[u.role]}</span>
          </div>
          <div className="wg-unit-laser">
            <IconLaser />
            <b>{u.laserName}</b>
            {u.fixedLaser ? <span className="wg-tag">{w.fixedLaser}</span> : null}
          </div>
          <div className="wg-mod-row">
            {u.moduleNames.length > 0 ? (
              u.moduleNames.map((mName, mi) => (
                <span key={`${mName}-${mi}`} className="wg-mod-chip mono">
                  {mName}
                </span>
              ))
            ) : (
              <span className="wg-muted">{w.noModules}</span>
            )}
          </div>
        </div>
      ))}
      <div className="wg-gadget-bar">
        <span className="wg-gadget-lbl">
          <IconGadget />
          <span>{w.sharedGadget}</span>
        </span>
        <b className={res.gadgetName ? "mono wg-cyan" : "mono wg-muted"}>{res.gadgetName ?? w.noGadget}</b>
      </div>
    </div>
  );

  const renderFleetPicker = (
    ships: typeof visibleShips,
    fleet: FleetShipSpec[],
    setFleet: (next: FleetShipSpec[]) => void,
    presets: Array<{ label: string; fleet: FleetShipSpec[] }>,
  ) => (
    <div className="wg-fleet-box">
      <div className="wg-presets">
        {presets.map((p) => {
          const active = JSON.stringify(fleet) === JSON.stringify(p.fleet);
          return (
            <button
              key={p.label}
              type="button"
              className={active ? "mfd-chip-btn is-active" : "mfd-chip-btn"}
              onClick={() => setFleet(p.fleet)}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="wg-ship-list">
        {ships.map((ship) => {
          const entry = fleet.find((f) => f.shipId === ship.id);
          const count = entry?.count ?? 0;
          const heads = entry?.headsPerShip ?? 2;
          return (
            <div key={ship.id} className={count > 0 ? "wg-ship-row is-on" : "wg-ship-row"}>
              <div className="wg-ship-info">
                <b className="mono">{ship.name}</b>
                <small>
                  {ship.fixedLaserId ? "Pitman S1" : `S${ship.laserSize}`} · {ship.holdScu ?? 0} SCU
                </small>
              </div>
              {ship.id === "mole" && count > 0 ? (
                <div className="wg-heads-sel" aria-label={w.moleHeads}>
                  {[1, 2, 3].map((h) => (
                    <button
                      key={h}
                      type="button"
                      className={heads === h ? "wg-head-btn is-on" : "wg-head-btn"}
                      onClick={() => setFleet(setMoleHeads(fleet, h))}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="wg-stepper">
                <button
                  type="button"
                  className="mfd-pip-step"
                  aria-label={`- ${ship.name}`}
                  onClick={() => setFleet(normalizeFleet(fleet, ship.id, -1))}
                  disabled={count === 0}
                >
                  −
                </button>
                <span className="wg-count mono">{count}</span>
                <button
                  type="button"
                  className="mfd-pip-step"
                  aria-label={`+ ${ship.name}`}
                  onClick={() => setFleet(normalizeFleet(fleet, ship.id, 1))}
                  disabled={count >= 6}
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const rockPresets =
    rockKind === "deposit"
      ? [
          { label: "ROC", fleet: [{ shipId: "roc", count: 1 }] },
          { label: "ROC-DS", fleet: [{ shipId: "roc-ds", count: 1 }] },
          { label: "2× ROC", fleet: [{ shipId: "roc", count: 2 }] },
        ]
      : [
          { label: "MOLE (3)", fleet: [{ shipId: "mole", count: 1, headsPerShip: 3 }] },
          { label: "Prospector", fleet: [{ shipId: "prospector", count: 1 }] },
          { label: "1× Golem", fleet: [{ shipId: "golem", count: 1 }] },
          { label: "2× Golem", fleet: [{ shipId: "golem", count: 2 }] },
          { label: "3× Golem", fleet: [{ shipId: "golem", count: 3 }] },
          { label: "2× Prospector", fleet: [{ shipId: "prospector", count: 2 }] },
          { label: "MOLE + Golem", fleet: [{ shipId: "mole", count: 1, headsPerShip: 2 }, { shipId: "golem", count: 1 }] },
        ];

  const fleetPresets = [
    { label: "MOLE (3)", fleet: [{ shipId: "mole", count: 1, headsPerShip: 3 }] },
    { label: "Prospector", fleet: [{ shipId: "prospector", count: 1 }] },
    { label: "1× Golem", fleet: [{ shipId: "golem", count: 1 }] },
    { label: "2× Golem", fleet: [{ shipId: "golem", count: 2 }] },
    { label: "3× Golem", fleet: [{ shipId: "golem", count: 3 }] },
    { label: "2× Prospector", fleet: [{ shipId: "prospector", count: 2 }] },
    { label: "MOLE + Golem", fleet: [{ shipId: "mole", count: 1, headsPerShip: 2 }, { shipId: "golem", count: 1 }] },
    { label: "ROC", fleet: [{ shipId: "roc", count: 1 }] },
    { label: "ROC-DS", fleet: [{ shipId: "roc-ds", count: 1 }] },
  ];

  const massQuick = rockKind === "deposit" ? [5, 12, 18, 24] : [3500, 7500, 14000, 22000];

  const formatTip = () => {
    const tip = fleetCap.upgradeTip;
    const tpl = w.tips[tip.key];
    return tpl
      .replace("{gadget}", tip.gadgetName ?? "Sabir")
      .replace("{mass}", num(tip.nextMass ?? 0))
      .replace("{scu}", String(tip.extraScu ?? 0));
  };

  return (
    <div className="wg-root stack" data-testid="mining-wing-calculator">
      <div className="wg-mode-bar" role="tablist">
        <button
          type="button"
          role="tab"
          aria-pressed={mode === "rock"}
          data-testid="wing-mode-rock"
          onClick={() => setMode("rock")}
        >
          {w.modeRock}
        </button>
        <button
          type="button"
          role="tab"
          aria-pressed={mode === "fleet"}
          data-testid="wing-mode-fleet"
          onClick={() => setMode("fleet")}
        >
          {w.modeFleet}
        </button>
      </div>

      {mode === "rock" ? (
        <div className="stack">
          <div className="mfd-card wg-card">
            <div className="wg-card-head">
              <span className="mono">{w.rockParams}</span>
              <div className="wg-kind-toggle">
                <button
                  type="button"
                  className={rockKind === "asteroid" ? "wg-pill is-on" : "wg-pill"}
                  onClick={() => handleKindChange("asteroid")}
                >
                  {w.asteroid}
                </button>
                <button
                  type="button"
                  className={rockKind === "deposit" ? "wg-pill is-on" : "wg-pill"}
                  onClick={() => handleKindChange("deposit")}
                >
                  {w.deposit}
                </button>
              </div>
            </div>

            <div className="wg-field">
              <label htmlFor="wg-ore-select">{w.ore}</label>
              <select
                id="wg-ore-select"
                value={selectedOre}
                onChange={(e) => handleOreChange(e.target.value)}
              >
                <option value="custom">{w.oreCustom}</option>
                {sigOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatOreLabel(ores, s.id, lang)} ({s.resMin}–{s.resMax}%)
                  </option>
                ))}
              </select>
            </div>

            <div className="wg-field">
              <div className="wg-field-row">
                <label htmlFor="wg-mass">{w.mass}</label>
                <div className="wg-quick-mass">
                  {massQuick.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className={mass === m ? "wg-mini-chip is-on" : "wg-mini-chip"}
                      onClick={() => setMass(m)}
                    >
                      {num(m)}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="wg-mass"
                type="number"
                min={rockKind === "deposit" ? 0.5 : 50}
                max={rockKind === "deposit" ? 40 : 60000}
                step={rockKind === "deposit" ? 1 : 500}
                value={mass}
                onChange={(e) => setMass(Number(e.target.value))}
              />
            </div>

            <div className="wg-grid-2">
              <div className="wg-field">
                <label htmlFor="wg-res">{w.resistance}</label>
                <input
                  id="wg-res"
                  type="number"
                  min={0}
                  max={100}
                  value={resistance}
                  onChange={(e) => {
                    setSelectedOre("custom");
                    setResistance(Number(e.target.value));
                  }}
                />
              </div>
              <div className="wg-field">
                <label htmlFor="wg-inst">{w.instability}</label>
                <input
                  id="wg-inst"
                  type="number"
                  min={0}
                  max={100}
                  value={instability}
                  onChange={(e) => {
                    setSelectedOre("custom");
                    setInstability(Number(e.target.value));
                  }}
                />
              </div>
            </div>
          </div>

          <div className="mfd-card wg-card">
            <div className="wg-card-head">
              <span className="mono">{w.wingMode}</span>
              <div className="wg-kind-toggle">
                <button
                  type="button"
                  className={wingMode === "custom" ? "wg-pill is-on" : "wg-pill"}
                  onClick={() => setWingMode("custom")}
                >
                  {w.customWing}
                </button>
                <button
                  type="button"
                  className={wingMode === "auto" ? "wg-pill is-on" : "wg-pill"}
                  onClick={() => setWingMode("auto")}
                >
                  {w.autoWing}
                </button>
              </div>
            </div>
            {wingMode === "custom" ? renderFleetPicker(rockShips, rockFleet, setRockFleet, rockPresets) : null}
          </div>

          {wingAdvice.selected ? (
            <div className="mfd-card wg-card wg-result-card" data-testid="wing-rock-result">
              <div className="wg-verdict-row">
                <span className="wg-class-pill mono">{w.rockClass[wingAdvice.rockClass]}</span>
                <span className={`wg-verdict is-${wingAdvice.selected.verdict}`}>
                  {w.verdict[wingAdvice.selected.verdict]}
                </span>
              </div>

              {moleAlts.length > 0 ? (
                <div className="wg-mole-callout">
                  <IconTip />
                  <span>
                    {w.moleAltHint} <b>{moleAlts.map((a) => a.label).join(", ")}</b>
                  </span>
                </div>
              ) : null}

              <div className="wg-metrics-grid">
                <div className="wg-metric">
                  <small>{w.totalPower}</small>
                  <b className="mono">
                    {Math.round(wingAdvice.selected.totalPower)} / {Math.round(wingAdvice.selected.requiredPower)}
                  </b>
                </div>
                <div className="wg-metric">
                  <small>{w.effRes}</small>
                  <b className="mono">{Math.round(wingAdvice.selected.effectiveResistance)}%</b>
                </div>
                <div className="wg-metric">
                  <small>{w.window}</small>
                  <b className="mono">{Math.round(wingAdvice.selected.window)}</b>
                </div>
                <div className="wg-metric">
                  <small>{w.hold}</small>
                  <b className="mono">{wingAdvice.selected.totalHoldScu} SCU</b>
                  {wingAdvice.selected.maxHoldScu > wingAdvice.selected.totalHoldScu ? (
                    <em>
                      {wingAdvice.selected.maxHoldScu} {w.maxHold}
                    </em>
                  ) : null}
                </div>
              </div>

              {renderUnitCards(wingAdvice.selected)}
            </div>
          ) : (
            <div className="mfd-card wg-card wg-muted">{w.emptyFleet}</div>
          )}

          <div className="mfd-card wg-card">
            <div className="wg-subhead">{w.alternativesTitle}</div>
            {wingAdvice.alternatives.length > 0 ? (
              <div className="wg-alt-list">
                {wingAdvice.alternatives.map((alt) => (
                  <div key={alt.label} className="wg-alt-row">
                    <div className="wg-alt-main">
                      <b className="mono">{alt.label}</b>
                      <small>
                        {alt.result.totalHoldScu} SCU
                        {alt.result.gadgetName ? ` · ${alt.result.gadgetName}` : ""}
                      </small>
                    </div>
                    <span className={`wg-verdict-sm is-${alt.result.verdict}`}>
                      {w.verdict[alt.result.verdict]}
                    </span>
                    <button
                      type="button"
                      className="wg-apply-btn"
                      onClick={() => {
                        setWingMode("custom");
                        setRockFleet(alt.fleet);
                      }}
                    >
                      {w.applyWing}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="wg-muted">{w.noAlternatives}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="mfd-card wg-card">
            <div className="wg-card-head">
              <span className="mono">{w.fleetTitle}</span>
            </div>
            {renderFleetPicker(visibleShips, myFleet, setMyFleet, fleetPresets)}

            <div className="wg-gadget-picks">
              <button
                type="button"
                className={fleetGadgetMode === "auto" ? "wg-mini-chip is-on" : "wg-mini-chip"}
                onClick={() => setFleetGadgetMode("auto")}
              >
                {w.gadgetAuto}
              </button>
              <button
                type="button"
                className={fleetGadgetMode === "none" ? "wg-mini-chip is-on" : "wg-mini-chip"}
                onClick={() => setFleetGadgetMode("none")}
              >
                {w.gadgetOff}
              </button>
              {(catalog.gadgets ?? []).slice(0, 3).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={fleetGadgetMode === g.id ? "wg-mini-chip is-on" : "wg-mini-chip"}
                  onClick={() => setFleetGadgetMode(g.id)}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>

          {fleetCap.ok ? (
            <>
              <div className="mfd-card wg-card" data-testid="wing-fleet-result">
                <div className="wg-ceilings">
                  <div className="wg-ceiling-box is-easy">
                    <small>{w.easyCeiling}</small>
                    <b className="mono">
                      {w.upTo} {num(fleetCap.easyMass)} {w.kg}
                    </b>
                  </div>
                  <div className="wg-ceiling-box is-limit">
                    <small>{w.limitCeiling}</small>
                    <b className="mono">
                      {w.upTo} {num(fleetCap.limitMass)} {w.kg}
                    </b>
                  </div>
                </div>

                <div className="wg-hold-strip">
                  <span>{w.hold}</span>
                  <b className="mono">
                    {fleetCap.totalHoldScu} SCU
                    {fleetCap.maxHoldScu > fleetCap.totalHoldScu
                      ? ` (${fleetCap.maxHoldScu} SCU ${w.maxHold})`
                      : ""}
                  </b>
                </div>

                <div className="wg-tip-box">
                  <IconTip />
                  <span>{formatTip()}</span>
                </div>

                <div className="wg-subhead">{w.recommendedFit}</div>
                {renderUnitCards(fleetCap.recommendedWithGadget)}
              </div>

              <div className="mfd-card wg-card">
                <div className="wg-subhead">{w.availableOres}</div>
                <div className="wg-ore-list">
                  {fleetCap.ores.map((row) => (
                    <div key={row.id} className="wg-ore-row">
                      <div className="wg-ore-info">
                        <b>{formatOreLabel(ores, row.id, lang)}</b>
                        <small>
                          {num(row.typicalMassMin)}–{num(row.typicalMassMax)} {w.kg} · {row.typicalResistance}%
                        </small>
                      </div>
                      <div className="wg-ore-right">
                        <span className={`wg-ore-status is-${row.status}`}>{w.oreStatus[row.status]}</span>
                        <span className="wg-ore-mass mono">
                          {row.maxMassWithGadget > 0
                            ? `${w.upTo} ${num(row.maxMassWithGadget)} ${w.kg}`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="mfd-card wg-card wg-muted">{w.emptyFleet}</div>
          )}
        </div>
      )}
    </div>
  );
}
