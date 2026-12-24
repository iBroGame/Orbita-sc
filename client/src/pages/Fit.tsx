import { useEffect, useMemo, useRef, useState } from "react";
import loadoutJson from "@data/loadout.json";
import shipsJson from "@data/ships.json";
import type { FitRole, FitShip, Hardpoint } from "@shared/fit";
import {
  adviseLoadout,
  applyToSameSize,
  cleanShipName,
  compatible,
  computeSignature,
  computeStats,
  DEFAULT_PRESET,
  DEFAULT_PROFILE,
  mfdCaps,
  presetPips,
  SEGMENTS,
  SIG_KINDS,
  slotsOf,
  type AdviseResult,
  type LComponent,
  type LoadoutData,
  type LoadoutStats,
  type MfdPreset,
  type Picks,
  type Pips,
  type Segment,
  type ShipPower,
  type SlotType,
  type WeaponProfile,
} from "@shared/loadout";
import { money, num } from "../format";
import { useI18n, type Dict } from "../i18n";
import type { Lang } from "../i18n";
import { ShoppingRoute } from "../components/ShoppingRoute";

const DATA = loadoutJson as unknown as LoadoutData;
const SHIPS: FitShip[] = (shipsJson as unknown as { ships: FitShip[] }).ships;
const MAKER_ALIAS: Record<string, string> = { RSI: "Roberts Space Industries" };
const makerOf = (ship: FitShip) => MAKER_ALIAS[ship.maker] ?? ship.maker;
const MAKERS = [...new Set(SHIPS.map(makerOf))].sort((a, b) => a.localeCompare(b));
const ROLES: FitRole[] = ["pve", "pvp", "stealth", "cargo", "mining", "multicrew"];
const PROFILES: WeaponProfile[] = ["combo", "energy", "ballistic", "stealth"];
const PRESETS: MfdPreset[] = ["attack", "balance", "survival", "stealth"];
const SUGGESTED: Record<string, number> = { "f7a-mk2": 2_500_000, gladius: 1_500_000, "cutlass-black": 1_800_000, taurus: 4_000_000, paladin: 4_500_000, galaxy: 6_000_000 };
const byIdMap = new Map(DATA.components.map((c) => [c.id, c]));

type SegKey = "weapons" | "turrets" | "shields" | "quantum" | "coolers" | "power";
const SEG_TYPE: Record<SegKey, { type: SlotType; crew?: Hardpoint["crew"] }> = {
  weapons: { type: "weapon", crew: "pilot" },
  turrets: { type: "weapon", crew: "turret" },
  shields: { type: "shield" },
  quantum: { type: "quantum" },
  coolers: { type: "cooler" },
  power: { type: "power" },
};

function suggestBudget(ship: FitShip): number {
  return SUGGESTED[ship.id] ?? Math.min(8_000_000, Math.max(800_000, ship.hardpoints.length * 200_000));
}

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

export function FitPage() {
  const { t, lang } = useI18n();
  const [shipId, setShipId] = useState("gladius");
  const ship = SHIPS.find((s) => s.id === shipId) ?? SHIPS[0];
  const [maker, setMaker] = useState(makerOf(ship));
  const [tab, setTab] = useState<"advisor" | "manual">("advisor");
  const [role, setRole] = useState<FitRole>("pve");
  const [profile, setProfile] = useState<WeaponProfile>(DEFAULT_PROFILE.pve);
  const [preset, setPreset] = useState<MfdPreset>(DEFAULT_PRESET.pve);
  const [budget, setBudget] = useState(suggestBudget(ship));
  const [advice, setAdvice] = useState<AdviseResult | null>(null);
  const [advPips, setAdvPips] = useState<Pips | null>(null);
  const [manual, setManual] = useState<Picks>({});
  const [manPips, setManPips] = useState<Pips | null>(null);
  const [routeOpen, setRouteOpen] = useState(true);
  const routeRef = useRef<HTMLDivElement>(null);
  const power = DATA.ships[ship.id];

  const shipsOfMaker = useMemo(
    () => SHIPS.filter((s) => makerOf(s) === maker).sort((a, b) => a.name.localeCompare(b.name)),
    [maker],
  );

  function chooseShip(id: string) {
    const next = SHIPS.find((s) => s.id === id);
    if (!next) return;
    setShipId(id);
    setBudget(suggestBudget(next));
    setAdvice(null);
    setAdvPips(null);
    const base = adviseLoadout(DATA, next, { role, profile, preset, budget: suggestBudget(next) });
    setManual(base.picks);
    setManPips(null);
  }

  useEffect(() => {
    const base = adviseLoadout(DATA, ship, { role, profile, preset, budget });
    setManual(base.picks);
    // first render only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function run() {
    const res = adviseLoadout(DATA, ship, { role, profile, preset, budget });
    setAdvice(res);
    setAdvPips(res.pips);
  }

  return (
    <section className="fitpage">
      <p className="kicker">{t.fit.kicker}</p>
      <h1>{t.fit.title}</h1>
      <p className="lede">{t.fit.lede}</p>
      <div className="panel compact stack">
        <div className="pair">
          <label className="field">
            <span>{t.fit.maker}</span>
            <select
              value={maker}
              data-testid="fit-maker"
              onChange={(e) => {
                setMaker(e.target.value);
                const first = SHIPS.filter((s) => makerOf(s) === e.target.value).sort((a, b) => a.name.localeCompare(b.name))[0];
                if (first) chooseShip(first.id);
              }}
            >
              {MAKERS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.fit.ship}</span>
            <select value={ship.id} data-testid="fit-ship" onChange={(e) => chooseShip(e.target.value)}>
              {shipsOfMaker.map((s) => (
                <option key={s.id} value={s.id}>
                  {cleanShipName(s.name, makerOf(s))}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ShipBuy power={power} t={t} lang={lang} />
        <button
          type="button"
          className="ghost wide"
          data-testid="fit-shopping-btn"
          onClick={() => {
            setRouteOpen(true);
            window.setTimeout(() => routeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
          }}
        >
          ◈ {t.shopping.openBtn}
        </button>
      </div>
      <div className="seg fit-tabs" role="tablist">
        {(["advisor", "manual"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={tab === id} data-testid={"fit-tab-" + id} onClick={() => setTab(id)}>
            {t.fit.tabs[id]}
          </button>
        ))}
      </div>
      {tab === "advisor" ? (
        <div className="stack">
          <div className="panel compact stack">
            <div className="field">
              <span>{t.fit.role}</span>
              <div className="seg grid3">
                {ROLES.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={role === id}
                    onClick={() => {
                      setRole(id);
                      setProfile(DEFAULT_PROFILE[id]);
                      setPreset(DEFAULT_PRESET[id]);
                    }}
                  >
                    {t.fit.roles[id]}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span>{t.fit.profile}</span>
              <div className="seg grid2">
                {PROFILES.map((id) => (
                  <button key={id} type="button" aria-pressed={profile === id} data-testid={"profile-" + id} onClick={() => setProfile(id)}>
                    {t.fit.profiles[id]}
                  </button>
                ))}
              </div>
              <p className="note">{t.fit.profileHints[profile]}</p>
            </div>
            <div className="field">
              <span>{t.fit.preset}</span>
              <div className="seg grid4">
                {PRESETS.map((id) => (
                  <button key={id} type="button" aria-pressed={preset === id} onClick={() => setPreset(id)}>
                    {t.fit.presets[id]}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span>{t.fit.budget}</span>
              <input type="number" min={0} step={50000} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
            </label>
            <button className="primary" type="button" data-testid="fit-run" onClick={run}>
              {t.fit.run}
            </button>
          </div>
          {advice ? (
            <AdviceView
              ship={ship}
              power={power}
              advice={advice}
              pips={advPips ?? advice.pips}
              onPips={setAdvPips}
              onManual={() => {
                setManual(advice.picks);
                setManPips(advPips ?? advice.pips);
                setTab("manual");
              }}
            />
          ) : null}
        </div>
      ) : (
        <ManualView
          ship={ship}
          power={power}
          picks={manual}
          setPicks={setManual}
          pips={manPips}
          setPips={setManPips}
          onFromAdvisor={() => {
            const res = advice ?? adviseLoadout(DATA, ship, { role, profile, preset, budget });
            setManual(res.picks);
            setManPips(advPips ?? res.pips);
          }}
        />
      )}
      {routeOpen ? (
        <div ref={routeRef}>
          <ShoppingRoute picks={tab === "advisor" && advice ? advice.picks : manual} byIdMap={byIdMap} />
        </div>
      ) : null}
      <p className="note">{fill(t.fit.source, { patch: DATA.patch.split("-")[0] })}</p>
    </section>
  );
}

function ShipBuy({ power, t, lang }: { power: ShipPower | undefined; t: Dict; lang: Lang }) {
  const list = power?.purchase ?? [];
  return (
    <div className="buyplate" data-testid="fit-buy">
      <span className="label">{t.fit.buyShip}</span>
      {list.length ? (
        list.slice(0, 2).map((s) => (
          <div key={s.t} className="buyrow">
            <span>{s.t}</span>
            <b>
              {money(s.p, lang)} {t.common.auec}
            </b>
          </div>
        ))
      ) : (
        <div className="note">{t.fit.buyNone}</div>
      )}
    </div>
  );
}

function AdviceView(props: { ship: FitShip; power: ShipPower | undefined; advice: AdviseResult; pips: Pips; onPips: (p: Pips) => void; onManual: () => void }) {
  const { t, lang } = useI18n();
  const { ship, advice } = props;
  const stats = useMemo(() => computeStats(DATA, ship, advice.picks, props.pips), [ship, advice, props.pips]);
  return (
    <div className="stack" data-testid="fit-advice">
      <Summary stats={stats} />
      {advice.warnings.filter((w) => !(w === "energy-throttled" && advice.warnings.includes("power-short"))).map((w) => (
        <p key={w} className="warn">
          {(t.fit.warn as Record<string, string>)[w] ?? w}
        </p>
      ))}
      <div className="panel compact">
        <h3 className="blockhead">{t.fit.picksTitle}</h3>
        {ship.hardpoints.map((h) => {
          const c = advice.picks[h.id] ? byIdMap.get(advice.picks[h.id] as string) : undefined;
          return (
            <div key={h.id} className="pickrow">
              <div className="pickslot">
                {h.type === "weapon" && h.crew === "turret" ? t.fit.crew.turret : t.fit.types[h.type]} · S{h.size}
              </div>
              <div className="pickname">
                <b>{c ? c.name : t.fit.none}</b>
                {c ? <span className="note">{keyStat(c, t, lang)}</span> : null}
              </div>
              <div className="num">{c && c.price !== null ? money(c.price, lang) : "—"}</div>
            </div>
          );
        })}
        <button className="ghost wide" type="button" onClick={props.onManual} data-testid="to-manual">
          {t.fit.toManual}
        </button>
      </div>
      <MfdBlock stats={stats} power={props.power} onPips={props.onPips} />
      <ThermalBlock stats={stats} />
      <SignatureBlock ship={ship} picks={advice.picks} stats={stats} />
      <FireBlock stats={stats} />
      <ProtBlock stats={stats} />
      <FlightBlock power={props.power} />
      <ShopsBlock stats={stats} power={props.power} />
    </div>
  );
}

function ManualView(props: {
  ship: FitShip;
  power: ShipPower | undefined;
  picks: Picks;
  setPicks: (p: Picks) => void;
  pips: Pips | null;
  setPips: (p: Pips | null) => void;
  onFromAdvisor: () => void;
}) {
  const { t, lang } = useI18n();
  const { ship, picks } = props;
  const segs = (Object.keys(SEG_TYPE) as SegKey[]).filter((k) => slotsOf(ship, SEG_TYPE[k].type, SEG_TYPE[k].crew).length > 0);
  const [seg, setSeg] = useState<SegKey>(segs[0] ?? "shields");
  const active = segs.includes(seg) ? seg : segs[0];
  const pips = useMemo(() => props.pips ?? presetPips(mfdCaps(DATA, ship, picks), "balance"), [props.pips, ship, picks]);
  const stats = useMemo(() => computeStats(DATA, ship, picks, pips), [ship, picks, pips]);
  const slots = active ? slotsOf(ship, SEG_TYPE[active].type, SEG_TYPE[active].crew) : [];
  return (
    <div className="stack" data-testid="fit-manual">
      <div className="sticky-sum">
        <Summary stats={stats} compact />
      </div>
      <div className="seg pills">
        {segs.map((k) => (
          <button key={k} type="button" aria-pressed={active === k} data-testid={"seg-" + k} onClick={() => setSeg(k)}>
            {t.fit.segments[k]} <small>{slotsOf(ship, SEG_TYPE[k].type, SEG_TYPE[k].crew).length}</small>
          </button>
        ))}
      </div>
      <div className="panel compact stack">
        {slots.map((h) => {
          const options = sortOptions(compatible(DATA, h));
          const cur = picks[h.id] ? byIdMap.get(picks[h.id] as string) : undefined;
          const twins = ship.hardpoints.filter((x) => x.type === h.type && x.size === h.size && x.crew === h.crew).length;
          return (
            <div key={h.id} className="slotcard">
              <div className="slothead">
                <b>
                  {t.fit.types[h.type]} · S{h.size}
                </b>
                {twins > 1 ? (
                  <button className="linkbtn" type="button" onClick={() => props.setPicks(applyToSameSize(ship, picks, h.id, picks[h.id] ?? null))}>
                    {fill(t.fit.applyAll, { size: h.size })}
                  </button>
                ) : null}
              </div>
              <select value={picks[h.id] ?? ""} onChange={(e) => props.setPicks({ ...picks, [h.id]: e.target.value || null })} data-testid={"slot-" + h.id}>
                <option value="">{t.fit.none}</option>
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {keyStat(c, t, lang)} · {c.price !== null ? money(c.price, lang) : t.fit.notSold}
                  </option>
                ))}
              </select>
              {cur ? (
                <div className="note slotmeta">
                  {detailStat(cur, t, lang)} · {cur.shops[0] ? cur.shops[0].t + " — " + money(cur.shops[0].p, lang) + " " + t.common.auec : t.fit.notSold}
                </div>
              ) : null}
            </div>
          );
        })}
        <div className="pair">
          <button className="ghost" type="button" onClick={props.onFromAdvisor}>
            {t.fit.fromAdvisor}
          </button>
          <button className="ghost" type="button" onClick={() => props.setPicks({})}>
            {t.fit.clear}
          </button>
        </div>
      </div>
      <MfdBlock stats={stats} power={props.power} onPips={(p) => props.setPips(p)} />
      <ThermalBlock stats={stats} />
      <SignatureBlock ship={ship} picks={picks} stats={stats} />
      <FireBlock stats={stats} />
      <ProtBlock stats={stats} />
      <FlightBlock power={props.power} />
      <ShopsBlock stats={stats} power={props.power} />
    </div>
  );
}

function sortOptions(list: LComponent[]): LComponent[] {
  const v = (c: LComponent) =>
    c.type === "weapon" ? c.burstDps ?? 0 : c.type === "shield" ? c.hp ?? 0 : c.type === "power" ? c.segments ?? 0 : c.type === "cooler" ? c.coolantGen ?? 0 : c.speedKms ?? 0;
  return [...list].sort((a, b) => Number(b.price !== null) - Number(a.price !== null) || v(b) - v(a) || a.name.localeCompare(b.name));
}

function keyStat(c: LComponent, t: Dict, lang: Lang): string {
  switch (c.type) {
    case "weapon":
      return (c.damage ? t.fit.dmg[c.damage] : "") + " " + num(c.burstDps ?? 0, lang) + " " + t.fit.stat.dps + " · " + num(c.speed ?? 0, lang) + " " + t.fit.stat.speed;
    case "shield":
      return num(c.hp ?? 0, lang) + " " + t.fit.stat.hp + " · " + num(c.regen ?? 0, lang) + " " + t.fit.stat.regen;
    case "power":
      return num(c.segments ?? 0, lang) + " " + t.fit.stat.seg;
    case "cooler":
      return num(c.coolantGen ?? 0, lang) + " " + t.fit.stat.cool;
    case "quantum":
      return num((c.speedKms ?? 0) / 1000, lang) + " " + t.fit.stat.qspeed;
  }
}

function detailStat(c: LComponent, t: Dict, lang: Lang): string {
  const parts = [c.cls, c.grade ? "grade " + c.grade : ""].filter(Boolean);
  if (c.type === "weapon") parts.push(t.fit.stat.alpha + " " + num(c.alpha ?? 0, lang), t.fit.stat.power + " " + num(c.power ?? 0, lang, 2));
  else if (c.power) parts.push(t.fit.stat.power + " " + num(c.power, lang, 1));
  return parts.join(" · ");
}

function Summary({ stats, compact }: { stats: LoadoutStats; compact?: boolean }) {
  const { t, lang } = useI18n();
  const gen = stats.caps.generation;
  const pct = gen ? Math.min(100, (stats.used / gen) * 100) : 0;
  return (
    <div className={"summary" + (compact ? " compact" : "")} data-testid="fit-summary">
      <div className="sumbar">
        <span>{t.fit.sum.power}</span>
        <div className="bar">
          <i style={{ width: pct + "%" }} className={stats.used > gen ? "over" : ""} />
        </div>
        <b>
          {num(stats.used, lang, 1)}/{num(gen, lang)}
        </b>
      </div>
      <div className="sumgrid">
        <div>
          <small>{t.fit.sum.dps}</small>
          <b>
            <span className="c-energy">{num(stats.dps.energy, lang)}</span>/<span className="c-ball">{num(stats.dps.ballistic, lang)}</span>
          </b>
        </div>
        <div>
          <small>{t.fit.sum.shield}</small>
          <b>{num(stats.shieldHp, lang)}</b>
        </div>
        <div>
          <small>{t.fit.sum.qt}</small>
          <b>{stats.quantum ? num(stats.quantum.speedKms / 1000, lang) + " " + t.fit.stat.qspeed : "—"}</b>
        </div>
        <div>
          <small>{t.fit.sum.price}</small>
          <b>{money(stats.cost, lang)}</b>
        </div>
      </div>
    </div>
  );
}

const SEG_ORDER: Segment[] = ["life", "radar", "coolers", "shields", "weapons", "engines", "quantum"];

function MfdBlock({ stats, power, onPips }: { stats: LoadoutStats; power: ShipPower | undefined; onPips: (p: Pips) => void }) {
  const { t, lang } = useI18n();
  const caps = stats.caps;
  const free = Math.max(0, Math.floor(caps.free + 1e-9));
  const spent = SEGMENTS.reduce((sum, seg) => sum + stats.pips[seg], 0);
  const left = free - spent;
  const step = (seg: Segment, d: number) => {
    const next = { ...stats.pips, [seg]: stats.pips[seg] + d };
    if (next[seg] < 0 || next[seg] > caps.max[seg] || (d > 0 && left <= 0)) return;
    onPips(next);
  };
  const total: Array<string> = [];
  for (let i = 0; i < Math.round(caps.fixed); i++) total.push("other");
  for (const seg of SEG_ORDER) for (let i = 0; i < stats.pips[seg]; i++) total.push(seg);
  while (total.length < caps.generation) total.push("");
  const stockUse = power?.stockPower ? Object.values(power.stockPower).reduce((a, b) => a + b, 0) : null;
  return (
    <div className="panel compact info mfd" data-testid="mfd-block">
      <div className="mfd-head">
        <h3 className="blockhead">{t.fit.mfd.title}</h3>
        <span className={"mono " + (left < 0 ? "bad" : "")}>
          {num(stats.used, lang, 1)}/{num(caps.generation, lang)} {t.fit.mfd.segUnit}
        </span>
      </div>
      <div className="mfd-total" aria-hidden="true">
        {total.slice(0, Math.max(caps.generation, total.length)).map((seg, i) => (
          <i key={i} className={seg ? "on " + seg : ""} />
        ))}
      </div>
      <div className="seg grid4 mini">
        {PRESETS.map((p) => (
          <button key={p} type="button" onClick={() => onPips(presetPips(caps, p))}>
            {t.fit.presets[p]}
          </button>
        ))}
      </div>
      {SEGMENTS.filter((seg) => caps.max[seg] > 0).map((seg) => (
        <div key={seg} className="mfdrow" data-testid={"mfd-" + seg}>
          <span className={"mfdtag " + seg}>{t.fit.mfd[seg]}</span>
          <button type="button" className="stepper" aria-label={t.fit.mfd[seg] + " −"} onClick={() => step(seg, -1)}>
            −
          </button>
          {seg === "shields" && stats.shieldGroups.length > 0 ? (
            <div className="mfdcells groups">
              {stats.shieldGroups.map((g, gi) => (
                <div key={gi} className="mfdgroup" style={{ flex: Math.max(1, g.max) }}>
                  {Array.from({ length: Math.max(1, g.max) }, (_, i) => (
                    <i key={i} className={(i < g.pips ? "on shields" : "") + (g.regs.includes(i + 1) ? " reg" : "")} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="mfdcells">
              {Array.from({ length: caps.max[seg] }, (_, i) => (
                <i key={i} className={i < stats.pips[seg] ? "on " + seg : ""} />
              ))}
            </div>
          )}
          <button type="button" className="stepper" aria-label={t.fit.mfd[seg] + " +"} onClick={() => step(seg, 1)}>
            +
          </button>
          <span className="mono mfdnum">
            {stats.pips[seg]}/{caps.max[seg]}
          </span>
        </div>
      ))}
      <div className="mfd-foot mono">
        <span>
          {t.fit.mfd.free}: {Math.max(0, left)}
        </span>
        {caps.fixed > 0 ? (
          <span>
            {t.fit.mfd.other}: {num(caps.fixed, lang, 1)}
          </span>
        ) : null}
      </div>
      {caps.energyNeed > 0 ? <p className="note">{fill(t.fit.mfd.energyNeed, { n: caps.energyNeed })}</p> : null}
      {stats.dps.ballistic > 0 ? <p className="note">{t.fit.mfd.ballisticNote}</p> : null}
      {stats.energyFactor < 1 && caps.energyNeed > 0 ? <p className="warn">{fill(t.fit.mfd.throttled, { p: Math.round(stats.energyFactor * 100) })}</p> : null}
      {stats.shieldFactor === 0 && caps.max.shields > 0 ? <p className="warn">{t.fit.mfd.shieldOff}</p> : null}
      {stats.pips.life < caps.max.life ? <p className="warn">{t.fit.mfd.lifeLow}</p> : null}
      {stats.pips.radar < caps.max.radar ? <p className="note">{t.fit.mfd.radarLow}</p> : null}
      {stats.quantum ? <p className={stats.quantum.ready ? "note ok" : "note"}>{stats.quantum.ready ? t.fit.mfd.qtReady : fill(t.fit.mfd.qtOff, { n: caps.max.quantum })}</p> : null}
      {stockUse !== null && power?.stockSegments ? (
        <p className="note">{fill(t.fit.mfd.stock, { use: num(stockUse, lang, 1), gen: power.stockSegments, wp: power.weaponPool })}</p>
      ) : null}
      <details className="tdetails">
        <summary>{t.fit.mfd.how}</summary>
        <p className="note">{t.fit.mfd.explain}</p>
      </details>
    </div>
  );
}

function ThermalBlock({ stats }: { stats: LoadoutStats }) {
  const { t, lang } = useI18n();
  const pct = Math.min(100, stats.thermalRatio * 100);
  const p = stats.coolantParts;
  return (
    <div className="panel compact info" data-testid="thermal-block">
      <div className="mfd-head">
        <h3 className="blockhead">{t.fit.thermal.title}</h3>
        <span className={"tbadge " + stats.thermal} data-testid="thermal-status">
          {t.fit.thermal[stats.thermal]}
        </span>
      </div>
      <div className={"thermbar " + stats.thermal}>
        <i style={{ width: pct + "%" }} />
        <b className="tick" style={{ left: "85%" }} />
      </div>
      <dl className="kv">
        <div>
          <dt>{t.fit.thermal.demand}</dt>
          <dd>{num(stats.coolantUse, lang, 1)}</dd>
        </div>
        <div>
          <dt>{t.fit.thermal.supply}</dt>
          <dd>
            {num(stats.coolantGen, lang, 1)} <small className="note">/ {num(stats.coolantMax, lang)}</small>
          </dd>
        </div>
      </dl>
      <p className="note mono">
        {t.fit.thermal.parts}: {t.fit.thermal.pPower} {num(p.power, lang, 1)} · {t.fit.thermal.pRadar} {p.radar} · {t.fit.thermal.pShields} {num(p.shields, lang, 1)} ·{" "}
        {t.fit.thermal.pLife} {p.life}
        {p.quantum ? " · " + t.fit.thermal.pQuantum + " " + num(p.quantum, lang, 1) : ""}
      </p>
      <p className={stats.thermal === "stable" ? "note" : "warn"}>{t.fit.thermal.hint[stats.thermal]}</p>
      <p className="note">{t.fit.thermal.model}</p>
    </div>
  );
}

function fmtSig(v: number, lang: Parameters<typeof num>[1]) {
  return v >= 10000 ? num(Math.round(v / 100) / 10, lang, 1) + "k" : num(v, lang);
}

function SignatureBlock({ ship, picks, stats }: { ship: FitShip; picks: Picks; stats: LoadoutStats }) {
  const { t, lang } = useI18n();
  const g = computeSignature(DATA, ship, picks, stats);
  if (!g) return null;
  const hull = g.hull.cs;
  return (
    <div className="panel compact info" data-testid="sig-block">
      <div className="mfd-head">
        <h3 className="blockhead">{t.fit.sig.title}</h3>
        <span className={"tbadge threat " + g.dominant} data-testid="sig-threat">
          {fill(t.fit.sig.threat, { k: g.dominant.toUpperCase() })}
        </span>
      </div>
      <div className="flightgrid sig">
        {SIG_KINDS.map((k) => (
          <div key={k} className={k === g.dominant ? "dom" : ""} data-testid={"sig-" + k}>
            <small>{k.toUpperCase()}</small>
            <b>{g[k] === null ? "—" : fmtSig(g[k], lang)}</b>
            <span>{g.index[k] === null ? t.fit.sig.noData : "×" + num(g.index[k], lang, 2) + " · ~" + num(g.km[k] ?? 0, lang, 1) + " " + t.fit.sig.km}</span>
          </div>
        ))}
      </div>
      <p className="note" data-testid="sig-detect">
        {fill(t.fit.sig.detect, { km: num(g.detectKm, lang, 1), k: g.dominant.toUpperCase() })}
      </p>
      {hull !== 1 ? <p className={hull < 1 ? "note ok" : "note"}>{fill(hull < 1 ? t.fit.sig.hullStealth : t.fit.sig.hullLoud, { m: num(hull, lang, 2) })}</p> : null}
      <p className="warn" data-testid="sig-advice">
        {t.fit.sig.advice[g.dominant]}
        {g.runnerUp ? " " + fill(t.fit.sig.runnerUp, { k: g.runnerUp.toUpperCase() }) : ""}
      </p>
      <details className="tdetails">
        <summary>{t.fit.sig.how}</summary>
        <p className="note">{t.fit.sig.model}</p>
        {g.cs === null ? <p className="note">{t.fit.sig.noCs}</p> : null}
        {g.partial && g.cs !== null ? <p className="note">{t.fit.sig.partial}</p> : null}
      </details>
    </div>
  );
}

function FlightBlock({ power }: { power: ShipPower | undefined }) {
  const { t, lang } = useI18n();
  const f = power?.flight;
  if (!f || f.scm === null) {
    return (
      <div className="panel compact info" data-testid="flight-block">
        <h3 className="blockhead">{t.fit.flight.title}</h3>
        <p className="note">{t.fit.flight.none}</p>
      </div>
    );
  }
  const v = (x: number | null, d = 0) => (x === null || x === undefined ? "—" : num(x, lang, d));
  return (
    <div className="panel compact info" data-testid="flight-block">
      <h3 className="blockhead">{t.fit.flight.title}</h3>
      <div className="flightgrid">
        <div>
          <small>SCM</small>
          <b>{v(f.scm)}</b>
          <span>{t.fit.flight.ms}</span>
        </div>
        <div>
          <small>{t.fit.flight.boost}</small>
          <b>{v(f.boost)}</b>
          <span>{t.fit.flight.ms}</span>
        </div>
        <div>
          <small>NAV</small>
          <b>{v(f.nav)}</b>
          <span>{t.fit.flight.ms}</span>
        </div>
      </div>
      <div className="flightgrid agil">
        {(["pitch", "yaw", "roll"] as const).map((k) => {
          const boosted = f[(k + "Boost") as "pitchBoost" | "yawBoost" | "rollBoost"];
          return (
            <div key={k}>
              <small>{t.fit.flight[k]}</small>
              <b>{v(f[k])}</b>
              <span>
                °/s{boosted ? " · ⇧" + v(boosted) : ""}
              </span>
            </div>
          );
        })}
      </div>
      {f.toScm ? <p className="note">{fill(t.fit.flight.toScm, { s: v(f.toScm, 1) })}</p> : null}
      <p className="note">{t.fit.flight.src}</p>
    </div>
  );
}

function FireBlock({ stats }: { stats: LoadoutStats }) {
  const { t, lang } = useI18n();
  const total = Math.max(1, stats.dps.energy + stats.dps.ballistic + stats.dps.distortion);
  const eShare = (stats.dps.energy / total) * 100;
  const speeds = [...new Set(stats.speeds)].sort((a, b) => a - b);
  return (
    <div className="panel compact info" data-testid="fire-block">
      <h3 className="blockhead">{t.fit.fire.title}</h3>
      <div className="split">
        <i className="c-energy-bg" style={{ width: eShare + "%" }} />
        <i className="c-ball-bg" style={{ width: 100 - eShare + "%" }} />
      </div>
      <dl className="kv">
        <div>
          <dt>{t.fit.fire.energy}</dt>
          <dd className="c-energy">{num(stats.dps.energy, lang)}</dd>
        </div>
        <div>
          <dt>{t.fit.fire.ballistic}</dt>
          <dd className="c-ball">{num(stats.dps.ballistic, lang)}</dd>
        </div>
        <div>
          <dt>{t.fit.fire.total}</dt>
          <dd>
            {num(stats.dps.total, lang)}{" "}
            <small className="note">
              ({t.fit.fire.raw} {num(stats.rawDps.total, lang)})
            </small>
          </dd>
        </div>
        <div>
          <dt>
            {t.fit.fire.pilot} / {t.fit.fire.turret}
          </dt>
          <dd>
            {num(stats.dps.pilot, lang)} / {num(stats.dps.turret, lang)}
          </dd>
        </div>
      </dl>
      {speeds.length ? (
        <p className={stats.matched ? "note ok" : "warn"}>
          {t.fit.fire.speeds}: {speeds.map((s) => num(s, lang)).join(" · ")} {t.fit.stat.speed}.{" "}
          {fill(stats.matched ? t.fit.fire.matched : t.fit.fire.mismatch, { p: Math.round(stats.speedSpread * 100) })}
        </p>
      ) : null}
      {stats.penetration.length && (stats.maxAlpha.energy || stats.maxAlpha.ballistic) ? (
        <>
          <div className="label">{t.fit.fire.pen}</div>
          <table className="pen">
            <thead>
              <tr>
                <th />
                <th>{t.fit.fire.penE}</th>
                <th>{t.fit.fire.penB}</th>
              </tr>
            </thead>
            <tbody>
              {stats.penetration.map((p) => {
                const name = SHIPS.find((s) => s.id === p.target)?.name ?? p.target;
                return (
                  <tr key={p.target}>
                    <td>{name}</td>
                    <td className={stats.maxAlpha.energy ? (p.energyHits ? "ok" : "bad") : "note"}>
                      {stats.maxAlpha.energy ? (p.energyHits ? "✓" : "✗") : "—"} <small>&gt;{p.threshold.energy}</small>
                    </td>
                    <td className={stats.maxAlpha.ballistic ? (p.ballisticHits ? "ok" : "bad") : "note"}>
                      {stats.maxAlpha.ballistic ? (p.ballisticHits ? "✓" : "✗") : "—"} <small>&gt;{p.threshold.phys}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      ) : null}
      <p className="note">{t.fit.fire.why}</p>
    </div>
  );
}

function ProtBlock({ stats }: { stats: LoadoutStats }) {
  const { t, lang } = useI18n();
  const q = stats.quantum;
  return (
    <div className="panel compact info" data-testid="prot-block">
      <h3 className="blockhead">{t.fit.prot.title}</h3>
      <dl className="kv">
        <div>
          <dt>{t.fit.prot.shieldHp}</dt>
          <dd>{num(stats.shieldHp, lang)}</dd>
        </div>
        <div>
          <dt>{t.fit.prot.regen}</dt>
          <dd>{num(stats.shieldRegen, lang)}</dd>
        </div>
        <div>
          <dt>{t.fit.prot.delay}</dt>
          <dd>{stats.shieldDownDelay !== null ? num(stats.shieldDownDelay, lang, 1) + " s" : "—"}</dd>
        </div>
        {q ? (
          <>
            <div>
              <dt>{t.fit.prot.qSpeed}</dt>
              <dd>
                {num(q.speedKms / 1000, lang)} {t.fit.stat.qspeed}
              </dd>
            </div>
            <div>
              <dt>{t.fit.prot.qSpool}</dt>
              <dd>{q.spool !== null ? num(q.spool, lang, 1) + " s" : "—"}</dd>
            </div>
            <div>
              <dt>{t.fit.prot.qRange}</dt>
              <dd>{q.rangeGm !== null ? num(q.rangeGm, lang) + " " + t.common.gm : "—"}</dd>
            </div>
          </>
        ) : null}
        <div>
          <dt>{t.fit.prot.sig}</dt>
          <dd>
            {num(stats.em, lang)} / {num(stats.ir, lang)}
          </dd>
        </div>
      </dl>
      {!q ? <p className="note">{t.fit.prot.noQt}</p> : null}
    </div>
  );
}

function ShopsBlock({ stats, power }: { stats: LoadoutStats; power: ShipPower | undefined }) {
  const { t, lang } = useI18n();
  return (
    <div className="panel compact info" data-testid="shops-block">
      <h3 className="blockhead">{t.fit.shops.title}</h3>
      <div className="shopgroup">
        <b>{t.fit.shops.ship}</b>
        {power?.purchase.length ? (
          <div className="note">
            {power.purchase[0].t} — {money(power.purchase[0].p, lang)} {t.common.auec}
          </div>
        ) : (
          <div className="note">{t.fit.buyNone}</div>
        )}
      </div>
      {stats.shops.length ? (
        stats.shops.map((s) => (
          <div key={s.shop} className="shopgroup">
            <div className="slothead">
              <b>{s.shop}</b>
              <span className="num">{money(s.total, lang)}</span>
            </div>
            {s.items.map((it) => (
              <div key={it.name} className="note">
                {it.count > 1 ? it.count + "× " : ""}
                {it.name} — {money(it.price, lang)}
              </div>
            ))}
          </div>
        ))
      ) : (
        <p className="note">{t.fit.shops.empty}</p>
      )}
      <div className="slothead total">
        <b>{t.fit.shops.total}</b>
        <b className="num">
          {money(stats.cost, lang)} {t.common.auec}
        </b>
      </div>
      {stats.unpriced ? <p className="note">{fill(t.fit.shops.unpriced, { n: stats.unpriced })}</p> : null}
    </div>
  );
}
