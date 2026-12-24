import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

type PresetId = "mining" | "bounty" | "bunker" | "trade";
type ItemKey =
  | "imprint"
  | "medgun"
  | "stims"
  | "sustenance"
  | "multitool"
  | "ammo"
  | "countermeasures"
  | "miningModules"
  | "beacon"
  | "callToArms"
  | "missiles"
  | "bunkerMed"
  | "cargoTools";

interface CustomItem {
  id: string;
  title: string;
}

interface PrepStorage {
  checked: Record<string, boolean>;
  custom: Record<PresetId, CustomItem[]>;
}

const STORAGE_KEY = "orbita:prep-checklist:v1";

const PRESETS: Record<PresetId, ItemKey[]> = {
  mining: ["imprint", "medgun", "stims", "sustenance", "multitool", "miningModules", "beacon", "countermeasures"],
  bounty: ["imprint", "medgun", "stims", "sustenance", "callToArms", "missiles", "countermeasures"],
  bunker: ["imprint", "medgun", "stims", "sustenance", "ammo", "multitool", "bunkerMed", "countermeasures"],
  trade: ["imprint", "medgun", "stims", "sustenance", "multitool", "cargoTools", "countermeasures"],
};

function loadState(): PrepStorage {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PrepStorage>;
      return {
        checked: parsed.checked ?? {},
        custom: {
          mining: parsed.custom?.mining ?? [],
          bounty: parsed.custom?.bounty ?? [],
          bunker: parsed.custom?.bunker ?? [],
          trade: parsed.custom?.trade ?? [],
        },
      };
    }
  } catch {
    // ignore
  }
  return {
    checked: {},
    custom: { mining: [], bounty: [], bunker: [], trade: [] },
  };
}

export function PrepPage() {
  const { t } = useI18n();
  const [preset, setPreset] = useState<PresetId>("mining");
  const [state, setState] = useState<PrepStorage>(() => loadState());
  const [draft, setDraft] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  const baseKeys = PRESETS[preset];
  const customItems = state.custom[preset] ?? [];
  const allIds = [
    ...baseKeys.map((k) => `${preset}:${k}`),
    ...customItems.map((c) => `${preset}:custom:${c.id}`),
  ];
  const doneCount = allIds.filter((id) => state.checked[id]).length;
  const pct = allIds.length ? Math.round((doneCount / allIds.length) * 100) : 0;

  function toggle(id: string) {
    setState((prev) => ({
      ...prev,
      checked: { ...prev.checked, [id]: !prev.checked[id] },
    }));
  }

  function resetPreset() {
    setState((prev) => {
      const nextChecked = { ...prev.checked };
      for (const id of allIds) delete nextChecked[id];
      return { ...prev, checked: nextChecked };
    });
  }

  function addCustom() {
    const clean = draft.trim();
    if (!clean) return;
    const item: CustomItem = { id: `c-${Date.now()}`, title: clean };
    setState((prev) => ({
      ...prev,
      custom: {
        ...prev.custom,
        [preset]: [...(prev.custom[preset] ?? []), item],
      },
    }));
    setDraft("");
  }

  function removeCustom(id: string) {
    setState((prev) => {
      const nextChecked = { ...prev.checked };
      delete nextChecked[`${preset}:custom:${id}`];
      return {
        checked: nextChecked,
        custom: {
          ...prev.custom,
          [preset]: (prev.custom[preset] ?? []).filter((c) => c.id !== id),
        },
      };
    });
  }

  return (
    <section className="preppage stack" data-testid="prep-page">
      <p className="kicker">{t.prep.kicker}</p>
      <h1>{t.prep.title}</h1>
      <p className="lede">{t.prep.lede}</p>

      <div className="seg grid4" role="tablist">
        {(["mining", "bounty", "bunker", "trade"] as PresetId[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-pressed={preset === id}
            data-testid={`prep-preset-${id}`}
            onClick={() => setPreset(id)}
          >
            {t.prep.presets[id]}
          </button>
        ))}
      </div>

      <div className="panel stack">
        <div className="prep-bar-head">
          <div>
            <span className="tlabel">{t.prep.readiness}</span>
            <b className="mono prep-pct" data-testid="prep-progress">
              {doneCount} / {allIds.length} ({pct}%)
            </b>
          </div>
          <button type="button" className="ghost sm" onClick={resetPreset} data-testid="prep-reset">
            ↺ {t.prep.reset}
          </button>
        </div>
        <div className="timer-bar" aria-hidden="true">
          <i className={pct === 100 ? "is-full" : undefined} style={{ width: `${pct}%` }} />
        </div>
        {pct === 100 ? <div className="prep-green mono">✓ {t.prep.allReady}</div> : null}

        <div className="check-list">
          {baseKeys.map((key) => {
            const id = `${preset}:${key}`;
            const checked = !!state.checked[id];
            const copy = t.prep.items[key];
            return (
              <label key={id} className={checked ? "check-row is-done" : "check-row"} data-testid={`check-${key}`}>
                <input type="checkbox" checked={checked} onChange={() => toggle(id)} />
                <div className="check-body">
                  <b>{copy.title}</b>
                  <span className="note">{copy.hint}</span>
                </div>
              </label>
            );
          })}
          {customItems.map((item) => {
            const id = `${preset}:custom:${item.id}`;
            const checked = !!state.checked[id];
            return (
              <div key={id} className={checked ? "check-row is-done" : "check-row"}>
                <label className="check-custom-label">
                  <input type="checkbox" checked={checked} onChange={() => toggle(id)} />
                  <b>{item.title}</b>
                </label>
                <button
                  type="button"
                  className="ghost xs"
                  aria-label={t.prep.removeItem}
                  onClick={() => removeCustom(item.id)}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>

        <form
          className="prep-add-form"
          onSubmit={(e) => {
            e.preventDefault();
            addCustom();
          }}
        >
          <input
            type="text"
            value={draft}
            placeholder={t.prep.addPlaceholder}
            onChange={(e) => setDraft(e.target.value)}
            data-testid="prep-custom-input"
          />
          <button type="submit" className="primary" data-testid="prep-custom-add">
            + {t.prep.addBtn}
          </button>
        </form>
      </div>

      <div className="panel stack clinic-panel" data-testid="clinic-tiers">
        <div>
          <p className="kicker">MEDBAY REFERENCE</p>
          <h2 className="section-title">{t.prep.clinicTitle}</h2>
          <p className="note">{t.prep.clinicNote}</p>
        </div>
        <div className="tier-grid">
          <div className="tier-card t1">
            <b>{t.prep.tiers.t1Label}</b>
            <p className="note">{t.prep.tiers.t1Desc}</p>
          </div>
          <div className="tier-card t2">
            <b>{t.prep.tiers.t2Label}</b>
            <p className="note">{t.prep.tiers.t2Desc}</p>
          </div>
          <div className="tier-card t3">
            <b>{t.prep.tiers.t3Label}</b>
            <p className="note">{t.prep.tiers.t3Desc}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
