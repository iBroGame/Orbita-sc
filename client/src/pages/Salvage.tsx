import { useState } from "react";
import {
  bufferCapacity,
  INITIAL_SALVAGE,
  resetSalvageBuffer,
  SALVAGE_MODES,
  SALVAGE_SHIPS,
  stepSalvageBuffer,
  type SalvageMode,
  type SalvageShip,
  type SalvageState,
} from "@shared/salvage";
import { useEffect } from "react";
import { WhereToSellPanel } from "../components/WhereToSellPanel";
import { SalvageControlDeck } from "../components/SalvageControlDeck";
import { SALVAGE_SHIP_THEME_NAME } from "@shared/salvageDeck";
import { BRAND_LABELS, detectShipBrand } from "@shared/shipBrand";
import "../mfd-v12.css";
import { useI18n } from "../i18n";

export function SalvagePage() {
  const { t } = useI18n();
  const [state, setState] = useState<SalvageState>(INITIAL_SALVAGE);
  const [lastCmd, setLastCmd] = useState<string>("");
  const themeShip = SALVAGE_SHIP_THEME_NAME[state.shipId];
  const brand = detectShipBrand(themeShip);

  useEffect(() => {
    document.documentElement.setAttribute("data-brand", brand);
    return () => {
      document.documentElement.removeAttribute("data-brand");
    };
  }, [brand]);

  const cap = bufferCapacity(state.shipId);
  const pct = Math.min(100, Math.round((state.bufferUsed / Math.max(1, cap)) * 100));

  function pickShip(shipId: SalvageShip["id"]) {
    const nextCap = bufferCapacity(shipId);
    setState((s) => ({ ...s, shipId, bufferUsed: Math.min(s.bufferUsed, nextCap) }));
  }

  function pickMode(mode: SalvageMode) {
    setState((s) => ({ ...s, mode }));
    setLastCmd(`SALVAGE_MODE_${mode.toUpperCase()}`);
  }


  return (
    <section className="mfd-cockpit v12 salvage-page" data-testid="salvage-page" data-brand={brand}>
      <header className="ck-head salvage-head" data-testid="salvage-header">
        <div className="ck-head-row">
          <div className="ck-ship">
            <span className="ck-brand-badge mono" data-testid="salvage-brand-badge">{BRAND_LABELS[brand]}</span>
            <span className="ck-ship-name mono">{themeShip}</span>
          </div>
          <span className="ck-mode-pill mono">{t.salvage.modes[state.mode]}</span>
        </div>
        <div className="salvage-ships" role="group" aria-label={t.salvage.ship}>
          {SALVAGE_SHIPS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={state.shipId === s.id ? "mfd-chip-btn is-on" : "mfd-chip-btn"}
              data-testid={`salvage-ship-${s.id}`}
              onClick={() => pickShip(s.id)}
            >
              {s.name.split(" ")[1]} ({s.bufferScu})
            </button>
          ))}
        </div>
      </header>

      <div className="salvage-zones">
      <div className="mfd-bezel zone-a salvage-screen" data-testid="salvage-instruments">
        <div className="mfd-glass">
        {/* 3 Salvage Modes */}
        <div className="mfd-group-lbl">{t.salvage.modeTitle}</div>
        <div className="salvage-modes" role="group">
          {SALVAGE_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={state.mode === m}
              data-testid={`salvage-mode-${m}`}
              className={state.mode === m ? `pw-mm is-on is-${m === "hull_scrape" ? "scm" : "nav"}` : "pw-mm"}
              onClick={() => pickMode(m)}
            >
              <i /> {t.salvage.modes[m]}
            </button>
          ))}
        </div>

        {/* SCU Buffer */}
        <div className="salvage-buffer" data-testid="salvage-buffer">
          <div className="mfd-subhead">
            <span>{t.salvage.bufferTitle}</span>
            <span className={pct >= 90 ? "mono amber-val" : "mono cyan-val"} data-testid="salvage-buffer-val">
              {state.bufferUsed} / {cap} SCU ({pct}%)
            </span>
          </div>
          <div className="mfd-bar salvage-bar">
            <i className={pct >= 90 ? "amber" : "cyan"} style={{ width: `${pct}%` }} />
          </div>
          <div className="salvage-buf-actions">
            <button
              type="button"
              className="mfd-btn"
              data-testid="salvage-buf-inc"
              onClick={() => setState((s) => stepSalvageBuffer(s, 1))}
            >
              {t.salvage.addScu}
            </button>
            <button
              type="button"
              className="mfd-btn"
              onClick={() => setState((s) => stepSalvageBuffer(s, -1))}
            >
              {t.salvage.subScu}
            </button>
            <button
              type="button"
              className="mfd-btn"
              data-testid="salvage-buf-reset"
              onClick={() => setState((s) => resetSalvageBuffer(s))}
            >
              {t.salvage.reset}
            </button>
          </div>
          <div className="mfd-lbl salvage-ejected mono">
            {t.salvage.ejected}: <b>{state.boxesEjected}</b>
          </div>
        </div>

        <div className="mfd-footer-line mono salvage-cmd-bar" data-testid="salvage-last-cmd">
          {lastCmd ? `TX -> ${lastCmd}` : t.salvage.logEmpty}
        </div>
        </div>
      </div>

      <div className="zone-b salvage-zone-b">
        <SalvageControlDeck brand={brand} ship={themeShip} onLocal={(a) => setLastCmd(a)} />
        {/* UEX Where to Sell */}
        <WhereToSellPanel category="salvage" defaultScu={state.bufferUsed} />
      </div>
      </div>
    </section>
  );
}
