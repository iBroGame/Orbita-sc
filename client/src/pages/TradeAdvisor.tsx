import { useEffect, useState } from "react";
import snapshotJson from "@data/trade-snapshot.json";
import { adviceHint, adviseTrade, placeOf, type AdvisorPick, type AdvisorSystem } from "@shared/advisor";
import { ILLEGAL_COMMODITIES_FALLBACK, type RouteTemplate } from "@shared/trade";
import { apiGet } from "../api";
import { ago, money, num } from "../format";
import { useI18n } from "../i18n";

interface AdviseResponse {
  source: "live" | "cache" | "snapshot";
  stale: boolean;
  notice: string | null;
  fetchedAt: string | null;
  starts: string[];
  startFallback: boolean;
  picks: AdvisorPick[];
}

const snapshot = snapshotJson as { generatedAt: string; routes: RouteTemplate[] };
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));

export interface TradeAdvisorProps {
  shipName: string;
  scu: number;
  budget: number;
  system: AdvisorSystem;
}

export function TradeAdvisor({ shipName, scu, budget, system }: TradeAdvisorProps) {
  const { t, lang } = useI18n();
  const a = t.trade.advisor;
  const [start, setStart] = useState("");
  const [illegal, setIllegal] = useState(false);
  const [data, setData] = useState<AdviseResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => setStart(""), [system]);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    const params = new URLSearchParams({
      scu: String(scu),
      budget: String(budget),
      system,
      start,
      illegal: illegal ? "1" : "0",
    });
    apiGet<AdviseResponse>(`/api/trade/advise?${params.toString()}`)
      .then((body) => {
        if (!cancel) setData(body);
      })
      .catch(() => {
        if (cancel) return;
        const local = adviseTrade(snapshot.routes, { scu, budget, system, start, allowIllegal: illegal }, ILLEGAL_COMMODITIES_FALLBACK);
        setData({
          source: "snapshot",
          stale: true,
          notice: "upstream-unavailable",
          fetchedAt: snapshot.generatedAt,
          ...local,
        });
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [scu, budget, system, start, illegal]);

  const best = data?.picks[0];
  const notice = data?.notice ? (t.trade.notice as Record<string, string>)[data.notice] ?? "" : "";

  return (
    <div className="advisor" data-testid="trade-advisor">
      <div className="panel compact stack">
        <div className="grid-2">
          <label className="field">
            <span>{a.start}</span>
            <select value={start} data-testid="advisor-start" onChange={(event) => setStart(event.target.value)}>
              <option value="">{a.anywhere}</option>
              {(data?.starts ?? []).map((place) => (
                <option key={place} value={place}>
                  {place}
                </option>
              ))}
            </select>
          </label>
          <label className="advisor-check">
            <input type="checkbox" checked={illegal} onChange={(event) => setIllegal(event.target.checked)} />
            <span>{a.illegal}</span>
          </label>
        </div>
      </div>

      <div className="banner" data-testid="advisor-source">
        <strong>{data ? t.trade.source[data.source] : a.loading}</strong>
        <span>{ago(data?.fetchedAt ?? null, lang)}</span>
        {notice ? <span>{notice}</span> : null}
      </div>

      {loading && !data ? <p className="note">{a.loading}</p> : null}
      {data && data.startFallback ? <p className="warn">{a.startFallback}</p> : null}
      {data && data.picks.length === 0 ? <p>{snapshot.routes.length === 0 ? a.noData : a.empty}</p> : null}

      {best ? (
        <div className="panel advisor-hint" data-testid="advisor-hint">
          <p className="kicker">{a.best}</p>
          <p>{adviceHint(best, shipName, budget, lang)}</p>
        </div>
      ) : null}

      <div className="stack">
        {data?.picks.map((pick, index) => (
          <article key={pick.route.id} className="panel route advisor-pick" data-testid="advisor-pick">
            <div className="route-top">
              <h3>
                <span className="advisor-rank">{index + 1}</span> {pick.route.commodity}
              </h3>
              <span className="money-profit">
                +{money(pick.profit, lang)} {t.common.auec}
                <small> {a.perRun}</small>
              </span>
            </div>
            <div>
              <span className="label">{t.trade.buy}</span> {pick.route.originName}{" "}
              <span className="note">({placeOf(pick.route.originSystem, pick.route.originPlanet)})</span>
              <span className="arrow"> → </span>
              <span className="label">{t.trade.sell}</span> {pick.route.destinationName}{" "}
              <span className="note">({placeOf(pick.route.destinationSystem, pick.route.destinationPlanet)})</span>
            </div>
            <div className="route-money">
              <span>
                {a.load} {num(pick.scuUsed, lang)}/{num(scu, lang)} {t.common.scu} · {a.limited[pick.limitedBy]}
              </span>
              <span>
                {a.invest} {money(pick.investment, lang)} {t.common.auec}
              </span>
              <span>
                {money(pick.route.priceBuy, lang)} → {money(pick.route.priceSell, lang)} {t.trade.perScu}
              </span>
            </div>
            <p className="note">
              {pick.minutes && pick.distanceGm ? (
                <>
                  {fill(a.distance, { d: num(pick.distanceGm, lang) })} · {fill(a.time, { m: pick.minutes })} ·{" "}
                  <b className="ok">
                    ≈{money(pick.profitPerHour ?? 0, lang)} {t.common.auec} {a.perHour}
                  </b>
                </>
              ) : (
                a.noTime
              )}
            </p>
            {pick.risks.length ? (
              <ul className="advisor-risks">
                {pick.risks.map((risk) => (
                  <li key={risk} className={risk === "pyro" || risk === "illegal" || risk === "nyx" ? "bad" : "warn"}>
                    {a.risks[risk] ?? risk}
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
      {data && data.picks.length ? <p className="note">{a.timeNote}</p> : null}
    </div>
  );
}
