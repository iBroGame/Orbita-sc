import { useEffect, useMemo, useRef, useState } from "react";
import snapshotJson from "@data/trade-snapshot.json";
import tradeShipsJson from "@data/trade-ships.json";
import { freightClass, freightShips, type FreightClass, type TradeShip } from "@shared/ships";
import type { AdvisorSystem } from "@shared/advisor";
import { TradeAdvisor } from "./TradeAdvisor";
import { queryRoutes, type RouteTemplate, type TradeRoute } from "@shared/trade";
import { apiGet } from "../api";
import { ago, money, num } from "../format";
import { useI18n } from "../i18n";

interface TradeResponse {
  source: "live" | "cache" | "snapshot";
  stale: boolean;
  notice: string | null;
  fetchedAt: string | null;
  count: number;
  routes: TradeRoute[];
}

const shipsFallback = freightShips((tradeShipsJson as { ships: TradeShip[] }).ships);
const CLASSES: FreightClass[] = ["light", "medium", "heavy"];
const snapshot = snapshotJson as { generatedAt: string; routes: RouteTemplate[] };

export function TradePage() {
  const { t, lang } = useI18n();
  const [ships, setShips] = useState(shipsFallback);
  const [mode, setMode] = useState<"advisor" | "routes">("advisor");
  const [shipId, setShipId] = useState("drake-cutlass-black");
  const [custom, setCustom] = useState(false);
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState<FreightClass | "all">("all");
  const [moduleId, setModuleId] = useState("");
  const [scu, setScu] = useState(46);
  const [budget, setBudget] = useState(1_000_000);
  const [system, setSystem] = useState<AdvisorSystem>("stanton");
  const routeSystem = system === "nyx" ? "any" : system;
  const [maxJumps, setMaxJumps] = useState(3);
  const [sort, setSort] = useState<"profit" | "profitPerScu">("profit");
  const [payload, setPayload] = useState<TradeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pulse, setPulse] = useState(0);
  const forceRefresh = useRef(false);

  useEffect(() => {
    apiGet<{ ships: TradeShip[] }>("/api/trade/ships")
      .then((data) => setShips(freightShips(data.ships)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancel = false;
    const refresh = forceRefresh.current;
    forceRefresh.current = false;
    if (mode !== "routes") return;
    setLoading(true);
    const params = new URLSearchParams({
      scu: String(scu),
      budget: String(budget),
      system: routeSystem,
      maxJumps: String(maxJumps),
      sort,
      refresh: refresh ? "1" : "0",
    });
    apiGet<TradeResponse>(`/api/trade/routes?${params.toString()}`)
      .then((data) => {
        if (!cancel) setPayload(data);
      })
      .catch(() => {
        if (cancel) return;
        const routes = queryRoutes(snapshot.routes, { scu, budget, system: routeSystem, maxJumps, sort }).slice(0, 80);
        setPayload({
          source: "snapshot",
          stale: true,
          notice: "upstream-unavailable",
          fetchedAt: snapshot.generatedAt,
          count: routes.length,
          routes,
        });
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [scu, budget, routeSystem, maxJumps, sort, pulse, mode]);

  function onShip(id: string) {
    if (id === "custom") {
      setCustom(true);
      return;
    }
    setCustom(false);
    setShipId(id);
    const ship = ships.find((item) => item.id === id);
    setModuleId(ship?.modules?.[0]?.id ?? "");
    if (ship) setScu(ship.scu);
  }

  function onModule(id: string) {
    setModuleId(id);
    const mod = ships.find((item) => item.id === shipId)?.modules?.find((item) => item.id === id);
    if (mod) setScu(mod.scu);
  }

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      ships.filter(
        (item) =>
          item.id === shipId ||
          ((classFilter === "all" || freightClass(item) === classFilter) &&
            (!q || item.name.toLowerCase().includes(q) || (item.maker ?? "").toLowerCase().includes(q))),
      ),
    [ships, q, classFilter, shipId],
  );
  const currentShip = ships.find((item) => item.id === shipId);
  const shipName = custom || !currentShip ? `${num(scu, lang)} ${t.common.scu}` : currentShip.name.replace(/^(Drake|MISC|RSI|Crusader|Aegis|Argo|Anvil|Origin|C\.O\.|Gatac|Banu)\s+/, "");

  const notice = payload?.notice ? textOf(t.trade.notice, payload.notice) : "";

  return (
    <section>
      <p className="kicker">{t.trade.kicker}</p>
      <h1>{t.trade.title}</h1>
      <p className="lede">{t.trade.lede}</p>
      <div className="seg trade-modes" role="tablist">
        <button type="button" data-testid="trade-mode-advisor" aria-pressed={mode === "advisor"} onClick={() => setMode("advisor")}>
          {t.trade.modes.advisor}
        </button>
        <button type="button" data-testid="trade-mode-routes" aria-pressed={mode === "routes"} onClick={() => setMode("routes")}>
          {t.trade.modes.routes}
        </button>
      </div>
      <div className="panel filters">
        <div className="grid-2">
          <label className="field">
            <span>{t.trade.search}</span>
            <input
              type="search"
              value={query}
              placeholder={t.trade.searchHint}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="field">
            <span>{t.trade.classFilter}</span>
            <select value={classFilter} data-testid="trade-class" onChange={(event) => setClassFilter(event.target.value as FreightClass | "all")}>
              <option value="all">{t.trade.allClasses}</option>
              {CLASSES.map((item) => (
                <option key={item} value={item}>
                  {t.trade.classes[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              {t.trade.ship} ({visible.length}/{ships.length})
            </span>
            <select value={custom ? "custom" : shipId} data-testid="trade-ship" onChange={(event) => onShip(event.target.value)}>
              {visible.map((ship) => (
                <option key={ship.id} value={ship.id}>
                  {ship.name} · {ship.scu}
                  {ship.modules ? `–${Math.max(...ship.modules.map((mod) => mod.scu))}` : ""} {t.common.scu}
                  {ship.concept ? ` · ${t.trade.concept}` : ""}
                </option>
              ))}
              <option value="custom">{t.trade.custom}</option>
            </select>
          </label>
          {!custom && currentShip?.modules ? (
            <label className="field">
              <span>{t.trade.module}</span>
              <select value={moduleId || currentShip.modules[0].id} onChange={(event) => onModule(event.target.value)}>
                {currentShip.modules.map((mod) => (
                  <option key={mod.id} value={mod.id}>
                    {t.trade.modules[mod.id] ?? mod.name} · {mod.scu} {t.common.scu}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="field">
            <span>{t.trade.scu}</span>
            <input type="number" min={1} max={100000} value={scu} onChange={(event) => setScu(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>{t.trade.budget}</span>
            <input
              type="number"
              min={0}
              step={10000}
              value={budget}
              onChange={(event) => setBudget(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>{t.trade.system}</span>
            <select value={system} onChange={(event) => setSystem(event.target.value as typeof system)}>
              <option value="stanton">{t.trade.stanton}</option>
              <option value="pyro">{t.trade.pyro}</option>
              {mode === "advisor" ? <option value="nyx">{t.trade.nyx}</option> : null}
              <option value="any">{t.trade.any}</option>
            </select>
          </label>
          {mode === "routes" ? (
          <label className="field">
            <span>{t.trade.jumps}</span>
            <input
              type="number"
              min={0}
              max={3}
              value={maxJumps}
              onChange={(event) => setMaxJumps(Number(event.target.value))}
            />
          </label>
          ) : null}
        </div>
        <p className="note">{mode === "routes" ? t.trade.jumpsHelp : t.trade.freightOnly}</p>
        {mode === "routes" ? (
        <div className="actions">
          <div className="seg">
            <button type="button" aria-pressed={sort === "profit"} onClick={() => setSort("profit")}>
              {t.trade.sortProfit}
            </button>
            <button type="button" aria-pressed={sort === "profitPerScu"} onClick={() => setSort("profitPerScu")}>
              {t.trade.sortScu}
            </button>
          </div>
          <button
            className="ghost"
            type="button"
            onClick={() => {
              forceRefresh.current = true;
              setPulse((value) => value + 1);
            }}
          >
            {t.trade.refresh}
          </button>
        </div>
        ) : null}
      </div>
      {mode === "advisor" ? (
        <TradeAdvisor shipName={shipName} scu={scu} budget={budget} system={system} />
      ) : (
      <>
      <div className="banner" data-testid="trade-source">
        <strong>{payload ? t.trade.source[payload.source] : t.trade.loading}</strong>
        <span>{ago(payload?.fetchedAt ?? null, lang)}</span>
        {payload ? (
          <span>
            {payload.count} {routeWord(payload.count, lang)}
          </span>
        ) : null}
        {notice ? <span>{notice}</span> : null}
      </div>
      {loading && !payload ? <p>{t.trade.loading}</p> : null}
      {payload && payload.routes.length === 0 ? <p>{t.trade.empty}</p> : null}
      <div className="stack">
        {payload?.routes.map((route) => (
          <article key={route.id} className="panel route" data-testid="trade-route">
            <div className="route-top">
              <h3>{route.commodity}</h3>
              <span className="money-profit">
                {money(route.profit, lang)} {t.common.auec}
              </span>
            </div>
            <div>
              <span className="label">{t.trade.buy}</span> {route.originName}
              <span className="arrow"> → </span>
              <span className="label">{t.trade.sell}</span> {route.destinationName}
            </div>
            <p className="note">
              {placeLabel(route.originSystem, route.originPlanet)} → {placeLabel(route.destinationSystem, route.destinationPlanet)} ·{" "}
              {route.jumps} · {route.distanceGm} {t.common.gm}
            </p>
            <div className="route-money">
              <span>
                {t.trade.buy} {money(route.priceBuy, lang)} · {t.trade.sell} {money(route.priceSell, lang)} {t.trade.perScu}
              </span>
              <span>
                {t.trade.used} {num(route.scuUsed, lang)} {t.common.scu}
              </span>
              <span>
                {t.trade.investment} {money(route.investment, lang)} {t.common.auec}
              </span>
            </div>
          </article>
        ))}
      </div>
      </>
      )}
    </section>
  );
}

function placeLabel(system: string, planet: string): string {
  if (!planet || planet === system) return system;
  return `${system} · ${planet}`;
}

function textOf(table: object, id: string): string {
  const record = table as Record<string, string>;
  return record[id] ?? "";
}

function routeWord(count: number, lang: "en" | "ru"): string {
  if (lang === "en") return count === 1 ? "route" : "routes";
  const n10 = count % 10;
  const n100 = count % 100;
  if (n10 === 1 && n100 !== 11) return "маршрут";
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return "маршрута";
  return "маршрутов";
}
