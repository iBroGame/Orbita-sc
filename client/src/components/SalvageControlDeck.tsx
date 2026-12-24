import { useEffect, useRef, useState } from "react";
import { buildBridgeWsUrl, resolveSc50Action } from "@shared/telemetry50";
import { SALVAGE_DECK_ACTIONS, SALVAGE_DECK_GROUPS, type SalvageDeckAction, type SalvageDeckGroup } from "@shared/salvageDeck";
import { BRAND_LABELS, type ShipBrand } from "@shared/shipBrand";
import { useI18n } from "../i18n";

type LinkState = "demo" | "connecting" | "connected" | "disconnected";

const LS_HOST = "orbita_bridge_host";
const LS_TOKEN = "orbita_bridge_token";
const LS_AUTO = "orbita_bridge_auto";

const TXT = {
  ru: {
    title: "Пульт сальважа",
    groups: { mode: "РЕЖИМ", modifiers: "МОДИФИКАТОРЫ / ГОЛОВКИ", beams: "ЛУЧИ", gimbal: "ПОДВЕС" },
    demo: "ДЕМО",
    live: "МОСТ 5.0",
    offline: "МОСТ НЕ В СЕТИ",
    connecting: "СВЯЗЬ…",
    note: "Команды — официальные SC 5.0 TriggerGameAction. Запуск самих лучей (ЛКМ) и выгрузка буфера в API не передаются.",
    demoNote: "Демо: команды не уходят в игру. Подключи мост 5.0 в настройках «Полёта».",
  },
  en: {
    title: "Salvage control deck",
    groups: { mode: "MODE", modifiers: "MODIFIERS / HEADS", beams: "BEAMS", gimbal: "GIMBAL" },
    demo: "DEMO",
    live: "BRIDGE 5.0",
    offline: "BRIDGE OFFLINE",
    connecting: "LINK…",
    note: "Commands are official SC 5.0 TriggerGameAction IDs. Firing the beams (LMB) and buffer unloading are not exposed by the API.",
    demoNote: "Demo: commands are not sent to the game. Connect the 5.0 bridge in Flight settings.",
  },
} as const;

function SalvageIcon({ name }: { name: SalvageDeckAction["icon"] }) {
  const p = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className: "deck-ico" };
  switch (name) {
    case "mode":
      return (<svg {...p}><path d="M6 4v7l4 4M18 4v7l-4 4" /><path d="M10 15h4M12 15v5M8 20h8" /></svg>);
    case "modLeft":
      return (<svg {...p}><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><path d="M8 12H4m0 0l2-2m-2 2l2 2" /></svg>);
    case "modRight":
      return (<svg {...p}><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><path d="M16 12h4m0 0l-2-2m2 2l-2 2" /></svg>);
    case "modStruct":
      return (<svg {...p}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></svg>);
    case "beamPlus":
      return (<svg {...p}><path d="M12 3v6M12 15v6" /><path d="M8 6l4-3 4 3M8 18l4 3 4-3" /><path d="M4 12h16" opacity=".5" /></svg>);
    case "beamMinus":
      return (<svg {...p}><path d="M12 3v6M12 15v6" /><path d="M8 6l4 3 4-3M8 18l4-3 4 3" /><path d="M4 12h16" opacity=".5" /></svg>);
    case "axis":
      return (<svg {...p}><path d="M4 12h16M12 4v16" /><path d="M17 9l3 3-3 3M7 9l-3 3 3 3" /><path d="M9 7l3-3 3 3M9 17l3 3 3-3" opacity=".5" /></svg>);
    case "gimbal":
      return (<svg {...p}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 4v2M12 18v2M4 12h2M18 12h2" /></svg>);
    case "gimbalReset":
      return (<svg {...p}><path d="M4 12a8 8 0 1 0 2.5-5.8" /><path d="M4 4v5h5" /><circle cx="12" cy="12" r="2" /></svg>);
  }
}

export function SalvageControlDeck({ brand, ship, onLocal }: { brand: ShipBrand; ship: string; onLocal?: (action: string) => void }) {
  const { lang } = useI18n();
  const L = TXT[lang === "ru" ? "ru" : "en"];
  const [link, setLink] = useState<LinkState>("demo");
  const [log, setLog] = useState("");
  const [lastAction, setLastAction] = useState<string | null>(null);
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

  function send(action: string) {
    setLastAction(action);
    onLocal?.(action);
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
    <section className="deck salvage-deck" data-testid="salvage-control-deck" data-brand={brand}>
      <div className="mine-deck-head">
        <span className="mine-deck-title">
          <span className="ck-brand-badge mono">{BRAND_LABELS[brand]}</span>
          {L.title} <small className="mono" style={{ color: "var(--muted)", fontWeight: 400 }}>· {ship}</small>
        </span>
        <span className={"mine-deck-link mono " + linkCls} data-testid="salvage-deck-link"><i /> {linkText}</span>
      </div>
      {SALVAGE_DECK_GROUPS.map((g: SalvageDeckGroup) => {
        const items = SALVAGE_DECK_ACTIONS.filter((a) => a.group === g);
        return (
          <div key={g} className="salvage-deck-group" data-testid={"salvage-group-" + g}>
            <span className="deck-group-lbl mono">{L.groups[g]}</span>
            <div className={"deck-grid salvage-grid n" + items.length}>
              {items.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={lastAction === a.id ? "deck-tile is-on" : "deck-tile"}
                  data-testid={"salvage-act-" + a.id}
                  data-action={a.id}
                  onClick={() => send(a.id)}
                >
                  <i className="deck-led" aria-hidden="true" />
                  <SalvageIcon name={a.icon} />
                  <span className="deck-label">{lang === "ru" ? a.ru : a.en}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="mine-deck-log mono" data-testid="salvage-deck-log">{log}</div>
      <p className="mine-deck-note">{L.note}{link !== "connected" ? " " + L.demoNote : ""}</p>
    </section>
  );
}
