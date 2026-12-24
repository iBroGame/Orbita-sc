import { useEffect, useState, type FormEvent } from "react";
import {
  addHaulingContract,
  clearDeliveredContracts,
  cycleHaulingStatus,
  loadHaulingContracts,
  removeHaulingContract,
  saveHaulingContracts,
  summarizeHauling,
  type HaulingContract,
  type HaulingStatus,
} from "@shared/hauling";
import { useI18n } from "../i18n";

interface Props {
  onClose?: () => void;
}

export function HaulingChecklist({ onClose }: Props) {
  const { t } = useI18n();
  const [contracts, setContracts] = useState<HaulingContract[]>(() => loadHaulingContracts());
  const [showForm, setShowForm] = useState(false);
  const [commodity, setCommodity] = useState("");
  const [scu, setScu] = useState("16");
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");

  useEffect(() => {
    saveHaulingContracts(contracts);
  }, [contracts]);

  const summary = summarizeHauling(contracts);

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!commodity.trim()) return;
    setContracts((prev) =>
      addHaulingContract(prev, {
        commodity,
        scu: Number(scu) || 1,
        pickup,
        dropoff,
      }),
    );
    setCommodity("");
    setScu("16");
    setPickup("");
    setDropoff("");
    setShowForm(false);
  }

  function statusMeta(st: HaulingStatus): { label: string; cls: string } {
    if (st === "loaded") return { label: t.hauling.stLoaded, cls: "haul-st is-loaded mono" };
    if (st === "delivered") return { label: t.hauling.stDelivered, cls: "haul-st is-delivered mono" };
    return { label: t.hauling.stPending, cls: "haul-st is-pending mono" };
  }

  return (
    <div className="haul-panel" data-testid="hauling-panel">
      <div className="uex-head">
        <span className="mfd-group-lbl">{t.hauling.title}</span>
        <div className="uex-head-right">
          <button
            type="button"
            className="mfd-chip-btn is-on"
            data-testid="hauling-toggle-add"
            onClick={() => setShowForm((v) => !v)}
          >
            {t.hauling.addBtn}
          </button>
          {summary.deliveredCount > 0 ? (
            <button
              type="button"
              className="mfd-chip-btn"
              data-testid="hauling-clear-done"
              onClick={() => setContracts((prev) => clearDeliveredContracts(prev))}
            >
              {t.hauling.clearDone}
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className="mfd-chip-btn" onClick={onClose}>
              ✕
            </button>
          ) : null}
        </div>
      </div>

      {/* SCU Summary Bar */}
      <div className="haul-summary mono" data-testid="hauling-summary">
        <div>
          <span className="mfd-lbl">{t.hauling.loaded}</span>
          <b className="cyan-val">{summary.loadedScu} SCU</b>
        </div>
        <div>
          <span className="mfd-lbl">{t.hauling.remaining}</span>
          <b className="amber-val">{summary.remainingScu} SCU</b>
        </div>
        <div>
          <span className="mfd-lbl">{t.hauling.delivered}</span>
          <b className="ok-val">{summary.deliveredScu} / {summary.totalScu} SCU</b>
        </div>
      </div>
      <div className="mfd-bar haul-bar">
        <i className="cyan" style={{ width: `${summary.progressPct}%` }} />
      </div>

      {/* Add Contract Form */}
      {showForm ? (
        <form className="haul-form" onSubmit={handleAdd} data-testid="hauling-add-form">
          <div className="haul-form-row">
            <input
              type="text"
              placeholder={t.hauling.commodityPh}
              value={commodity}
              onChange={(e) => setCommodity(e.target.value)}
              data-testid="hauling-in-commodity"
              required
            />
            <input
              type="number"
              className="haul-scu-in mono"
              min={1}
              max={9999}
              placeholder={t.hauling.scuPh}
              value={scu}
              onChange={(e) => setScu(e.target.value)}
              data-testid="hauling-in-scu"
              required
            />
          </div>
          <div className="haul-form-row">
            <input
              type="text"
              placeholder={t.hauling.pickupPh}
              value={pickup}
              onChange={(e) => setPickup(e.target.value)}
              data-testid="hauling-in-pickup"
            />
            <input
              type="text"
              placeholder={t.hauling.dropoffPh}
              value={dropoff}
              onChange={(e) => setDropoff(e.target.value)}
              data-testid="hauling-in-dropoff"
            />
          </div>
          <button type="submit" className="primary sm" data-testid="hauling-submit">
            {t.hauling.addSubmit}
          </button>
        </form>
      ) : null}

      {/* Contracts List */}
      {contracts.length === 0 ? (
        <div className="mfd-lbl">{t.hauling.empty}</div>
      ) : (
        <div className="haul-list" data-testid="hauling-list">
          {contracts.map((item) => {
            const st = statusMeta(item.status);
            return (
              <div key={item.id} className={item.status === "delivered" ? "haul-card is-done" : "haul-card"}>
                <div className="haul-card-main">
                  <div className="haul-card-title">
                    <b>{item.commodity}</b>
                    <span className="haul-scu-pill mono">{item.scu} SCU</span>
                  </div>
                  <div className="haul-route mono">
                    {item.pickup} → {item.dropoff}
                  </div>
                </div>
                <div className="haul-card-actions">
                  <button
                    type="button"
                    className={st.cls}
                    data-testid={`haul-status-${item.id}`}
                    onClick={() => setContracts((prev) => cycleHaulingStatus(prev, item.id))}
                  >
                    {st.label}
                  </button>
                  <button
                    type="button"
                    className="haul-del"
                    aria-label="Delete"
                    onClick={() => setContracts((prev) => removeHaulingContract(prev, item.id))}
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="haul-hint mono">{t.hauling.tapHint}</div>
    </div>
  );
}
