import { useEffect, useMemo, useState } from "react";
import componentsJson from "@data/components.json";
import type { LComponent, Picks } from "@shared/loadout";
import {
  normalizeSystem,
  planShoppingRoute,
  type ShoppingItemInput,
  type StarSystem,
} from "@shared/shopping";
import { money } from "../format";
import { useI18n } from "../i18n";

interface LegacyComponent {
  id: string;
  name: string;
  type: string;
  size: number;
  grade: string;
  price: number;
  shop: string;
}

const EXTRA_COMPONENTS: LegacyComponent[] = (componentsJson as unknown as { components: LegacyComponent[] }).components ?? [];
const BOUGHT_KEY = "orbita:shopping-bought:v1";

function loadBought(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(BOUGHT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function ShoppingRoute({
  picks,
  byIdMap,
}: {
  picks: Picks;
  byIdMap: Map<string, LComponent>;
}) {
  const { t, lang } = useI18n();
  const [preferSystem, setPreferSystem] = useState<StarSystem>("Stanton");
  const [manualIds, setManualIds] = useState<string[]>([]);
  const [selectedExtra, setSelectedExtra] = useState(EXTRA_COMPONENTS[0]?.id ?? "");
  const [bought, setBought] = useState<Record<string, boolean>>(() => loadBought());

  useEffect(() => {
    try {
      localStorage.setItem(BOUGHT_KEY, JSON.stringify(bought));
    } catch {
      // ignore
    }
  }, [bought]);

  const items = useMemo<ShoppingItemInput[]>(() => {
    const list: ShoppingItemInput[] = [];
    for (const compId of Object.values(picks)) {
      if (!compId) continue;
      const comp = byIdMap.get(compId);
      if (!comp) continue;
      list.push({
        id: comp.id,
        name: comp.name,
        type: comp.type,
        size: comp.size,
        qty: 1,
        offers: (comp.shops ?? []).map((s) => ({
          shop: s.t,
          system: normalizeSystem(s.sys),
          price: s.p,
        })),
      });
    }
    for (const extraId of manualIds) {
      const comp = EXTRA_COMPONENTS.find((c) => c.id === extraId);
      if (!comp) continue;
      list.push({
        id: `extra:${comp.id}`,
        name: comp.name,
        type: comp.type,
        size: comp.size,
        qty: 1,
        offers: comp.shop
          ? [{ shop: comp.shop, system: "Stanton", price: comp.price }]
          : [],
      });
    }
    return list;
  }, [picks, byIdMap, manualIds]);

  const plan = useMemo(
    () => planShoppingRoute(items, { preferSystem }),
    [items, preferSystem],
  );

  const remainingTotal = useMemo(() => {
    let sum = 0;
    for (const stop of plan.stops) {
      for (const item of stop.items) {
        const key = `${stop.shop}::${item.id}`;
        if (!bought[key]) sum += item.lineTotal;
      }
    }
    return sum;
  }, [plan, bought]);

  function toggleBought(key: string) {
    setBought((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function addExtra() {
    if (!selectedExtra) return;
    setManualIds((prev) => [...prev, selectedExtra]);
  }

  function removeExtra(id: string) {
    const clean = id.replace(/^extra:/, "");
    setManualIds((prev) => {
      const idx = prev.indexOf(clean);
      if (idx === -1) return prev;
      return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  }

  return (
    <div className="panel stack shopping-panel" data-testid="shopping-route">
      <div className="shopping-head">
        <div>
          <p className="kicker">{t.shopping.kicker}</p>
          <h2 className="section-title">{t.shopping.title}</h2>
          <p className="note">{t.shopping.lede}</p>
        </div>
        <div className="shopping-sys">
          <span className="tlabel">{t.shopping.preferSystem}</span>
          <div className="seg grid2" role="group">
            {(["Stanton", "Pyro"] as StarSystem[]).map((sys) => (
              <button
                key={sys}
                type="button"
                aria-pressed={preferSystem === sys}
                onClick={() => setPreferSystem(sys)}
              >
                {sys}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="shopping-summary">
        <div className="stat">
          <span className="label">{t.shopping.stops}</span>
          <b className="mono">{plan.totalStops}</b>
        </div>
        <div className="stat">
          <span className="label">{t.shopping.jumps}</span>
          <b className="mono">{plan.totalJumps}</b>
        </div>
        <div className="stat">
          <span className="label">{t.shopping.totalCheck}</span>
          <b className="mono">{money(plan.totalPrice, lang)} {t.common.auec}</b>
        </div>
        <div className="stat">
          <span className="label">{t.shopping.remaining}</span>
          <b className="mono cyan-val">{money(remainingTotal, lang)} {t.common.auec}</b>
        </div>
      </div>

      <div className="shopping-add-row">
        <label className="field grow">
          <span>{t.shopping.addManualLabel}</span>
          <select value={selectedExtra} onChange={(e) => setSelectedExtra(e.target.value)}>
            {EXTRA_COMPONENTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · S{c.size} ({c.type}) — {c.shop} ({money(c.price, lang)} aUEC)
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ghost" onClick={addExtra}>
          + {t.shopping.addManualBtn}
        </button>
        {Object.values(bought).some(Boolean) ? (
          <button type="button" className="ghost" onClick={() => setBought({})}>
            {t.shopping.clearBought}
          </button>
        ) : null}
      </div>

      {plan.stops.length === 0 ? (
        <p className="note">{t.shopping.empty}</p>
      ) : (
        <div className="stop-list">
          {plan.stops.map((stop, idx) => (
            <div key={stop.id} className="stop-card" data-testid="shopping-stop">
              <div className="stop-top">
                <div className="stop-index">
                  <span className="stop-num mono">{String(idx + 1).padStart(2, "0")}</span>
                  <div>
                    <div className="stop-shop">{stop.shop}</div>
                    <div className="stop-meta">
                      <span className="sys-tag">{stop.system}</span>
                      <span className="note">{stop.hub}</span>
                      <span className="jump-tag">
                        {idx === 0
                          ? t.shopping.startStop
                          : stop.jumpsFromPrev === 0
                            ? t.shopping.jumpZero
                            : stop.jumpsFromPrev >= 3
                              ? t.shopping.jumpGate
                              : t.shopping.jumpOne}
                      </span>
                    </div>
                  </div>
                </div>
                <b className="mono stop-sub">
                  {money(stop.subtotal, lang)} {t.common.auec}
                </b>
              </div>

              <div className="stop-items">
                {stop.items.map((item) => {
                  const key = `${stop.shop}::${item.id}`;
                  const isBought = !!bought[key];
                  const isManual = item.id.startsWith("extra:");
                  return (
                    <label key={item.id} className={isBought ? "shop-check is-bought" : "shop-check"}>
                      <input
                        type="checkbox"
                        checked={isBought}
                        onChange={() => toggleBought(key)}
                      />
                      <span className="shop-check-name">
                        <b>{item.name}</b>
                        {item.size ? <small className="mono"> S{item.size}</small> : null}
                        {item.qty > 1 ? <small className="mono"> ×{item.qty}</small> : null}
                        {isManual ? <span className="sys-tag">{t.shopping.manualBadge}</span> : null}
                      </span>
                      <span className="mono shop-check-price">
                        {money(item.lineTotal, lang)} {t.common.auec}
                      </span>
                      {isManual ? (
                        <button
                          type="button"
                          className="ghost xs"
                          onClick={(e) => {
                            e.preventDefault();
                            removeExtra(item.id);
                          }}
                        >
                          ×
                        </button>
                      ) : null}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {plan.unavail.length > 0 ? (
        <div className="note">
          <b>{t.shopping.unavail}:</b> {plan.unavail.map((u) => u.name).join(", ")}
        </div>
      ) : null}
    </div>
  );
}
