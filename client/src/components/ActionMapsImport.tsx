import { useRef, useState, type ChangeEvent } from "react";
import {
  createDefaultBindings,
  parseActionMapsXml,
  type ActionMapsParseResult,
  type OrbitaCommandId,
  type ResolvedBinding,
} from "@shared/actionmaps";
import { useI18n } from "../i18n";

export const ACTIONMAPS_STORAGE_KEY = "orbita.actionmaps.v1";

export function loadStoredBindings(): ActionMapsParseResult {
  if (typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(ACTIONMAPS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ActionMapsParseResult;
        if (parsed && parsed.bindings) return parsed;
      }
    } catch {
      // ignore
    }
  }
  return {
    profileName: "default",
    bindings: createDefaultBindings(),
    customCount: 0,
    totalRebindsFound: 0,
    unmappedCustom: [],
  };
}

export function saveStoredBindings(data: ActionMapsParseResult): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ACTIONMAPS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

interface Props {
  data: ActionMapsParseResult;
  onChange: (next: ActionMapsParseResult) => void;
  onClose?: () => void;
}

const PREVIEW_COMMANDS: OrbitaCommandId[] = [
  "v_toggle_landing_gear",
  "v_toggle_vtol",
  "v_power_toggle",
  "v_engines_toggle",
  "v_master_mode_cycle",
  "v_atc_request",
  "v_doors_open_all",
  "v_lights_toggle",
  "v_mining_toggle",
  "v_salvage_mode_toggle",
  "v_self_destruct",
];

export function ActionMapsImport({ data, onChange, onClose }: Props) {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState("");

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseActionMapsXml(text);
    saveStoredBindings(parsed);
    onChange(parsed);
    setNotice(`${t.actionmaps.loadedOk} (${parsed.customCount})`);
    e.target.value = "";
  }

  function resetDefaults() {
    const fresh: ActionMapsParseResult = {
      profileName: "default",
      bindings: createDefaultBindings(),
      customCount: 0,
      totalRebindsFound: 0,
      unmappedCustom: [],
    };
    saveStoredBindings(fresh);
    onChange(fresh);
    setNotice("");
  }

  const rows: ResolvedBinding[] = PREVIEW_COMMANDS.map((id) => data.bindings[id]);

  return (
    <div className="amap-panel" data-testid="actionmaps-panel">
      <div className="uex-head">
        <span className="mfd-group-lbl">{t.actionmaps.title}</span>
        <div className="uex-head-right">
          <button type="button" className="mfd-chip-btn is-on" onClick={() => fileRef.current?.click()} data-testid="amap-upload-btn">
            {t.actionmaps.upload}
          </button>
          {data.customCount > 0 ? (
            <button type="button" className="mfd-chip-btn" onClick={resetDefaults} data-testid="amap-reset-btn">
              {t.actionmaps.reset}
            </button>
          ) : null}
          {onClose ? (
            <button type="button" className="mfd-chip-btn" onClick={onClose}>
              ✕
            </button>
          ) : null}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".xml,text/xml,application/xml"
        className="sr-only"
        onChange={(e) => void onFile(e)}
        data-testid="amap-file-input"
      />

      <div className="amap-meta mono">
        <span>{t.actionmaps.profile}: <b>{data.profileName}</b></span>
        <span>{t.actionmaps.customCount}: <b className="cyan-val">{data.customCount}</b></span>
        {notice ? <span className="ok-val">{notice}</span> : null}
      </div>
      <div className="haul-hint mono">{t.actionmaps.pathHint}</div>

      <div className="amap-grid mono">
        {rows.map((b) => (
          <div key={b.command} className={b.source === "custom" ? "amap-row is-custom" : "amap-row"}>
            <span className="amap-cmd">{b.scAction}</span>
            <span className="amap-key">{b.key}</span>
            <span className="amap-src">{b.source === "custom" ? t.actionmaps.sourceCustom : t.actionmaps.sourceDefault}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
