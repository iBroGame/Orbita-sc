import { useEffect, useRef, useState } from "react";
import { HAZARD_HOLD_MS, shouldTriggerHold } from "@shared/mfd";
import { buildBridgeWsUrl, resolveSc50Action } from "@shared/telemetry50";
import { BRAND_LABELS, detectShipBrand, type ShipBrand } from "@shared/shipBrand";
import { useI18n } from "../i18n";

/**
 * Mining Control Deck (Orbita v1.2): tactile tiles wired to official SC 5.0 TriggerGameAction IDs.
 * Uses the bridge host/PIN saved by the flight cockpit (localStorage orbita_bridge_*).
 * Without a bridge it runs in local demo mode and only logs the command.
 */

type LinkState = "demo" | "connecting" | "connected" | "disconnected";

const LS_HOST = "orbita_bridge_host";
const LS_TOKEN = "orbita_bridge_token";
const LS_AUTO = "orbita_bridge_auto";
const LS_DEMO_SHIP = "orbita_demo_ship";

const TXT = {
  ru: {
    title: "Пульт майнинга",
    mode: "Скан ⇄ Майнинг",
    stateMining: "МАЙНИНГ",
    stateScan: "СКАН",
    stateToMining: "→ МАЙНИНГ",
    mod1: "Модуль 1",
    mod2: "Модуль 2",
    mod3: "Модуль 3",
    perm: "Модификатор",
    jettison: "Сброс груза",
    hold: "Удерживайте 1.5с",
    sent: "ОТПРАВЛЕНО",
    demo: "ДЕМО",
    live: "МОСТ 5.0",
    offline: "МОСТ НЕ В СЕТИ",
    connecting: "СВЯЗЬ…",
    note: "Луч лазера (ЛКМ) и плавную мощность SC 5.0 API не передаёт — только режим, модули и сброс груза.",
    demoNote: "Демо: команды не уходят в игру. Подключи мост 5.0 в настройках «Полёта».",
  },
  en: {
    title: "Mining control deck",
    mode: "Scan ⇄ Mining",
    stateMining: "MINING",
    stateScan: "SCAN",
    stateToMining: "→ MINING",
    mod1: "Module 1",
    mod2: "Module 2",
    mod3: "Module 3",
    perm: "Modifier",
    jettison: "Jettison cargo",
    hold: "Hold 1.5s",
    sent: "SENT",
    demo: "DEMO",
    live: "BRIDGE 5.0",
    offline: "BRIDGE OFFLINE",
    connecting: "LINK…",
    note: "SC 5.0 API does not expose laser trigger (LMB) or smooth laser power — only mode, modules and jettison.",
    demoNote: "Demo: commands are not sent to the game. Connect the 5.0 bridge in Flight settings.",
  },
} as const;

type MiningIcon = "mode" | "module" | "perm" | "hazard";

function Icon({ name, n }: { name: MiningIcon; n?: number }) {
  const p = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className: "deck-ico" };
  if (name === "mode") return (<svg {...p}><path d="M4 12a8 8 0 0 1 16 0" /><path d="M12 12l4-3" /><path d="M3 17h18" /><path d="M6 20h12" /></svg>);
  if (name === "module") return (<svg {...p}><rect x="5" y="4" width="14" height="16" rx="2" /><path d="M9 4v3M15 4v3" /><text x="12" y="16" textAnchor="middle" fontSize="8" fill="currentColor" stroke="none" fontFamily="monospace">{n}</text></svg>);
  if (name === "perm") return (<svg {...p}><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z" /></svg>);
  return (<svg {...p}><path d="M12 3l10 18H2z" /><path d="M12 10v5" /><circle cx="12" cy="18" r=".8" fill="currentColor" /></svg>);
}

function useMiningBrand(): { brand: ShipBrand; ship: string } {
  const [ship, setShip] = useState<string>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("ship");
      return (q || localStorage.getItem(LS_DEMO_SHIP) || "MISC PROSPECTOR").toUpperCase();
    } catch {
      return "MISC PROSPECTOR";
    }
  });
  useEffect(() => {
    const sync = () => {
      try {
        const q = new URLSearchParams(window.location.search).get("ship");
        setShip((q || localStorage.getItem(LS_DEMO_SHIP) || "MISC PROSPECTOR").toUpperCase());
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return { brand: detectShipBrand(ship), ship };
}

export function MiningControlDeck() {
  const { lang } = useI18n();
  const L = TXT[lang === "ru" ? "ru" : "en"];
  const { brand, ship } = useMiningBrand();
  const [link, setLink] = useState<LinkState>("demo");
  // v1.2.13: scan <-> mining toggle (like takeoff / landing). Live state comes from telemetry operatorMode.
  const [miningOn, setMiningOn] = useState(false);
  const [liveOperatorMode, setLiveOperatorMode] = useState<string | null>(null);
  const [mods, setMods] = useState<[boolean, boolean, boolean]>([false, false, false]);
  const [perm, setPerm] = useState(false);
  const [log, setLog] = useState("");
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;
    let host = "";
    let token = "";
    let auto = false;
    try {
      host = localStorage.getItem(LS_HOST) || "";
      token = localStorage.getItem(LS_TOKEN) || "";
      auto = localStorage.getItem(LS_AUTO) === "1" && Boolean(host);
    } catch {
      /* ignore */
    }
    if (!auto) return;
    setLink("connecting");
    try {
      const ws = new WebSocket(buildBridgeWsUrl(host, token));
      wsRef.current = ws;
      ws.onopen = () => !closed && setLink("connected");
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type?: string; action?: string; status?: string; ok?: boolean };
          if (msg.type === "actionResult") setLog((msg.action || "") + " · " + (msg.status || (msg.ok ? "OK" : "ERR")));
          const actor = (msg as { actor?: { operatorMode?: unknown } }).actor;
          if (actor && typeof actor.operatorMode === "string") setLiveOperatorMode(actor.operatorMode);
        } catch {
          /* ignore */
        }
      };
      ws.onerror = () => !closed && setLink("disconnected");
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (!closed) setLink("disconnected");
      };
    } catch {
      setLink("disconnected");
    }
    return () => {
      closed = true;
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  // Telemetry decides only when it reports SCANNING / MINING; in any other operator mode
  // (e.g. FLIGHT) the last tap decides, otherwise the button would always send mining.
  const telemetryKnowsMode = liveOperatorMode === "MINING" || liveOperatorMode === "SCANNING";
  const miningActive = telemetryKnowsMode ? liveOperatorMode === "MINING" : miningOn;

  /** In mining -> back to scan (v_set_scan_mode); otherwise -> mining (v_set_mining_mode). */
  function toggleMiningScan() {
    const next = miningActive ? "v_set_scan_mode" : "v_set_mining_mode";
    setMiningOn(!miningActive);
    if (telemetryKnowsMode) setLiveOperatorMode(miningActive ? "SCANNING" : "MINING");
    send(next);
  }

  function send(action: string) {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const resolved = resolveSc50Action(action);
      const name = resolved.ok ? resolved.actionName : action;
      ws.send(JSON.stringify({ type: "TriggerGameAction", action: name }));
      setLog("TX [SC5.0] " + name);
    } else {
      setLog("TX [DEMO] " + action);
    }
  }

  const linkCls = link === "connected" ? "is-live" : link === "demo" ? "is-demo" : "";
  const linkText = link === "connected" ? L.live : link === "demo" ? L.demo : link === "connecting" ? L.connecting : L.offline;

  return (
    <section className="mine-deck" data-testid="mining-control-deck" data-brand={brand}>
      <div className="mine-deck-head">
        <span className="mine-deck-title">
          <span className="ck-brand-badge mono">{BRAND_LABELS[brand]}</span>
          {L.title} <small className="mono" style={{ color: "var(--muted)", fontWeight: 400 }}>· {ship}</small>
        </span>
        <span className={"mine-deck-link mono " + linkCls} data-testid="mining-deck-link"><i /> {linkText}</span>
      </div>
      <div className="deck-grid">
        <button type="button" className={miningActive ? "deck-tile is-on" : "deck-tile"} aria-pressed={miningActive} data-testid="mine-act-mode" data-mode={miningActive ? "mining" : "scan"} onClick={toggleMiningScan}>
          <i className="deck-led" aria-hidden="true" />
          <Icon name="mode" />
          <span className="deck-label">{L.mode}</span>
          <span className="deck-state mono">{miningActive ? L.stateMining : L.stateScan}</span>
        </button>
        {([1, 2, 3] as const).map((n) => (
          <button key={n} type="button" className={mods[n - 1] ? "deck-tile is-on" : "deck-tile"} aria-pressed={mods[n - 1]} data-testid={"mine-act-module-" + n} onClick={() => { setMods((m) => { const next = [...m] as [boolean, boolean, boolean]; next[n - 1] = !next[n - 1]; return next; }); send("v_mining_use_consumable" + n); }}>
            <i className="deck-led" aria-hidden="true" />
            <Icon name="module" n={n} />
            <span className="deck-label">{n === 1 ? L.mod1 : n === 2 ? L.mod2 : L.mod3}</span>
            <span className="deck-state mono">{"v_mining_use_consumable" + n}</span>
          </button>
        ))}
        <button type="button" className={perm ? "deck-tile is-on" : "deck-tile"} aria-pressed={perm} data-testid="mine-act-modifier" onClick={() => { setPerm((v) => !v); send("v_mining_use_permanent_modifier"); }}>
          <i className="deck-led" aria-hidden="true" />
          <Icon name="perm" />
          <span className="deck-label">{L.perm}</span>
          <span className="deck-state mono">permanent</span>
        </button>
        <HoldJettison label={L.jettison} hint={L.hold} sentText={L.sent} onConfirm={() => send("v_jettison_volatile_cargo")} />
      </div>
      <div className="mine-deck-log mono" data-testid="mining-deck-log">{log}</div>
      <p className="mine-deck-note">{L.note}{link !== "connected" ? " " + L.demoNote : ""}</p>
    </section>
  );
}

function HoldJettison({ label, hint, sentText, onConfirm }: { label: string; hint: string; sentText: string; onConfirm: () => void }) {
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState("");
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  function cancel(showHint: boolean) {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startRef.current = null;
    setPct(0);
    if (showHint && !firedRef.current) {
      setMsg(hint);
      window.setTimeout(() => setMsg((m) => (m === hint ? "" : m)), 1600);
    }
  }
  function start() {
    firedRef.current = false;
    setMsg("");
    startRef.current = performance.now();
    const tick = (now: number) => {
      if (startRef.current === null) return;
      const elapsed = now - startRef.current;
      setPct(Math.min(100, Math.round((elapsed / HAZARD_HOLD_MS) * 100)));
      if (shouldTriggerHold(elapsed)) {
        firedRef.current = true;
        cancel(false);
        setMsg(sentText);
        onConfirm();
        window.setTimeout(() => setMsg((m) => (m === sentText ? "" : m)), 1800);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }
  useEffect(() => () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
  }, []);

  return (
    <button
      type="button"
      className="deck-tile is-danger"
      data-testid="mine-act-jettison"
      onPointerDown={start}
      onPointerUp={() => cancel(true)}
      onPointerLeave={() => cancel(false)}
      onPointerCancel={() => cancel(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) start(); }}
      onKeyUp={() => cancel(true)}
    >
      <i className="deck-led" aria-hidden="true" />
      <span className="deck-hold-fill" style={{ width: pct + "%" }} />
      <Icon name="hazard" />
      <span className="deck-label">{label}</span>
      <span className="deck-state mono">{msg || hint}</span>
    </button>
  );
}
