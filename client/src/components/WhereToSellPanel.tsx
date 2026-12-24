import { useEffect, useState } from "react";
import snapshotJson from "@data/uex-sell-snapshot.json";
import {
  getCommoditiesByCategory,
  getSnapshotSellResult,
  lookupUexSell,
  uexDemandLevel,
  type UexCommodityCategory,
  type UexCommodityKey,
  type UexSellResult,
  type UexSellSnapshot,
} from "@shared/uexSell";
import { money } from "../format";
import { useI18n } from "../i18n";

const snapshot = snapshotJson as UexSellSnapshot;
const CACHE_TTL_MS = 10 * 60 * 1000;
const memoryCache = new Map<UexCommodityKey, { result: UexSellResult; at: number }>();

interface Props {
  category: UexCommodityCategory;
  defaultCommodity?: UexCommodityKey;
  defaultScu?: number;
  defaultOpen?: boolean;
}

export function WhereToSellPanel({
  category,
  defaultCommodity,
  defaultScu = 0,
  defaultOpen = false,
}: Props) {
  const { t, lang } = useI18n();
  const list = getCommoditiesByCategory(category);
  const [open, setOpen] = useState(defaultOpen);
  const [selected, setSelected] = useState<UexCommodityKey>(defaultCommodity ?? list[0].key);
  const [scuInput, setScuInput] = useState<string>(defaultScu > 0 ? String(defaultScu) : category === "salvage" ? "13" : "32");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<UexSellResult>(() => getSnapshotSellResult(defaultCommodity ?? list[0].key, snapshot, 5));

  useEffect(() => {
    if (defaultScu > 0) setScuInput(String(defaultScu));
  }, [defaultScu]);

  async function loadCommodity(key: UexCommodityKey, forceRefresh = false) {
    setSelected(key);
    const cached = memoryCache.get(key);
    if (!forceRefresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
      setResult({ ...cached.result, source: cached.result.source === "live" ? "cache" : cached.result.source });
      return;
    }
    setLoading(true);
    const res = await lookupUexSell(key, snapshot, { limit: 5 });
    memoryCache.set(key, { result: res, at: Date.now() });
    setResult(res);
    setLoading(false);
  }

  useEffect(() => {
    if (open) {
      void loadCommodity(selected, false);
    }
  }, [open]);

  const scu = Math.max(0, Number(scuInput) || 0);
  const badgeText =
    result.source === "live" ? t.uexSell.live : result.source === "cache" ? t.uexSell.cache : t.uexSell.snapshot;
  const badgeClass =
    result.source === "live" || result.source === "cache" ? "uex-badge is-live mono" : "uex-badge is-snap mono";

  function demandLabel(statusSell: number): { text: string; cls: string } {
    const lvl = uexDemandLevel(statusSell);
    if (lvl === "high") return { text: t.uexSell.demandHigh, cls: "uex-demand is-high mono" };
    if (lvl === "normal") return { text: t.uexSell.demandNormal, cls: "uex-demand is-normal mono" };
    if (lvl === "low") return { text: t.uexSell.demandLow, cls: "uex-demand is-low mono" };
    return { text: t.uexSell.demandUnknown, cls: "uex-demand mono" };
  }

  return (
    <div className="uex-wrap" data-testid={`uex-wrap-${category}`}>
      <div className="uex-trigger-row">
        <button
          type="button"
          className={open ? "uex-cta-btn is-open" : "uex-cta-btn"}
          data-testid={`uex-open-${category}`}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="uex-cta-dot" aria-hidden="true" />
          <span>{open ? t.uexSell.close : t.uexSell.btn}</span>
          <span className="uex-cta-tag mono">UEX</span>
        </button>
      </div>

      {open ? (
        <div className="uex-panel" data-testid={`uex-panel-${category}`}>
          <div className="uex-head">
            <span className="mfd-group-lbl">{t.uexSell.title}</span>
            <div className="uex-head-right">
              <span className={badgeClass} data-testid="uex-source-badge">{badgeText}</span>
              <button
                type="button"
                className="mfd-chip-btn"
                disabled={loading}
                onClick={() => void loadCommodity(selected, true)}
                data-testid="uex-refresh"
              >
                {loading ? t.uexSell.loading : `↻ ${t.uexSell.refresh}`}
              </button>
            </div>
          </div>

          <div className="uex-chips" role="group">
            {list.map((c) => (
              <button
                key={c.key}
                type="button"
                className={selected === c.key ? "mfd-chip-btn is-on" : "mfd-chip-btn"}
                data-testid={`uex-comm-${c.key}`}
                onClick={() => void loadCommodity(c.key, false)}
              >
                <span className="mono">{c.code}</span> · {lang === "ru" ? c.nameRu : c.name}
              </button>
            ))}
          </div>

          <div className="uex-scu-bar">
            <label className="uex-scu-field mono">
              <span>{t.uexSell.scuLabel}:</span>
              <input
                type="number"
                min={0}
                max={9999}
                value={scuInput}
                onChange={(e) => setScuInput(e.target.value)}
                data-testid="uex-scu-input"
              />
            </label>
            {scu > 0 && result.terminals[0] ? (
              <span className="uex-est mono ok-val">
                {t.uexSell.estTotal}: {money(scu * result.terminals[0].priceSell, lang)} {t.common.auec}
              </span>
            ) : null}
          </div>

          {result.terminals.length === 0 ? (
            <div className="mfd-lbl">{t.uexSell.empty}</div>
          ) : (
            <div className="uex-list" data-testid="uex-terminal-list">
              {result.terminals.map((term, idx) => {
                const dem = demandLabel(term.statusSell);
                return (
                  <div key={`${term.terminalCode || term.terminalName}-${idx}`} className="uex-row">
                    <div className="uex-row-main">
                      <div className="uex-term-name">
                        <span className="uex-rank mono">#{idx + 1}</span>
                        <b>{term.terminalName}</b>
                      </div>
                      <div className="uex-term-loc mono">{term.location}</div>
                    </div>
                    <div className="uex-row-price">
                      <div className="uex-price mono cyan-val">
                        {money(term.priceSell, lang)} <small>{t.common.auec} {t.uexSell.perScu}</small>
                      </div>
                      <div className="uex-row-meta">
                        <span className={dem.cls}>{dem.text}</span>
                        {term.scuStock > 0 ? (
                          <span className="uex-stock mono">{t.uexSell.stock}: {term.scuStock} SCU</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
