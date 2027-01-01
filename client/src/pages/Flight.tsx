import { useEffect, useRef, useState } from "react";
import {
  BRAND_LABELS,
  DECK_GROUPS,
  DEMO_SHIPS,
  deckContextKey,
  detectShipBrand,
  nextDeckGroup,
  type DeckGroup,
  type ShipBrand,
} from "@shared/shipBrand";
import "../mfd-v12.css";
import {
  applyMfdAction,
  INITIAL_MFD_SHIP,
  type MfdActionId,
  type MfdShipState,
  POWER_RAILS,
  keyResultText,
  type KeyCommand,
  powerCommand,
  applyMasterMode,
  masterModePower,
  type MasterMode,
  toggleRail,
  type PowerRail,
  HAZARD_HOLD_MS,
  shouldTriggerHold,
  MODE_SLIDER_MIN_DRAG_PX,
  resolveModeSliderRelease,
  type HazardAction,
  type PowerState,
  shouldShowWifiHint,
  lunaClipUrl,
  type LunaVoiceKey,
} from "@shared/mfd";
import {
  buildBridgeWsUrl,
  resolveSc50Action,
  type NormalizedTelemetryPacket,
  type NormalizedVehiclePower,
} from "@shared/telemetry50";
import { ShipSilhouette } from "../components/ShipSilhouette";
import {
  applyCmSample,
  cmDisplay,
  demoCmDisplay,
  EMPTY_CM_PEAK,
  type CmPeakState,
} from "@shared/countermeasures";
import {
  LIVE_DASH,
  liveKnown,
  markSeen,
  showBool,
  showNum,
  showText,
  type LiveSeen,
} from "@shared/liveView";
import {
  contractTimeLeftSec,
  formatDistance,
  formatEta,
  pickCockpitAlert,
  quantumProgressVisible,
  doorAlertCondition,
  stepDoorAlert,
  doorAlertVisible,
  takeDoorAnnouncement,
  EMPTY_DOOR_ALERT,
  DOOR_ALERT_DEBOUNCE_MS,
  type DoorAlertState,
} from "@shared/flightAlerts";
import { money } from "../format";
import { ActionMapsImport, loadStoredBindings } from "../components/ActionMapsImport";
import { HaulingChecklist } from "../components/HaulingChecklist";
import { LunaVoicePanel, LunaSlowBrainSettings } from "../components/LunaVoicePanel";
import { lunaAnyClipUrl, type LunaAnyClipKey, type LunaVoiceAction } from "@shared/lunaVoice";
import { loadSlowBrainConfig, saveSlowBrainConfig, type SlowBrainConfig } from "../luna/slowBrain";
import { useI18n } from "../i18n";

type BridgeMode = "demo" | "bridge";
type BridgeStatus = "demo" | "disconnected" | "connecting" | "connected";
type BridgeGameStatus = "demo" | "connected" | "waiting_for_game" | "auth_error" | "connecting" | "disconnected" | "rate_limited";

const LS_BRIDGE_HOST = "orbita_bridge_host";
const LS_BRIDGE_TOKEN = "orbita_bridge_token";
const LS_BRIDGE_AUTO = "orbita_bridge_auto";
const LS_LUNA_VOICE = "orbita_luna_voice_v1";

function readInitialBridgeConfig(): { host: string; token: string; autoConnect: boolean } {
  if (typeof window === "undefined") return { host: "192.168.1.100:2943", token: "", autoConnect: false };
  try {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get("token")?.trim() || "";
    const urlHost = params.get("bridge")?.trim() || "";
    if (urlToken) {
      const host = urlHost || (window.location.protocol === "http:" && window.location.host ? window.location.host : localStorage.getItem(LS_BRIDGE_HOST) || "127.0.0.1:2943");
      localStorage.setItem(LS_BRIDGE_HOST, host);
      localStorage.setItem(LS_BRIDGE_TOKEN, urlToken);
      localStorage.setItem(LS_BRIDGE_AUTO, "1");
      return { host, token: urlToken, autoConnect: true };
    }
    const savedHost = localStorage.getItem(LS_BRIDGE_HOST) || "192.168.1.100:2943";
    const savedToken = localStorage.getItem(LS_BRIDGE_TOKEN) || "";
    const savedAuto = localStorage.getItem(LS_BRIDGE_AUTO) === "1" && Boolean(savedHost);
    return { host: savedHost, token: savedToken, autoConnect: savedAuto };
  } catch {
    return { host: "192.168.1.100:2943", token: "", autoConnect: false };
  }
}
type AlertLevel = "info" | "warn" | "crit" | "ok";

interface ActorTelemetry {
  hp: number;
  o2: number;
  water: number;
  food: number;
  bpm: number;
  tempC: number;
  balance: number;
  sessionProfit: number;
  crimeStat: number;
  location: string;
  contract: string;
}

interface DebugTelemetry {
  clientFps: number;
  serverFps: number;
  pingMs: number;
  shard: string;
}

interface LunaAlert {
  id: string;
  time: string;
  level: AlertLevel;
  text: string;
}

const INITIAL_ACTOR: ActorTelemetry = {
  hp: 100,
  o2: 99,
  water: 82,
  food: 76,
  bpm: 74,
  tempC: 21.4,
  balance: 2_485_600,
  sessionProfit: 135_000,
  crimeStat: 0,
  location: "Stanton · Crusader · Yela Orbit",
  contract: "VHRT Group Bounty — Yela Belt",
};

const INITIAL_DEBUG: DebugTelemetry = {
  clientFps: 78,
  serverFps: 29.4,
  pingMs: 38,
  shard: "eu-w1-042",
};

function nowStamp() {
  return new Date().toISOString().slice(11, 19);
}

function shieldColor(pct: number): string {
  if (pct <= 25) return "#ff4d4f";
  if (pct <= 55) return "#f5a623";
  return "#38d6f5";
}

export function FlightPage() {
  const { t, lang } = useI18n();
  const [initialBridge] = useState(() => readInitialBridgeConfig());
  const [mode, setMode] = useState<BridgeMode>(initialBridge.autoConnect ? "bridge" : "demo");
  const [wsUrl, setWsUrl] = useState(initialBridge.host);
  const [bridgePin, setBridgePin] = useState(initialBridge.token);
  const [status, setStatus] = useState<BridgeStatus>(initialBridge.autoConnect ? "connecting" : "demo");
  const [bridgeGameStatus, setBridgeGameStatus] = useState<BridgeGameStatus>("waiting_for_game");
  const [bridgeSource, setBridgeSource] = useState<"sc50" | "demo">("sc50");
  const lastAnnRef = useRef<string>("");
  const [ship, setShip] = useState<MfdShipState>(INITIAL_MFD_SHIP);
  const [actor, setActor] = useState<ActorTelemetry>(INITIAL_ACTOR);
  const [liveOperatorMode, setLiveOperatorMode] = useState<string | null>(null);
  const [turretIndex, setTurretIndex] = useState(0);
  const [dbg, setDbg] = useState<DebugTelemetry>(INITIAL_DEBUG);
  const [voiceOn, setVoiceOn] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_LUNA_VOICE) === "1";
    } catch {
      return false;
    }
  });
  const voiceOnRef = useRef<boolean>(voiceOn);
  voiceOnRef.current = voiceOn;
  const lunaAudioRef = useRef<HTMLAudioElement | null>(null);
  const lunaCooldownRef = useRef<Record<string, number>>({});
  const [slowBrain, setSlowBrain] = useState<SlowBrainConfig>(() => loadSlowBrainConfig());
  function updateSlowBrain(next: SlowBrainConfig) {
    setSlowBrain(next);
    saveSlowBrainConfig(next);
  }
  const [wsFailCount, setWsFailCount] = useState(0);
  const [netConnType, setNetConnType] = useState<string | null>(() => {
    try {
      return (navigator as unknown as { connection?: { type?: string } }).connection?.type ?? null;
    } catch {
      return null;
    }
  });
  const wasConnectedRef = useRef(false);
  const cruiseHoldUntilRef = useRef(0);
  const [testMissileAlert, setTestMissileAlert] = useState<"lock" | "incoming" | null>(null);
  const testMissileTimerRef = useRef<number | null>(null);
  const [missileDismissed, setMissileDismissed] = useState(false);
  const [missileGraceVisible, setMissileGraceVisible] = useState(false);
  const missileGraceTimerRef = useRef<number | null>(null);
  // Door alert: exterior doors only, debounced, announced by Luna at most once per open event.
  const [liveExteriorDoorsOpen, setLiveExteriorDoorsOpen] = useState<boolean | null>(null);
  const doorAlertRef = useRef<DoorAlertState>(EMPTY_DOOR_ALERT);
  const [doorAlertReady, setDoorAlertReady] = useState(false);
  const prevTelemetryRef = useRef<{
    initialized: boolean;
    hullPct: number;
    shieldAvg: number;
    shieldsWereLow: boolean;
    masterMode: MasterMode;
    gearDown: boolean;
    cruiseOn: boolean;
    vtolOn: boolean;
    lightsOn: boolean;
    powerOn: boolean;
    quantum: string;
    misl: string;
    coupled?: boolean;
  }>({
    initialized: false,
    hullPct: INITIAL_MFD_SHIP.hullPct,
    shieldAvg: 100,
    shieldsWereLow: false,
    masterMode: INITIAL_MFD_SHIP.masterMode,
    gearDown: INITIAL_MFD_SHIP.gearDown,
    cruiseOn: INITIAL_MFD_SHIP.cruiseOn,
    vtolOn: INITIAL_MFD_SHIP.vtolOn,
    lightsOn: INITIAL_MFD_SHIP.lightsOn,
    powerOn: INITIAL_MFD_SHIP.powerOn,
    quantum: INITIAL_MFD_SHIP.quantum,
    misl: "",
  });
  const [power, setPower] = useState<PowerState>(() => masterModePower("SCM"));
  const [hasUnreadCrit, setHasUnreadCrit] = useState(false);
  const [showHauling, setShowHauling] = useState(false);
  const [showActionMaps, setShowActionMaps] = useState(false);
  const [actionMaps, setActionMaps] = useState(() => loadStoredBindings());
  const [alerts, setAlerts] = useState<LunaAlert[]>(() => [
    {
      id: "init-1",
      time: nowStamp(),
      level: "info",
      text: initialBridge.autoConnect
        ? (lang === "ru" ? "Луна: жду телеметрию Star Citizen 5.0." : "Luna: waiting for Star Citizen 5.0 telemetry.")
        : (lang === "ru" ? "Демо-режим. Луна в сети." : "Demo mode. Luna online."),
    },
  ]);
  const [cmdLog, setCmdLog] = useState<string[]>([`[${nowStamp()}] ${initialBridge.autoConnect ? "LINK: BRIDGE_5.0" : "LINK: DEMO_MFD @ 20Hz"}`]);
  const wsRef = useRef<WebSocket | null>(null);
  const wantBridgeRef = useRef<boolean>(initialBridge.autoConnect);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const wsUrlRef = useRef<string>(wsUrl);
  const bridgePinRef = useRef<string>(bridgePin);
  wsUrlRef.current = wsUrl;
  bridgePinRef.current = bridgePin;

  const [livePowerState, setLivePowerState] = useState<NormalizedVehiclePower | null>(null);
  const [liveAnnunciators, setLiveAnnunciators] = useState<Record<string, string> | null>(null);
  const [liveSignatures, setLiveSignatures] = useState<{ ir?: number; em?: number; cs?: number } | null>(null);
  const [, setLiveHasPowerPips] = useState<boolean>(false);
  // v1.2.9: ATC tile = takeoff / landing clearance (same key in SC).
  const [liveLanded, setLiveLanded] = useState<boolean | null>(null);
  const [atcSent, setAtcSent] = useState(false);
  const atcTimerRef = useRef<number | null>(null);
  // v1.2.10: contract objectives, quantum progress, game clock (all from telemetry only).
  const [contractX, setContractX] = useState<{ objective?: string; done?: number; total?: number; endsAtMs?: number }>({});
  const [qtX, setQtX] = useState<{ state?: string; dest?: string; spool?: number; cal?: number; eta?: number; remainingM?: number }>({});
  const [gameTimeMs, setGameTimeMs] = useState<number | null>(null);
  const missileVibeRef = useRef<number | null>(null);
  // v1.2.9: which fields arrived from live SC 5.0 telemetry (live mode shows "—" until then).
  const [liveSeen, setLiveSeen] = useState<LiveSeen>({});
  // v1.2.9: observed countermeasure peak per ship (API has no capacity field).
  const [cmPeak, setCmPeak] = useState<CmPeakState>(EMPTY_CM_PEAK);
  const [liveWeaponsSummary, setLiveWeaponsSummary] = useState<{ total: number; powered: number; ready: number } | null>(null);

  /** v1.2.14: Play offline pre-rendered Luna voice clip (./audio/luna/{ru|en}/{key}.mp3). */
  function playLunaClip(key: LunaVoiceKey, opts?: { force?: boolean; cooldownMs?: number }) {
    if (!opts?.force && !voiceOnRef.current) return;
    if (typeof window === "undefined" || typeof Audio === "undefined") return;
    const cd = opts?.cooldownMs ?? 0;
    const now = Date.now();
    if (cd > 0) {
      const last = lunaCooldownRef.current[key] ?? 0;
      if (now - last < cd) return;
    }
    lunaCooldownRef.current[key] = now;
    try {
      if (lunaAudioRef.current) {
        lunaAudioRef.current.pause();
        lunaAudioRef.current.currentTime = 0;
      }
      const audio = new Audio(lunaClipUrl(lang, key));
      audio.preload = "auto";
      lunaAudioRef.current = audio;
      const p = audio.play();
      if (p && typeof p.catch === "function") p.catch(() => { /* ignore autoplay block */ });
    } catch {
      // ignore audio errors
    }
  }

  /** Play any Luna voice clip (alert or live dialog) with reliable onEnded callback for echo gating. */
  function playLunaAnyClip(key: LunaAnyClipKey, onEnded?: () => void) {
    if (!voiceOnRef.current || typeof window === "undefined" || typeof Audio === "undefined") {
      onEnded?.();
      return;
    }
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      onEnded?.();
    };
    try {
      if (lunaAudioRef.current) {
        lunaAudioRef.current.onended = null;
        lunaAudioRef.current.onerror = null;
        lunaAudioRef.current.pause();
        lunaAudioRef.current.currentTime = 0;
      }
      const audio = new Audio(lunaAnyClipUrl(lang, key));
      audio.preload = "auto";
      audio.onended = done;
      audio.onerror = done;
      lunaAudioRef.current = audio;
      const p = audio.play();
      if (p && typeof p.catch === "function") p.catch(done);
    } catch {
      done();
    }
  }

  function stopLunaAudio() {
    if (lunaAudioRef.current) {
      lunaAudioRef.current.onended = null;
      lunaAudioRef.current.pause();
      lunaAudioRef.current.currentTime = 0;
    }
  }

  function handleLunaVoiceAction(act: LunaVoiceAction) {
    if (act.kind === "key") {
      if (act.command === "cm_decoy") {
        setShip((s) => ({ ...s, decoy: Math.max(0, s.decoy - 1) }));
      } else if (act.command === "cm_noise") {
        setShip((s) => ({ ...s, noise: Math.max(0, s.noise - 1) }));
      }
      sendKey(act.command, { silent: true });
      return;
    }
    trigger(act.action, { silent: true });
  }

  function toggleLunaVoice() {
    setVoiceOn((prev) => {
      const next = !prev;
      voiceOnRef.current = next;
      try {
        localStorage.setItem(LS_LUNA_VOICE, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (next) {
        playLunaClip("voice_on", { force: true });
      } else if (lunaAudioRef.current) {
        try {
          lunaAudioRef.current.pause();
          lunaAudioRef.current.currentTime = 0;
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  }

  function triggerTestMissileAlert() {
    setMissileDismissed(false);
    setTestMissileAlert("incoming");
    playLunaClip("missile_incoming", { force: voiceOnRef.current });
    pushAlert("crit", L.alertMissile);
    if (testMissileTimerRef.current !== null) window.clearTimeout(testMissileTimerRef.current);
    testMissileTimerRef.current = window.setTimeout(() => {
      setTestMissileAlert(null);
    }, 8000);
  }

  useEffect(() => {
    const conn = (navigator as unknown as { connection?: { type?: string; addEventListener?: (e: string, cb: () => void) => void; removeEventListener?: (e: string, cb: () => void) => void } }).connection;
    if (!conn || typeof conn.addEventListener !== "function") return;
    const onChange = () => setNetConnType(conn.type ?? null);
    conn.addEventListener("change", onChange);
    return () => conn.removeEventListener?.("change", onChange);
  }, []);

  function pushAlert(level: AlertLevel, text: string) {
    setAlerts((prev) => [{ id: `a-${Date.now()}-${Math.random()}`, time: nowStamp(), level, text }, ...prev].slice(0, 8));
    if ((level === "crit" || level === "warn") && mfdScreenRef.current !== "comms" && deckGroupRef.current !== "luna") setHasUnreadCrit(true);
  }

  function pushLog(line: string) {
    setCmdLog((prev) => [`[${nowStamp()}] ${line}`, ...prev].slice(0, 12));
  }


  useEffect(() => {
    if (mode !== "demo") return;
    setStatus("demo");
    const id = window.setInterval(() => {
      setDbg((d) => ({
        ...d,
        clientFps: Math.max(58, Math.min(96, Math.round(d.clientFps + (Math.random() - 0.5) * 4))),
        serverFps: Math.max(18, Math.min(30, Math.round((d.serverFps + (Math.random() - 0.5) * 0.6) * 10) / 10)),
        pingMs: Math.max(24, Math.min(62, Math.round(d.pingMs + (Math.random() - 0.5) * 3))),
      }));
      setShip((s) => ({
        ...s,
        shields: {
          front: Math.min(100, s.shields.front + (s.powerOn ? 1 : 0)),
          rear: Math.min(100, s.shields.rear + (s.powerOn ? 1 : 0)),
          left: Math.min(100, s.shields.left + (s.powerOn ? 1 : 0)),
          right: Math.min(100, s.shields.right + (s.powerOn ? 1 : 0)),
        },
      }));
    }, 1800);
    return () => window.clearInterval(id);
  }, [mode]);

  function clearReconnectTimer() {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }

  function scheduleReconnect() {
    clearReconnectTimer();
    if (!wantBridgeRef.current) return;
    const delays = [1000, 2000, 3000, 5000];
    const delay = delays[Math.min(reconnectAttemptRef.current, delays.length - 1)];
    reconnectAttemptRef.current += 1;
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      if (!wantBridgeRef.current) return;
      const st = wsRef.current?.readyState;
      if (st === WebSocket.OPEN || st === WebSocket.CONNECTING) return;
      connectBridge(wsUrlRef.current, bridgePinRef.current);
    }, delay);
  }

  function triggerInstantReconnect() {
    if (!wantBridgeRef.current) return;
    const st = wsRef.current?.readyState;
    if (st === WebSocket.OPEN || st === WebSocket.CONNECTING) return;
    clearReconnectTimer();
    reconnectAttemptRef.current = 0;
    connectBridge(wsUrlRef.current, bridgePinRef.current);
  }

  useEffect(() => {
    if (initialBridge.autoConnect) {
      connectBridge(initialBridge.host, initialBridge.token);
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") triggerInstantReconnect();
    };
    const onFocus = () => triggerInstantReconnect();
    const onOnline = () => triggerInstantReconnect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    return () => {
      wantBridgeRef.current = false;
      clearReconnectTimer();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchMode(next: BridgeMode) {
    if (next === "demo") {
      setShip(INITIAL_MFD_SHIP);
      setActor(INITIAL_ACTOR);
      setDbg(INITIAL_DEBUG);
      wantBridgeRef.current = false;
      clearReconnectTimer();
      try { localStorage.setItem(LS_BRIDGE_AUTO, "0"); } catch { /* ignore */ }
      wsRef.current?.close();
      wsRef.current = null;
      setMode("demo");
      setStatus("demo");
      pushLog("MODE: DEMO");
    } else {
      setLiveSeen({});
      setCmPeak(EMPTY_CM_PEAK);
      setMode("bridge");
      setStatus("disconnected");
      pushLog(`MODE: BRIDGE_5.0 (${wsUrl})`);
    }
  }

  function applyTelemetryPacket(pkt: NormalizedTelemetryPacket) {
    setBridgeSource(pkt.source);
    if (pkt.source === "sc50") setBridgeGameStatus("connected");
    else setBridgeGameStatus("demo");
    const livePacket = pkt.source === "sc50";
    if (typeof pkt.gameTimeMs === "number" && pkt.gameTimeMs > 0) setGameTimeMs(pkt.gameTimeMs);
    const seenNow: Array<string | false> = [];

    if (pkt.vehicle) {
      const v = pkt.vehicle;
      setLiveExteriorDoorsOpen(typeof v.exteriorDoorsOpen === "boolean" ? v.exteriorDoorsOpen : null);
      setShip((prev) => ({
        ...prev,
        shipName: v.shipName ?? prev.shipName,
      }));
      setLiveManufacturer(v.manufacturer ?? null);
      if (livePacket) {
        seenNow.push(
          Boolean(v.shipName) && "shipName",
          typeof v.hullPct === "number" && "hullPct",
          Boolean(v.shields) && "shields",
          Boolean(v.masterMode) && "masterMode",
          typeof v.cruiseOn === "boolean" && "cruiseOn",
          Boolean(v.quantum) && "quantum",
          typeof v.speedMs === "number" && "speedMs",
          typeof v.hydroFuelPct === "number" && "hydroFuelPct",
          typeof v.qtFuelPct === "number" && "qtFuelPct",
          typeof v.doorsOpen === "boolean" && "doorsOpen",
          typeof v.exteriorLocked === "boolean" && "exteriorLocked",
          typeof v.lightsOn === "boolean" && "lightsOn",
          typeof v.powerOn === "boolean" && "powerOn",
          typeof v.gearDown === "boolean" && "gearDown",
          typeof v.vtolOn === "boolean" && "vtolOn",
        );
        if (typeof v.isLanded === "boolean") setLiveLanded(v.isLanded);
        if (typeof v.decoy === "number" || typeof v.noise === "number" || v.shipName || v.className) {
          const shipKey = v.className || v.shipName || null;
          setCmPeak((prev) => applyCmSample(prev, { shipKey, decoy: v.decoy, noise: v.noise }));
        }
      }
      setShip((prev) => ({ ...prev,
        hullPct: v.hullPct ?? prev.hullPct,
        shields: v.shields
          ? { front: v.shields.front, rear: v.shields.rear, left: v.shields.left, right: v.shields.right }
          : prev.shields,
        masterMode: v.masterMode ?? prev.masterMode,
        cruiseOn: typeof v.cruiseOn === "boolean" && (Date.now() >= cruiseHoldUntilRef.current || v.cruiseOn === prev.cruiseOn) ? v.cruiseOn : prev.cruiseOn,
        lagPips: typeof v.lagPips === "boolean" ? v.lagPips : prev.lagPips,
        staggeredFire: typeof v.staggeredFire === "boolean" ? v.staggeredFire : prev.staggeredFire,
        quantum: v.quantum ?? prev.quantum,
        quantumDestination: v.quantumDestination,
        speedMs: v.speedMs ?? prev.speedMs,
        hydroFuelPct: v.hydroFuelPct ?? prev.hydroFuelPct,
        qtFuelPct: v.qtFuelPct ?? prev.qtFuelPct,
        doorsOpen: v.doorsOpen ?? prev.doorsOpen,
        exteriorLocked: v.exteriorLocked ?? prev.exteriorLocked,
        lightsOn: v.lightsOn ?? prev.lightsOn,
        powerOn: v.powerOn ?? prev.powerOn,
        enginesOn: v.enginesOn ?? prev.enginesOn,
        gearDown: v.gearDown ?? prev.gearDown,
        vtolOn: v.vtolOn ?? prev.vtolOn,
        decoy: v.decoy ?? prev.decoy,
        noise: v.noise ?? prev.noise,
      }));

      // v1.2.14: Luna voice alerts on live/demo telemetry transitions with cooldowns
      {
        const prevT = prevTelemetryRef.current;
        const curHull = typeof v.hullPct === "number" ? v.hullPct : prevT.hullPct;
        const curShieldAvg = v.shields
          ? Math.round((v.shields.front + v.shields.rear + v.shields.left + v.shields.right) / 4)
          : prevT.shieldAvg;
        const curMisl = String(v.annunciators?.misl || "");
        const curCoupled = typeof (v as unknown as { coupled?: boolean }).coupled === "boolean"
          ? (v as unknown as { coupled?: boolean }).coupled
          : prevT.coupled;

        if (prevT.initialized) {
          if (curHull === 0 && prevT.hullPct > 0) {
            playLunaClip("ship_destroyed", { cooldownMs: 12000 });
          } else if (curHull > 0 && curHull < 30 && prevT.hullPct >= 30) {
            playLunaClip("hull_crit", { cooldownMs: 12000 });
          } else if (curHull >= 30 && curHull < 75 && prevT.hullPct >= 75) {
            playLunaClip("hull_warn", { cooldownMs: 12000 });
          } else if (prevT.hullPct - curHull >= 5 && curHull > 0) {
            playLunaClip("under_attack", { cooldownMs: 10000 });
          }

          if (curMisl !== prevT.misl) {
            if (curMisl.includes("MAJOR")) playLunaClip("missile_incoming", { cooldownMs: 8000 });
            else if (curMisl.includes("MINOR")) playLunaClip("missile_lock", { cooldownMs: 8000 });
          }

          if (v.shields) {
            if (curShieldAvg === 0 && prevT.shieldAvg > 0) {
              playLunaClip("shields_down", { cooldownMs: 12000 });
            } else if (curShieldAvg > 0 && curShieldAvg < 25 && prevT.shieldAvg >= 25) {
              playLunaClip("shields_low", { cooldownMs: 12000 });
            } else if (curShieldAvg >= 98 && prevT.shieldsWereLow) {
              playLunaClip("shields_full", { cooldownMs: 12000 });
            }
          }

          if (v.masterMode && v.masterMode !== prevT.masterMode) {
            playLunaClip(v.masterMode === "SCM" ? "mode_scm" : "mode_nav", { cooldownMs: 1500 });
          }
          if (typeof v.gearDown === "boolean" && v.gearDown !== prevT.gearDown) {
            playLunaClip(v.gearDown ? "gear_down" : "gear_up", { cooldownMs: 1500 });
          }
          if (typeof v.vtolOn === "boolean" && v.vtolOn !== prevT.vtolOn) {
            playLunaClip(v.vtolOn ? "vtol_on" : "vtol_off", { cooldownMs: 1500 });
          }
          if (typeof v.lightsOn === "boolean" && v.lightsOn !== prevT.lightsOn) {
            playLunaClip(v.lightsOn ? "lights_on" : "lights_off", { cooldownMs: 1500 });
          }
          if (typeof v.powerOn === "boolean" && v.powerOn !== prevT.powerOn) {
            playLunaClip(v.powerOn ? "power_on" : "power_off", { cooldownMs: 1500 });
          }
          if (typeof curCoupled === "boolean" && typeof prevT.coupled === "boolean" && curCoupled !== prevT.coupled) {
            playLunaClip(curCoupled ? "coupled_on" : "coupled_off", { cooldownMs: 1500 });
          }
          if (v.quantum && v.quantum !== prevT.quantum) {
            if (v.quantum === "SPOOLING") playLunaClip("qt_spool", { cooldownMs: 4000 });
            else if (v.quantum === "ENGAGED") playLunaClip("qt_engaged", { cooldownMs: 4000 });
            else if (v.quantum === "READY" && (prevT.quantum === "SPOOLING" || prevT.quantum === "ENGAGED")) playLunaClip("qt_ready", { cooldownMs: 4000 });
          }
          if (typeof v.hydroFuelPct === "number" && v.hydroFuelPct < 20) {
            playLunaClip("fuel_low", { cooldownMs: 15000 });
          }
          if (typeof v.qtFuelPct === "number" && v.qtFuelPct < 20) {
            playLunaClip("qfuel_low", { cooldownMs: 15000 });
          }
          if (typeof v.decoy === "number" || typeof v.noise === "number") {
            const minCm = Math.min(typeof v.decoy === "number" ? v.decoy : 99, typeof v.noise === "number" ? v.noise : 99);
            if (minCm === 0) playLunaClip("cm_empty", { cooldownMs: 12000 });
            else if (minCm <= 2) playLunaClip("cm_low", { cooldownMs: 12000 });
          }
        }

        prevTelemetryRef.current = {
          initialized: true,
          hullPct: curHull,
          shieldAvg: curShieldAvg,
          shieldsWereLow: curShieldAvg < 60 ? true : curShieldAvg >= 98 ? false : prevT.shieldsWereLow,
          masterMode: v.masterMode ?? prevT.masterMode,
          gearDown: typeof v.gearDown === "boolean" ? v.gearDown : prevT.gearDown,
          cruiseOn: typeof v.cruiseOn === "boolean" ? v.cruiseOn : prevT.cruiseOn,
          vtolOn: typeof v.vtolOn === "boolean" ? v.vtolOn : prevT.vtolOn,
          lightsOn: typeof v.lightsOn === "boolean" ? v.lightsOn : prevT.lightsOn,
          powerOn: typeof v.powerOn === "boolean" ? v.powerOn : prevT.powerOn,
          quantum: v.quantum ?? prevT.quantum,
          misl: curMisl,
          coupled: curCoupled,
        };
      }

      if (v.powerState) {
        const ps = v.powerState;
        setLivePowerState(ps);
        setPower((prev) => ({
          ...prev,
          rails: {
            ...prev.rails,
            weapons: { ...prev.rails.weapons, on: ps.weapons },
            engines: { ...prev.rails.engines, on: ps.engines },
            shields: { ...prev.rails.shields, on: ps.shieldGenerators },
            coolers: { ...prev.rails.coolers, on: ps.coolers },
            radar: { ...prev.rails.radar, on: ps.sensors },
            lifeSupport: { ...prev.rails.lifeSupport, on: ps.lifeSupport },
            quantum: { ...prev.rails.quantum, on: ps.powerplants },
          },
        }));
      }

      if (v.powerPool && typeof v.powerPool.max === "number" && v.powerPool.max > 0) {
        const pool = v.powerPool;
        setLiveHasPowerPips(true);
        setPower((prev) => {
          const nextRails = { ...prev.rails };
          if (pool.rails) {
            for (const rail of POWER_RAILS) {
              const incoming = pool.rails[rail];
              if (!incoming) continue;
              const cur = nextRails[rail];
              const nextMax = typeof incoming.max === "number" && incoming.max > 0 ? Math.round(incoming.max) : cur.max;
              const nextPips = typeof incoming.pips === "number" ? Math.max(0, Math.min(nextMax, Math.round(incoming.pips))) : Math.min(cur.pips, nextMax);
              nextRails[rail] = {
                max: nextMax,
                pips: nextPips,
                on: typeof incoming.on === "boolean" ? incoming.on : cur.on,
              };
            }
          }
          return { pool: Math.round(pool.max), rails: nextRails };
        });
      } else if (pkt.source === "sc50") {
        setLiveHasPowerPips(false);
      }

      if (v.signatures) {
        setLiveSignatures(v.signatures);
      } else if (pkt.source === "sc50") {
        setLiveSignatures(null);
      }

      setLiveAnnunciators(v.annunciators ?? null);
      setQtX({
        state: v.quantumState,
        dest: v.quantumDestination,
        spool: v.quantumSpoolPct,
        cal: v.quantumCalibrationPct,
        eta: v.quantumEtaSec,
        remainingM: v.quantumRemainingM,
      });
      setLiveWeaponsSummary(v.weaponsSummary ?? null);

      if (v.annunciators) {
        const sigKey = `${v.annunciators.misl || ""}|${v.annunciators.hit || ""}|${v.annunciators.prox || ""}`;
        if (sigKey !== lastAnnRef.current) {
          lastAnnRef.current = sigKey;
          if (v.annunciators.misl?.includes("MAJOR")) pushAlert("crit", "MISSILE WARNING · SC 5.0");
          else if (v.annunciators.hit?.includes("MAJOR")) pushAlert("crit", t.flight.msgShieldBreach);
        }
      }
    }

    if (pkt.actor) {
      const a = pkt.actor;
      setActor((prev) => ({
        ...prev,
        hp: a.hp ?? prev.hp,
        o2: a.o2 ?? prev.o2,
        water: a.water ?? prev.water,
        food: a.food ?? prev.food,
        bpm: a.bpm ?? prev.bpm,
        tempC: a.tempC ?? prev.tempC,
        balance: a.balance ?? prev.balance,
        crimeStat: a.crimeStat ?? prev.crimeStat,
        location: a.location ?? prev.location,
        contract:
          a.contractTracked === false
            ? ""
            : a.contractTracked === true
              ? (a.contract || prev.contract)
              : (a.contract ?? prev.contract),
      }));
      if (typeof a.operatorMode === "string") setLiveOperatorMode(a.operatorMode);
      if (a.contractTracked === false) {
        setContractX({});
      } else {
        setContractX((prev) => ({
          objective: a.contractObjective ?? (a.contractTracked === true ? prev.objective : a.contractObjective),
          done: a.contractObjectivesDone ?? prev.done,
          total: a.contractObjectivesTotal ?? prev.total,
          endsAtMs: a.contractEndsAtMs ?? prev.endsAtMs,
        }));
      }
      if (livePacket) {
        seenNow.push(
          typeof a.hp === "number" && "hp",
          typeof a.water === "number" && "water",
          typeof a.food === "number" && "food",
          typeof a.balance === "number" && "balance",
          typeof a.crimeStat === "number" && "crimeStat",
          typeof a.location === "string" && a.location.length > 0 && "location",
          (typeof a.contractTracked === "boolean" || typeof a.contract === "string") && "contract",
        );
      }
    }
    if (livePacket && pkt.debug) {
      const d = pkt.debug;
      seenNow.push(
        typeof d.clientFps === "number" && "clientFps",
        typeof d.serverFps === "number" && "serverFps",
        typeof d.pingMs === "number" && "pingMs",
      );
    }
    if (livePacket && seenNow.length) setLiveSeen((prev) => markSeen(prev, seenNow));

    if (pkt.debug) {
      const d = pkt.debug;
      setDbg((prev) => ({
        ...prev,
        clientFps: d.clientFps ?? prev.clientFps,
        serverFps: d.serverFps ?? prev.serverFps,
        pingMs: d.pingMs ?? prev.pingMs,
        shard: d.shard ?? prev.shard,
      }));
    }
  }

  function connectBridge(hostOverride?: string, tokenOverride?: string) {
    clearReconnectTimer();
    wantBridgeRef.current = true;
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    const targetHost = (hostOverride ?? wsUrl).trim();
    const targetToken = (tokenOverride ?? bridgePin).trim();
    try {
      localStorage.setItem(LS_BRIDGE_HOST, targetHost);
      localStorage.setItem(LS_BRIDGE_TOKEN, targetToken);
      localStorage.setItem(LS_BRIDGE_AUTO, "1");
    } catch {
      // ignore storage errors
    }
    const finalUrl = buildBridgeWsUrl(targetHost, targetToken);
    setStatus("connecting");
    pushLog(`WS -> ${targetHost}`);
    try {
      const ws = new WebSocket(finalUrl);
      wsRef.current = ws;
      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setWsFailCount(0);
        wasConnectedRef.current = true;
        setStatus("connected");
        pushLog("WS CONNECTED · BRIDGE READY");
        playLunaClip("bridge_connected", { cooldownMs: 5000 });
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, any>;
          if (msg.type === "telemetry") {
            applyTelemetryPacket(msg as NormalizedTelemetryPacket);
            return;
          }
          if (msg.type === "bridgeStatus") {
            if (msg.mode === "demo" || msg.mode === "sc50") setBridgeSource(msg.mode);
            if (typeof msg.gameStatus === "string") setBridgeGameStatus(msg.gameStatus as BridgeGameStatus);
            if (msg.authError) pushAlert("warn", String(msg.authError));
            if (typeof msg.updateNotice === "string" && msg.updateNotice) pushAlert("ok", msg.updateNotice);
            return;
          }
          if (msg.type === "keyResult") {
            pushLog(`RX [KEY] ${msg.command}: ${msg.status}${msg.key ? ` (${msg.key})` : ""}`);
            if (!msg.ok) pushAlert("warn", keyResultText(String(msg.command || ""), String(msg.status || ""), appLang));
            return;
          }
          if (msg.type === "actionResult") {
            pushLog(`RX [SC5.0] ${msg.action}: ${msg.status}${msg.message ? ` (${msg.message})` : ""}`);
            if (!msg.ok && msg.status && msg.status !== "OK") {
              pushAlert("warn", `${msg.action}: ${msg.status}`);
            }
            return;
          }
          // Backwards compatibility with raw partial telemetry objects
          if (msg.vehicle && typeof msg.vehicle === "object") {
            setShip((prev) => ({ ...prev, ...(msg.vehicle as Partial<MfdShipState>) }));
          }
          if (msg.actor && typeof msg.actor === "object") {
            setActor((prev) => ({ ...prev, ...(msg.actor as Partial<ActorTelemetry>) }));
          }
          if (msg.debug && typeof msg.debug === "object") {
            setDbg((prev) => ({ ...prev, ...(msg.debug as Partial<DebugTelemetry>) }));
          }
        } catch {
          // ignore
        }
      };
      ws.onerror = () => {
        setWsFailCount((c) => c + 1);
        setStatus("disconnected");
        pushLog("WS ERROR (check IP / PIN / Firewall)");
      };
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (wasConnectedRef.current) {
          wasConnectedRef.current = false;
          playLunaClip("bridge_lost", { cooldownMs: 6000 });
        } else {
          setWsFailCount((c) => c + 1);
        }
        setStatus((s) => (s === "demo" ? "demo" : "disconnected"));
        if (wantBridgeRef.current) scheduleReconnect();
      };
    } catch {
      setStatus("disconnected");
      pushLog("WS INVALID URL");
    }
  }

  function sendBridgeAction(rawAction: string, holdMs?: number): boolean {
    if (mode !== "bridge" || wsRef.current?.readyState !== WebSocket.OPEN) return false;
    // Send the UI action id as-is: the bridge resolves aliases and picks the explicit
    // open/close (deploy/retract, on/off, lock/unlock) command from live telemetry.
    const resolved = resolveSc50Action(rawAction, holdMs);
    const actionToSend = rawAction;
    const payload: Record<string, unknown> = { type: "TriggerGameAction", action: actionToSend };
    if (holdMs) payload.holdMs = holdMs;
    else if (resolved.ok && resolved.holdMs) payload.holdMs = resolved.holdMs;
    wsRef.current.send(JSON.stringify(payload));
    pushLog(`TX [SC5.0] ${actionToSend}${payload.holdMs ? ` (${payload.holdMs}ms)` : ""}`);
    return true;
  }

  function trigger(action: MfdActionId, opts?: { silent?: boolean }) {
    if (!opts?.silent) {
      if (action === "v_doors_open_all" || action === "v_doors_close_all") playLunaClip("doors_toggle", { cooldownMs: 1000 });
      else if (action === "v_radar_ping_hold") playLunaClip("radar_ping", { cooldownMs: 1500 });
      else if (action === "v_toggle_landing_gear") playLunaClip(ship.gearDown ? "gear_up" : "gear_down", { cooldownMs: 1200 });
      else if (action === "v_toggle_vtol") playLunaClip(ship.vtolOn ? "vtol_off" : "vtol_on", { cooldownMs: 1200 });
      else if (action === "v_lights_toggle") playLunaClip(ship.lightsOn ? "lights_off" : "lights_on", { cooldownMs: 1200 });
      else if (action === "v_power_toggle") playLunaClip(ship.powerOn ? "power_off" : "power_on", { cooldownMs: 1200 });
    }
    if (sendBridgeAction(action)) return;
    if (action === "v_master_mode_cycle") { setMaster(ship.masterMode === "SCM" ? "NAV" : "SCM"); return; }
    pushLog(`TX [DEMO] ${action}`);
    setShip((prev) => {
      const res = applyMfdAction(prev, action);
      if (res.alertKind === "gearWarn") pushAlert("warn", t.flight.msgGearWarn);
      if (res.alertKind === "atc") pushAlert("info", t.flight.msgAtc);
      if (res.alertKind === "ping") pushAlert("info", t.flight.msgPing);
      if (res.alertKind === "mobiglas") pushAlert("info", t.flight.msgMobiglas);
      return res.next;
    });
  }

  function sendPower(cmd: string) {
    if (sendBridgeAction(cmd)) return;
    pushLog(`TX [DEMO] ${cmd}`);
  }
  /** v1.2.13: one key press per tap via the bridge tray (stream-deck style). */
  function sendKey(command: KeyCommand, opts?: { silent?: boolean }) {
    if (!opts?.silent) {
      if (command === "power_reset") playLunaClip("power_balanced", { cooldownMs: 1200 });
      else if (command === "power_weapons") playLunaClip("power_weapons", { cooldownMs: 2500 });
      else if (command === "power_shields") playLunaClip("power_shields", { cooldownMs: 2500 });
      else if (command === "power_engines") playLunaClip("power_engines", { cooldownMs: 2500 });
    }
    if (mode === "bridge" && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "PressKey", command }));
      pushLog(`TX [KEY] ${command}`);
      return;
    }
    pushLog(`TX [DEMO] KEY ${command}`);
  }
  function railToggle(rail: PowerRail) {
    setPower((p) => toggleRail(p, rail));
    sendPower(powerCommand(rail, "TOGGLE"));
  }
  function setMaster(m: MasterMode) {
    const r = applyMasterMode(ship, m);
    setShip(r.ship);
    setPower(r.power);
    sendPower(r.command);
  }

  /** Drag toggle SCM <-> NAV: optimistic local switch + direct set command to SC 5.0. */
  function switchMasterBySlider(m: MasterMode) {
    if (m === ship.masterMode) return;
    setMaster(m);
    playLunaClip(m === "SCM" ? "mode_scm" : "mode_nav", { cooldownMs: 1000 });
    // Bring the mode panel forward so the pilot immediately sees the buttons of the new mode.
    deckManualRef.current = false;
    setDeckGroup("combat");
    pushAlert("info", m === "NAV" ? L.modeNavOn : L.modeScmOn);
  }


  const inRemoteTurret = liveOperatorMode === "TURRET" || (liveOperatorMode == null && turretIndex > 0);

  function turretEnterExit() {
    if (inRemoteTurret) {
      setTurretIndex(0);
      setLiveOperatorMode((m) => (m === "TURRET" ? "FLIGHT" : m));
      if (sendBridgeAction("turret_remote_exit")) return;
      pushLog("TX [DEMO] turret_remote_exit");
      return;
    }
    setTurretIndex(1);
    setLiveOperatorMode("TURRET");
    if (sendBridgeAction("v_enter_remote_turret_1")) return;
    pushLog("TX [DEMO] v_enter_remote_turret_1");
  }

  function turretNext() {
    const next = turretIndex >= 3 || turretIndex < 1 ? 1 : turretIndex + 1;
    setTurretIndex(next);
    setLiveOperatorMode("TURRET");
    const action = "v_enter_remote_turret_" + next;
    if (sendBridgeAction(action)) return;
    pushLog("TX [DEMO] " + action);
  }

  function togglePip() {
    const next = !ship.lagPips;
    setShip((prev) => ({ ...prev, lagPips: next }));
    if (sendBridgeAction("v_weapon_pip_toggle_lead_lag")) return;
    pushLog(`TX [DEMO] v_weapon_pip_toggle_lead_lag -> ${next ? "LAG" : "LEAD"}`);
  }

  function toggleStaggered() {
    const next = !ship.staggeredFire;
    setShip((prev) => ({ ...prev, staggeredFire: next }));
    if (sendBridgeAction("v_weapon_staggered_fire_toggle")) return;
    pushLog(`TX [DEMO] v_weapon_staggered_fire_toggle -> ${next ? "STAGGERED" : "SALVO"}`);
  }

  function toggleCruise() {
    const next = !ship.cruiseOn;
    cruiseHoldUntilRef.current = Date.now() + 900;
    setShip((prev) => ({ ...prev, cruiseOn: next }));
    setLiveSeen((prev) => (prev.cruiseOn ? prev : { ...prev, cruiseOn: true }));
    playLunaClip(next ? "autopilot_on" : "autopilot_off", { cooldownMs: 800 });
    if (sendBridgeAction("CRUISE_TOGGLE")) return;
    pushLog(`TX [DEMO] CRUISE_TOGGLE -> ${next ? "ON" : "OFF"}`);
  }

  /** Quantum jump: select the QT operator mode, then engage the quantum drive. */
  function quantumJump() {
    playLunaClip("qt_engaged", { cooldownMs: 3000 });
    if (sendBridgeAction("v_set_quantum_mode")) {
      window.setTimeout(() => sendBridgeAction("QUANTUM_JUMP"), 240);
      return;
    }
    pushLog("TX [DEMO] QUANTUM_JUMP");
    setShip((prev) => applyMfdAction(prev, "v_quantum_engage").next);
  }

  function runDemoEvent(kind: "shield" | "cm" | "o2" | "contract" | "reset") {
    if (kind === "shield") {
      setShip((s) => ({
        ...s,
        hullPct: Math.max(64, s.hullPct - 9),
        shields: { ...s.shields, front: 12, left: Math.max(30, s.shields.left - 32) },
      }));
      pushAlert("crit", t.flight.msgShieldBreach);
    } else if (kind === "cm") {
      setShip((s) => ({ ...s, decoy: 0, noise: Math.min(1, s.noiseMax) }));
      pushAlert("crit", t.flight.msgLowCm);
    } else if (kind === "o2") {
      setActor((a) => ({ ...a, o2: 24, water: 28, bpm: 118 }));
      pushAlert("warn", t.flight.msgEvaWater);
    } else if (kind === "contract") {
      setActor((a) => ({ ...a, balance: a.balance + 45_000, sessionProfit: a.sessionProfit + 45_000 }));
      pushAlert("ok", t.flight.msgContractDone);
    } else {
      setShip(INITIAL_MFD_SHIP);
      setActor(INITIAL_ACTOR);
      pushAlert("ok", t.flight.msgRestored);
    }
  }

  const statusText =
    status === "demo"
      ? t.flight.statusDemo
      : status === "connecting"
        ? t.flight.statusConnecting
        : status === "connected"
          ? bridgeSource === "demo"
            ? t.flight.statusBridgeDemo
            : bridgeGameStatus === "auth_error"
              ? t.flight.statusAuthErr
              : bridgeGameStatus === "connected"
                ? t.flight.statusConnected
                : t.flight.statusWaiting
          : t.flight.statusDisconnected;

  const qtText =
    ship.quantum === "READY" ? t.flight.qtReady : ship.quantum === "SPOOLING" ? t.flight.qtSpool : t.flight.qtActive;


  // ===== v1.2 UI state: settings drawer, demo ship, MFD screen selector, control deck group =====
  const L = V12[lang === "ru" ? "ru" : "en"];
  const { lang: appLang, setLang } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [liveManufacturer, setLiveManufacturer] = useState<string | null>(null);
  const [demoShipName, setDemoShipName] = useState<string | null>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("ship");
      if (q) return q.toUpperCase();
      return localStorage.getItem("orbita_demo_ship");
    } catch {
      return null;
    }
  });
  const [mfdScreen, setMfdScreen] = useState<MfdScreen>("self");
  const [deckGroup, setDeckGroup] = useState<DeckGroup>(() => deckContextKey(INITIAL_MFD_SHIP.masterMode, INITIAL_MFD_SHIP.gearDown));
  const deckManualRef = useRef(false);
  const mfdScreenRef = useRef<MfdScreen>("self");
  const deckGroupRef = useRef<DeckGroup>("combat");
  mfdScreenRef.current = mfdScreen;
  deckGroupRef.current = deckGroup;
  const deckContextRef = useRef<"combat" | "ship">(deckContextKey(INITIAL_MFD_SHIP.masterMode, INITIAL_MFD_SHIP.gearDown));

  const isLiveShip = mode === "bridge" && status === "connected";
  const displayShipName = !isLiveShip && demoShipName ? demoShipName : ship.shipName;
  const brand: ShipBrand = detectShipBrand(displayShipName, isLiveShip ? liveManufacturer : null);

  useEffect(() => {
    document.documentElement.setAttribute("data-brand", brand);
    return () => {
      document.documentElement.removeAttribute("data-brand");
    };
  }, [brand]);

  useEffect(() => {
    const ctx = deckContextKey(ship.masterMode, ship.gearDown);
    const prev = deckContextRef.current;
    if (ctx !== prev) {
      deckContextRef.current = ctx;
      setDeckGroup((cur) => nextDeckGroup(cur, deckManualRef.current, prev, ctx));
      deckManualRef.current = false;
    }
  }, [ship.masterMode, ship.gearDown]);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  function pickDeckGroup(g: DeckGroup) {
    deckManualRef.current = true;
    setDeckGroup(g);
  }

  function pickDemoShip(name: string | null) {
    setDemoShipName(name);
    try {
      if (name) localStorage.setItem("orbita_demo_ship", name);
      else localStorage.removeItem("orbita_demo_ship");
    } catch {
      /* ignore */
    }
  }

  function launchCountermeasure(kind: "decoy" | "noise") {
    playLunaClip(kind === "decoy" ? "cm_decoy" : "cm_noise", { cooldownMs: 1200 });
    // v1.2.13: live launch = one key press (default H / J) through the bridge tray.
    if (mode === "bridge" && wsRef.current?.readyState === WebSocket.OPEN) {
      sendKey(kind === "decoy" ? "cm_decoy" : "cm_noise");
      return;
    }
    if (mode !== "demo") {
      // Live bridge (connected or not): never change counters locally; the game owns them.
      if (isLiveShip) pushLog("CM " + kind.toUpperCase() + ": launch not exposed by SC 5.0 API v1");
      return;
    }
    if (isLiveShip) {
      pushLog("CM " + kind.toUpperCase() + ": launch not exposed by SC 5.0 API v1");
      return;
    }
    setShip((s) => (kind === "decoy" ? { ...s, decoy: Math.max(0, s.decoy - 1) } : { ...s, noise: Math.max(0, s.noise - 1) }));
    pushLog("TX [DEMO] CM_" + kind.toUpperCase());
  }

  const isLiveSc50 = mode === "bridge" && bridgeSource === "sc50" && status === "connected";
  // v1.2.9: live (non-demo) view — bridge mode unless the bridge itself runs the demo simulator.
  const liveView = mode === "bridge" && !(status === "connected" && bridgeSource === "demo");
  const known = (key: string) => liveKnown(liveView, liveSeen, key);
  const cmDecoy = liveView ? cmDisplay(cmPeak.decoy, cmPeak.decoyPeak) : demoCmDisplay(ship.decoy, ship.decoyMax);
  const cmNoise = liveView ? cmDisplay(cmPeak.noise, cmPeak.noisePeak) : demoCmDisplay(ship.noise, ship.noiseMax);

  // Door alert input: exterior doors/airlocks/ramps only. The aggregate doorsOpen
  // counts interior doors (Igor: interior doors open, exterior closed -> false alarm),
  // and SC 5.0 telemetry has no exterior-only field, so this is unknown and the alert stays off.
  const doorAlertInput = {
    exteriorDoorsOpen: liveView && typeof liveExteriorDoorsOpen === "boolean" ? liveExteriorDoorsOpen : null,
    speedMs: known("speedMs") ? ship.speedMs : null,
  };
  const doorCond = doorAlertCondition(doorAlertInput);
  useEffect(() => {
    const evaluate = () => {
      const now = Date.now();
      let next = stepDoorAlert(doorAlertRef.current, doorCond, now);
      const visible = doorAlertVisible(next, doorCond, now);
      const taken = takeDoorAnnouncement(next, visible);
      next = taken.state;
      doorAlertRef.current = next;
      setDoorAlertReady(visible);
      // No Luna clip exists for "door open"; if one is added, play it only when taken.announce.
      return { next, visible };
    };
    const { next, visible } = evaluate();
    if (doorCond && !visible && next.sinceMs !== null) {
      const wait = Math.max(0, DOOR_ALERT_DEBOUNCE_MS - (Date.now() - next.sinceMs)) + 20;
      const id = window.setTimeout(evaluate, wait);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [doorCond]);

  // v1.2.10: one cockpit alert at a time (missile > low fuel > exterior door open while moving).
  const cockpitAlert = pickCockpitAlert({
    missile: liveAnnunciators?.misl,
    hydroFuelPct: known("hydroFuelPct") ? ship.hydroFuelPct : null,
    qtFuelPct: known("qtFuelPct") ? ship.qtFuelPct : null,
    ...doorAlertInput,
  }, doorAlertReady);
  const liveMissileOn = cockpitAlert === "missile";
  const missileOn = liveMissileOn || testMissileAlert !== null;
  const missileIsIncoming =
    testMissileAlert === "incoming" || Boolean(liveAnnunciators?.misl && liveAnnunciators.misl.includes("MAJOR"));

  useEffect(() => {
    if (missileOn) {
      if (missileGraceTimerRef.current !== null) {
        window.clearTimeout(missileGraceTimerRef.current);
        missileGraceTimerRef.current = null;
      }
      setMissileGraceVisible(true);
    } else if (missileGraceVisible) {
      missileGraceTimerRef.current = window.setTimeout(() => {
        setMissileGraceVisible(false);
        setMissileDismissed(false);
        missileGraceTimerRef.current = null;
      }, 1500);
    }
    return () => {
      if (missileGraceTimerRef.current !== null) {
        window.clearTimeout(missileGraceTimerRef.current);
        missileGraceTimerRef.current = null;
      }
    };
  }, [missileOn, missileGraceVisible]);

  const showMissileOverlay = (missileOn || missileGraceVisible) && !missileDismissed;
  const showWifiHint = shouldShowWifiHint({
    mode,
    status,
    wsUrl,
    connectionType: netConnType,
    failedAttempts: wsFailCount,
  });
  const autopilotOn = ship.cruiseOn && known("cruiseOn");
  const autopilotState = showBool(liveView, liveSeen, "cruiseOn", ship.cruiseOn, t.flight.on, t.flight.off);
  useEffect(() => {
    if (!missileOn) {
      if (missileVibeRef.current !== null) {
        window.clearInterval(missileVibeRef.current);
        missileVibeRef.current = null;
        try { navigator.vibrate?.(0); } catch { /* ignore */ }
      }
      return;
    }
    const buzz = () => {
      try { navigator.vibrate?.([220, 90, 220, 90, 420]); } catch { /* ignore */ }
    };
    buzz();
    missileVibeRef.current = window.setInterval(buzz, 1800);
    return () => {
      if (missileVibeRef.current !== null) {
        window.clearInterval(missileVibeRef.current);
        missileVibeRef.current = null;
      }
    };
  }, [missileOn]);
  const qtVisible = quantumProgressVisible(qtX.state);
  const contractLeft = contractTimeLeftSec(contractX.endsAtMs, gameTimeMs);
  const hasObjectives =
    Boolean(actor.contract) &&
    known("contract") &&
    (Boolean(contractX.objective) || typeof contractX.total === "number");
  const atcLanded: boolean | null = liveView
    ? liveLanded ?? (known("gearDown") && known("speedMs") ? ship.gearDown && Math.abs(ship.speedMs) < 1 : null)
    : ship.gearDown && Math.abs(ship.speedMs) < 1;
  function requestAtc() {
    playLunaClip("atc_landing", { cooldownMs: 2000 });
    trigger("v_atc_request");
    setAtcSent(true);
    if (atcTimerRef.current !== null) window.clearTimeout(atcTimerRef.current);
    atcTimerRef.current = window.setTimeout(() => setAtcSent(false), 2500);
  }

  const liveDot: "live" | "demo" | "off" =
    status === "connected" && bridgeSource === "sc50" && bridgeGameStatus === "connected" ? "live" : mode === "demo" || bridgeSource === "demo" ? "demo" : "off";
  const liveDotText = liveDot === "live" ? L.live : liveDot === "demo" ? L.demo : statusText;

  const annKeyByRail: Record<PowerRail, string> = {
    weapons: "wpn",
    engines: "thr",
    shields: "shld",
    coolers: "cool",
    radar: "radr",
    lifeSupport: "pwr",
    quantum: "qdrv",
  };
  function railStatus(rail: PowerRail): { label: string; cls: "ok" | "warn" | "off"; on: boolean } {
    const on = power.rails[rail].on;
    if (isLiveSc50) {
      const annRaw = liveAnnunciators?.[annKeyByRail[rail]];
      if (annRaw) {
        if (annRaw.includes("MAJOR")) return { label: "CRIT", cls: "warn", on };
        if (annRaw.includes("MINOR")) return { label: "WARN", cls: "warn", on };
        if (annRaw === "OFF") return { label: t.flight.railOff, cls: "off", on: false };
        if (annRaw === "NOMINAL") return { label: "OK", cls: "ok", on: true };
      }
      if (!livePowerState) return { label: "—", cls: "off", on: false };
    }
    return on ? { label: t.flight.on, cls: "ok", on: true } : { label: t.flight.railOff, cls: "off", on: false };
  }
  const annEntries = isLiveSc50 && liveAnnunciators
    ? Object.entries(liveAnnunciators).filter(([, v]) => v && v !== "NOMINAL" && v !== "OFF")
    : [];

  const shieldAvg = Math.round((ship.shields.front + ship.shields.rear + ship.shields.left + ship.shields.right) / 4);

  return (
    <section className={"mfd-cockpit v12" + (cockpitAlert ? " alert-" + cockpitAlert : "")} data-testid="flight-page" data-brand={brand} data-alert={cockpitAlert ?? undefined}>
      {cockpitAlert ? (
        <div className={"ck-alert-banner is-" + cockpitAlert + " mono"} role="status" data-testid={"alert-" + cockpitAlert}>
          {cockpitAlert === "missile" ? L.alertMissile : cockpitAlert === "fuel" ? L.alertFuel : L.alertDoor}
        </div>
      ) : null}
      {showMissileOverlay ? (
        <div className="ck-missile-overlay" role="alertdialog" aria-modal="false" aria-label={missileIsIncoming ? L.missileIncomingTitle : L.missileLockTitle} data-testid="missile-cm-overlay">
          <div className="ck-missile-card">
            <div className="ck-missile-head mono">
              <span className="ck-missile-title">⚠ {missileIsIncoming ? L.missileIncomingTitle : L.missileLockTitle}</span>
              <span className="ck-missile-counts" data-testid="missile-cm-counts">
                {L.decoy}: {cmDecoy.text} · {L.noise}: {cmNoise.text}
              </span>
            </div>
            <button
              type="button"
              className="ck-missile-decoy-btn"
              data-testid="missile-btn-decoy"
              onClick={() => {
                try { navigator.vibrate?.(45); } catch { /* ignore */ }
                launchCountermeasure("decoy");
              }}
            >
              <span className="ck-missile-btn-main">{L.missileBtnDecoy}</span>
              <span className="ck-missile-btn-sub mono">{cmDecoy.text}</span>
            </button>
            <div className="ck-missile-row">
              <button
                type="button"
                className="ck-missile-noise-btn"
                data-testid="missile-btn-noise"
                onClick={() => {
                  try { navigator.vibrate?.(35); } catch { /* ignore */ }
                  launchCountermeasure("noise");
                }}
              >
                <span>{L.missileBtnNoise}</span>
                <small className="mono">{cmNoise.text}</small>
              </button>
              <button
                type="button"
                className="ck-missile-hide-btn mono"
                data-testid="missile-overlay-dismiss"
                onClick={() => {
                  setMissileDismissed(true);
                  setTestMissileAlert(null);
                }}
              >
                {L.missileHide}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {showWifiHint ? (
        <div className="ck-wifi-hint mono" role="status" data-testid="wifi-hint-banner">
          {L.wifiHint}
        </div>
      ) : null}
      {/* ===== Compact cockpit header (max 2 slim rows) ===== */}
      <header className="ck-head" data-testid="cockpit-header">
        <div className="ck-head-row">
          <div className="ck-ship">
            <span className="ck-brand-badge mono" data-testid="brand-badge">{liveView && !known("shipName") ? BRAND_LABELS.generic : BRAND_LABELS[brand]}</span>
            <span className="ck-ship-name mono" data-testid="ship-name">{liveView && !known("shipName") ? LIVE_DASH : displayShipName}</span>
          </div>
          <span className={ship.masterMode === "NAV" ? "ck-mode-pill is-nav mono" : "ck-mode-pill mono"} data-testid="mfd-mode">
            {known("masterMode") ? ship.masterMode : LIVE_DASH} <small>{showNum(liveView, liveSeen, "speedMs", ship.speedMs, " m/s")}</small>
          </span>
          <span className={"ck-live is-" + liveDot + " mono"} data-testid="bridge-status" title={statusText}>
            <i /> {liveDotText}
          </span>
          <button
            type="button"
            className="ck-gear"
            data-testid="settings-open"
            aria-label={L.settings}
            title={L.settings}
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen(true)}
          >
            <GearIcon />
          </button>
        </div>
        <div className="ck-vitals mono" data-testid="mfd-pilot-strip">
          <span className="ck-vital is-credits" data-testid="ps-credits">
            <b>{known("balance") ? money(actor.balance, lang) : LIVE_DASH}</b> <small>{t.common.auec}</small>
          </span>
          <span className={actor.hp < 30 ? "ck-vital is-crit" : actor.hp < 60 ? "ck-vital is-warn" : "ck-vital"} data-testid="ps-hp">
            <small>{t.flight.hp}</small> <b>{showNum(liveView, liveSeen, "hp", actor.hp, "%")}</b>
          </span>
          <span className={actor.water < 30 ? "ck-vital is-crit" : actor.water < 50 ? "ck-vital is-warn" : "ck-vital"} data-testid="ps-water">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2C8 2.2 3.5 7.3 3.5 10.2a4.5 4.5 0 0 0 9 0C12.5 7.3 8 2.2 8 2.2z" fill="none" stroke="currentColor" strokeWidth="1.4"/></svg>
            <b>{showNum(liveView, liveSeen, "water", actor.water, "%")}</b>
          </span>
          <span className={actor.food < 30 ? "ck-vital is-crit" : actor.food < 50 ? "ck-vital is-warn" : "ck-vital"} data-testid="ps-food">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.5v5a2 2 0 0 0 2 2v4M6.5 2.5v3.5M11.5 2.5v11M11.5 2.5c1.5 0 2 1.8 2 4h-2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
            <b>{showNum(liveView, liveSeen, "food", actor.food, "%")}</b>
          </span>
          <span className={actor.crimeStat >= 3 ? "ck-vital is-crit" : actor.crimeStat > 0 ? "ck-vital is-warn" : "ck-vital"} data-testid="ps-crimestat">
            <small>{t.flight.csShort}</small> <b>{showNum(liveView, liveSeen, "crimeStat", actor.crimeStat)}</b>
          </span>
        </div>
      </header>

      {/* ===== Settings drawer: all utility / setup controls ===== */}
      {settingsOpen ? (
        <div className="ck-drawer-backdrop" data-testid="settings-drawer" onClick={() => setSettingsOpen(false)}>
          <div className="ck-drawer" role="dialog" aria-modal="true" aria-label={L.settings} onClick={(e) => e.stopPropagation()}>
            <div className="ck-drawer-head">
              <b>{L.settings}</b>
              <button type="button" className="ck-drawer-close" data-testid="settings-close" aria-label={L.close} onClick={() => setSettingsOpen(false)}>✕</button>
            </div>

            <div className="ck-drawer-sec">
              <span className="ck-drawer-lbl">{L.link}</span>
              <div className="mfd-mode-switch" role="group">
                <button type="button" aria-pressed={mode === "demo"} onClick={() => switchMode("demo")} data-testid="mode-demo">{t.flight.modeDemo}</button>
                <button type="button" aria-pressed={mode === "bridge"} onClick={() => switchMode("bridge")} data-testid="mode-bridge">{t.flight.modeBridge}</button>
              </div>
              <span className={"mfd-status-dot is-" + status + " mono"}><i /> {statusText}</span>
              {showWifiHint ? (
                <div className="ck-wifi-hint is-inline mono" data-testid="wifi-hint-drawer">{L.wifiHint}</div>
              ) : null}
              {mode === "bridge" ? (
                <div className="mfd-ws-inline" data-testid="bridge-bar">
                  <input type="text" className="mono" value={wsUrl} placeholder={t.flight.wsPlaceholder} onChange={(e) => setWsUrl(e.target.value)} data-testid="bridge-ws-url" />
                  <input type="text" className="mono mfd-pin-input" value={bridgePin} placeholder={t.flight.pinPlaceholder} maxLength={16} onChange={(e) => setBridgePin(e.target.value.toUpperCase())} data-testid="bridge-pin" />
                  {status === "connected" ? (
                    <button type="button" className="ghost sm" onClick={() => { wantBridgeRef.current = false; clearReconnectTimer(); try { localStorage.setItem(LS_BRIDGE_AUTO, "0"); } catch { /* ignore */ } wsRef.current?.close(); wsRef.current = null; setStatus("disconnected"); }} data-testid="bridge-disconnect">{t.flight.disconnect}</button>
                  ) : (
                    <button type="button" className="primary sm" onClick={() => connectBridge()} data-testid="bridge-connect">{t.flight.connect}</button>
                  )}
                </div>
              ) : null}
            </div>

            {mode === "demo" ? (
              <div className="ck-drawer-sec" data-testid="demo-ship-selector">
                <span className="ck-drawer-lbl">{L.demoShip}</span>
                <div className="ck-ship-grid">
                  <button type="button" className={!demoShipName ? "ck-ship-opt is-on" : "ck-ship-opt"} data-testid="demo-ship-default" onClick={() => pickDemoShip(null)}>
                    {INITIAL_MFD_SHIP.shipName}
                  </button>
                  {DEMO_SHIPS.filter((s) => s.shipName !== INITIAL_MFD_SHIP.shipName).map((s) => (
                    <button
                      key={s.shipName}
                      type="button"
                      className={demoShipName === s.shipName ? "ck-ship-opt is-on" : "ck-ship-opt"}
                      data-brand-preview={s.brand}
                      data-testid={"demo-ship-" + s.shipName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}
                      onClick={() => pickDemoShip(s.shipName)}
                    >
                      <i className={"ck-brand-dot b-" + s.brand} /> {s.shipName}
                    </button>
                  ))}
                </div>
                <small className="ck-drawer-hint">{L.demoShipHint}</small>
              </div>
            ) : null}

            <div className="ck-drawer-sec">
              <span className="ck-drawer-lbl">{L.tools}</span>
              <div className="ck-drawer-tools">
                <button type="button" className={showHauling ? "mfd-chip-btn is-on" : "mfd-chip-btn"} data-testid="toggle-hauling" onClick={() => { setShowHauling((v) => !v); setShowActionMaps(false); setSettingsOpen(false); }}>
                  {t.hauling.btn}
                </button>
                <button type="button" className={showActionMaps ? "mfd-chip-btn is-on" : "mfd-chip-btn"} data-testid="toggle-actionmaps" onClick={() => { setShowActionMaps((v) => !v); setShowHauling(false); setSettingsOpen(false); }}>
                  {t.actionmaps.btn}{actionMaps.customCount > 0 ? " (" + actionMaps.customCount + ")" : ""}
                </button>
                <a href="/#/about" className="mfd-chip-btn" data-testid="nav-about-settings" onClick={(e) => { e.preventDefault(); setSettingsOpen(false); history.pushState(null, "", "/#/about"); window.dispatchEvent(new PopStateEvent("popstate")); }}>
                  {L.about}
                </a>
              </div>
            </div>

            <LunaSlowBrainSettings config={slowBrain} lang={lang} onChange={updateSlowBrain} />

            <div className="ck-drawer-sec">
              <span className="ck-drawer-lbl">{L.language}</span>
              <div className="langs" role="group" aria-label={t.lang.label}>
                <button type="button" data-testid="lang-en" aria-pressed={appLang === "en"} onClick={() => setLang("en")}>EN</button>
                <button type="button" data-testid="lang-ru" aria-pressed={appLang === "ru"} onClick={() => setLang("ru")}>RU</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {showHauling ? <HaulingChecklist onClose={() => setShowHauling(false)} /> : null}
      {showActionMaps ? (
        <ActionMapsImport
          data={actionMaps}
          onChange={(next) => {
            setActionMaps(next);
            pushLog("XML BINDS: " + next.profileName + " (" + next.customCount + " custom)");
          }}
          onClose={() => setShowActionMaps(false)}
        />
      ) : null}

      {/* ===== Two zones: A = MFD instruments (read-only), B = tactile control deck ===== */}
      <div className="ck-zones">
        <section className="mfd-bezel zone-a" data-testid="zone-instruments" aria-label={L.mfdTitle}>
          <div className="mfd-bezel-screws" aria-hidden="true"><i /><i /><i /><i /></div>
          <div className="mfd-glass" data-testid={"mfd-screen-" + mfdScreen}>
            {qtVisible ? (
              <div className="mfd-qt-overlay mono" data-testid="quantum-progress">
                <div className="mfd-qt-head">
                  <span className="mfd-lbl">{L.qtBlock}</span>
                  <b>{qtX.dest || LIVE_DASH}</b>
                </div>
                <div className="mfd-qt-nums">
                  {typeof qtX.remainingM === "number" ? <span>{L.qtLeft} <b>{formatDistance(qtX.remainingM)}</b></span> : null}
                  {typeof qtX.eta === "number" && qtX.state === "TRAVELING" ? <span>ETA <b>{formatEta(qtX.eta)}</b></span> : null}
                </div>
                <div className="mfd-qt-bar"><span>{L.qtSpool}</span><i><i style={{ width: (qtX.spool ?? 0) + "%" }} /></i><b>{typeof qtX.spool === "number" ? qtX.spool + "%" : LIVE_DASH}</b></div>
                <div className="mfd-qt-bar"><span>{L.qtCal}</span><i><i style={{ width: (qtX.cal ?? 0) + "%" }} /></i><b>{typeof qtX.cal === "number" ? qtX.cal + "%" : LIVE_DASH}</b></div>
              </div>
            ) : null}
            <div className="mfd-glass-title mono">
              <span>{L.screens[mfdScreen]}</span>
              <small>{L.screensSub[mfdScreen]}</small>
            </div>

            {mfdScreen === "self" ? (
              <div className="mfd-scr mfd-scr-self" data-testid="mfd-page-self">
                <ShieldReticle ship={ship} t={t} unknown={!known("shields")} />
                <div className="mfd-readouts">
                  <div className="mfd-ro">
                    <span className="mfd-lbl">{t.flight.shields}</span>
                    <b className={shieldAvg < 40 && known("shields") ? "mono crit-val" : "mono"}>{showNum(liveView, liveSeen, "shields", shieldAvg, "%")}</b>
                  </div>
                  <div className="mfd-ro">
                    <span className="mfd-lbl">{t.flight.hull}</span>
                    <b className={ship.hullPct < 60 ? "mono crit-val" : "mono"} data-testid="ro-hull">{showNum(liveView, liveSeen, "hullPct", ship.hullPct, "%")}</b>
                    <div className="mfd-bar"><i className="hull" style={{ width: (known("hullPct") ? ship.hullPct : 0) + "%" }} /></div>
                  </div>
                  <div className="mfd-ro">
                    <span className="mfd-lbl">{t.flight.quantum}</span>
                    <b className={ship.quantum === "ENGAGED" ? "mono ok-val" : "mono"}>{known("quantum") ? qtText : LIVE_DASH}</b>
                  </div>
                  <div className="mfd-ro">
                    <span className="mfd-lbl">{L.gearState}</span>
                    <b className="mono">{showBool(liveView, liveSeen, "gearDown", ship.gearDown, t.flight.deployed, t.flight.retracted)}</b>
                  </div>
                </div>
              </div>
            ) : null}

            {mfdScreen === "power" ? (
              <div className="mfd-scr mfd-scr-power" data-testid="mfd-page-power" data-live-sc50={isLiveSc50 ? "1" : "0"}>
                <div className="mfd-pwr-grid">
                  {POWER_RAILS.map((rail) => {
                    const st = railStatus(rail);
                    const extra = rail === "weapons" && liveWeaponsSummary ? liveWeaponsSummary.powered + "/" + liveWeaponsSummary.total : null;
                    return (
                      <div key={rail} className={st.on ? "mfd-pwr-cell is-on" : "mfd-pwr-cell"} data-testid={"pwr-" + rail}>
                        <i className="mfd-pwr-led" />
                        <span className="mfd-pwr-name">{t.flight.railNames[rail]}</span>
                        <b className={"mono mfd-sub-st " + st.cls}>{st.label}{extra ? " · " + extra : ""}</b>
                      </div>
                    );
                  })}
                  <div className={ship.powerOn && known("powerOn") ? "mfd-pwr-cell is-on" : "mfd-pwr-cell"} data-testid="pwr-main">
                    <i className="mfd-pwr-led" />
                    <span className="mfd-pwr-name">{L.power}</span>
                    <b className={ship.powerOn && known("powerOn") ? "mono mfd-sub-st ok" : "mono mfd-sub-st off"}>{showBool(liveView, liveSeen, "powerOn", ship.powerOn, t.flight.on, t.flight.railOff)}</b>
                  </div>
                </div>
                {liveWeaponsSummary ? (
                  <div className="mfd-wpn-strip mono" data-testid="weapons-summary">
                    <span>{L.weaponsPower} <b>{liveWeaponsSummary.powered}/{liveWeaponsSummary.total}</b></span>
                    <span>{L.weaponsReady} <b>{liveWeaponsSummary.ready}</b></span>
                  </div>
                ) : null}
                <div className="mfd-ann mono" data-testid="annunciators">
                  <span className="mfd-lbl">{L.annunciators}</span>
                  {annEntries.length ? (
                    <div className="mfd-ann-list">
                      {annEntries.map(([k, v]) => (
                        <span key={k} className={v.includes("MAJOR") ? "mfd-ann-item is-crit" : "mfd-ann-item is-warn"}>{k.toUpperCase()} · {v}</span>
                      ))}
                    </div>
                  ) : (
                    <span className="mfd-ann-none">{L.annNone}</span>
                  )}
                </div>
                {isLiveSc50 && (typeof liveSignatures?.ir === "number" || typeof liveSignatures?.em === "number") ? (
                  <div className="mfd-sig-strip mono">
                    <div><span className="mfd-lbl">{t.flight.sigIr}</span><b className="amber-val" data-testid="sig-ir">{liveSignatures?.ir ?? "—"}</b></div>
                    <div><span className="mfd-lbl">{t.flight.sigEm}</span><b data-testid="sig-em">{liveSignatures?.em ?? "—"}</b></div>
                  </div>
                ) : null}
                {isLiveSc50 ? <div className="mfd-api-note mono" data-testid="sc50-api-note">{L.apiNote}</div> : null}
                {/* v1.2.14: repair button hidden until CIG exposes MFD Quick Action Repair All in SC keybindings UI (bridge keeps repair_all support). */}
              </div>
            ) : null}

            {mfdScreen === "fuel" ? (
              <div className="mfd-scr mfd-scr-fuel" data-testid="mfd-page-fuel">
                <div className="mfd-fuel-group">
                  <FuelBar label={t.flight.hydroFuel} pct={known("hydroFuelPct") ? ship.hydroFuelPct : null} tone="cyan" />
                  <FuelBar label={t.flight.qtFuel} pct={known("qtFuelPct") ? ship.qtFuelPct : null} tone="amber" />
                </div>
                <div className="mfd-readouts cols-3">
                  <div className="mfd-ro"><span className="mfd-lbl">{t.flight.quantum}</span><b className="mono">{known("quantum") ? qtText : LIVE_DASH}</b></div>
                  <div className="mfd-ro"><span className="mfd-lbl">{known("masterMode") ? ship.masterMode : LIVE_DASH}</span><b className="mono">{showNum(liveView, liveSeen, "speedMs", ship.speedMs, " m/s")}</b></div>
                  <div className="mfd-ro"><span className="mfd-lbl">{L.gearState}</span><b className="mono">{showBool(liveView, liveSeen, "gearDown", ship.gearDown, t.flight.deployed, t.flight.retracted)}</b></div>
                </div>
                <div className={cmDecoy.warn || cmNoise.warn ? "mfd-cm-strip is-crit" : "mfd-cm-strip"} data-testid="mfd-cm">
                  <div><span className="mfd-lbl">{t.flight.decoy}</span><b className="mono">{cmDecoy.text}</b></div>
                  <div><span className="mfd-lbl">{t.flight.noise}</span><b className="mono">{cmNoise.text}</b></div>
                </div>
                <div className="mfd-loc mono">
                  <div><span className="mfd-lbl">{L.location}</span><b>{showText(liveView, liveSeen, "location", actor.location)}</b></div>
                  <div><span className="mfd-lbl">{L.contract}</span><b data-testid="mfd-contract">{known("contract") ? (actor.contract || L.noContract) : LIVE_DASH}</b>
                    {hasObjectives ? (
                      <span className="mfd-obj" data-testid="contract-objectives">
                        {contractX.objective ? <span className="mfd-obj-text">{contractX.objective}</span> : null}
                        {typeof contractX.total === "number" ? (
                          <span className="mfd-obj-count">{L.objectives} {contractX.done ?? 0}/{contractX.total}</span>
                        ) : null}
                        {typeof contractX.total === "number" && contractX.total > 0 ? (
                          <i className="mfd-obj-bar" aria-hidden="true"><i style={{ width: Math.round(((contractX.done ?? 0) / contractX.total) * 100) + "%" }} /></i>
                        ) : null}
                        {contractLeft !== null ? <span className="mfd-obj-time">{formatEta(contractLeft)}</span> : null}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="mfd-debug-line mono" data-testid="flight-debug">
                  <span>{t.flight.clientFps} <b>{showNum(liveView, liveSeen, "clientFps", dbg.clientFps)}</b></span>
                  <span>{t.flight.serverFps} <b className={dbg.serverFps < 15 && known("serverFps") ? "crit-val" : "ok-val"}>{showNum(liveView, liveSeen, "serverFps", dbg.serverFps)}</b></span>
                  <span>{known("pingMs") ? dbg.pingMs + "ms" : LIVE_DASH}</span>
                </div>
              </div>
            ) : null}

            {mfdScreen === "comms" ? (
              <div className="mfd-scr mfd-scr-comms" data-testid="flight-luna">
                <div className="mfd-luna-feed">
                  {alerts.map((a) => (
                    <div key={a.id} className={"luna-msg is-" + a.level}>
                      <span className="mono luna-ts">{a.time}</span>
                      <span>{a.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Authentic MFD screen selector inside the bezel */}
          <nav className="mfd-selector" role="tablist" aria-label="MFD" data-testid="mfd-selector">
            {MFD_SCREENS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mfdScreen === id}
                className={mfdScreen === id ? "is-active" : undefined}
                data-testid={"mfd-tab-" + id}
                onClick={() => { setMfdScreen(id); if (id === "comms") setHasUnreadCrit(false); }}
              >
                <i className="mfd-sel-led" aria-hidden="true" />
                <span>{L.screens[id]}</span>
                <small>{L.screensSub[id]}</small>
                {id === "comms" && hasUnreadCrit ? <i className="mfd-alert-dot" /> : null}
              </button>
            ))}
          </nav>
        </section>

        <section className="deck zone-b" data-testid="zone-deck" aria-label={L.deckTitle}>
          <div className="deck-tabs" role="tablist" data-testid="deck-tabs">
            {DECK_GROUPS.map((g) =>
              g === "combat" ? (
                <ModeSlider
                  key={g}
                  compact
                  active={deckGroup === "combat"}
                  mode={ship.masterMode}
                  labels={{ scm: L.sliderScm, scmSub: "", nav: L.sliderNav, navSub: "", hint: L.sliderHint }}
                  onCommit={switchMasterBySlider}
                  onTap={() => {
                    // Tap only opens the mode tab; it never changes the master mode.
                    if (deckGroup !== "combat") pickDeckGroup("combat");
                  }}
                />
              ) : (
                <button key={g} type="button" role="tab" aria-selected={deckGroup === g} className={deckGroup === g ? "is-active" : undefined} data-testid={"deck-tab-" + g} onClick={() => pickDeckGroup(g)}>
                  {L.deck[g]}
                  {g === "luna" && hasUnreadCrit ? <i className="mfd-alert-dot" /> : null}
                </button>
              ),
            )}
          </div>

          <div className="deck-body" data-testid={"deck-group-" + deckGroup}>
            {deckGroup === "combat" ? (
              <div className="deck-mode-panel" data-testid={"mode-panel-" + ship.masterMode.toLowerCase()}>
                {ship.masterMode === "SCM" ? (
                  <div className="deck-grid deck-combat" data-testid="deck-scm-buttons">
                    <SlotToggle
                      caption="PIP"
                      left="LEAD"
                      right="LAG"
                      rightActive={ship.lagPips}
                      testId="pip-lead-lag"
                      onToggle={togglePip}
                    />
                    <DeckTile label={L.shieldFwd} icon="shieldFwd" testId="shield-fwd" onClick={() => trigger("v_shield_focus_fwd")} />
                    <SlotToggle
                      caption={L.fireMode}
                      left={L.fireSalvo}
                      right={L.fireStagger}
                      rightActive={ship.staggeredFire}
                      testId="fire-stagger"
                      onToggle={toggleStaggered}
                    />
                    <DeckTile label={L.shieldLeft} icon="shieldLeft" testId="shield-left" onClick={() => trigger("v_shield_focus_left")} />
                    <DeckTile label={L.shieldBal} icon="shieldBal" testId="shield-bal" onClick={() => trigger("v_shield_reset")} />
                    <DeckTile label={L.shieldRight} icon="shieldRight" testId="shield-right" onClick={() => trigger("v_shield_focus_right")} />
                    <DeckTile label={L.turret} icon="turret" state={inRemoteTurret ? L.turretIn : L.turretOut} on={inRemoteTurret} testId="act-turret" onClick={turretEnterExit} />
                    <DeckTile label={L.shieldAft} icon="shieldAft" testId="shield-aft" onClick={() => trigger("v_shield_focus_aft")} />
                    <DeckTile label={L.turretNext} icon="turretNext" state={turretIndex > 0 ? String(turretIndex) : "1-2-3"} on={inRemoteTurret} testId="act-turret-next" onClick={turretNext} />
                    <DeckTile label={L.decoy} icon="decoy" state={cmDecoy.text} warn={cmDecoy.warn} testId="cm-decoy" onClick={() => launchCountermeasure("decoy")} />
                    <DeckTile label={L.noise} icon="noise" state={cmNoise.text} warn={cmNoise.warn} testId="cm-noise" onClick={() => launchCountermeasure("noise")} />
                    <DeckTile label={L.autopilot} icon="autopilot" state={autopilotState} on={autopilotOn} testId="act-autopilot-scm" onClick={toggleCruise} />
                  </div>
                ) : (
                  <div className="deck-grid deck-nav" data-testid="deck-nav-buttons">
                    <DeckTile label={L.quantumJump} icon="quantum" state={known("quantum") ? qtText : LIVE_DASH} on={ship.quantum !== "READY" && known("quantum")} testId="act-quantum-jump" onClick={quantumJump} />
                    <DeckTile label={L.autopilot} icon="autopilot" state={autopilotState} on={autopilotOn} testId="act-autopilot-nav" onClick={toggleCruise} />
                    <DeckTile label={L.qtMode} icon="mode" state="QT" on={ship.quantum !== "READY"} testId="act-qt-mode" onClick={() => { if (!sendBridgeAction("v_set_quantum_mode")) pushLog("TX [DEMO] v_set_quantum_mode"); }} />
                    <DeckTile label={L.route} icon="route" state={ship.quantumDestination || L.starmap} on={Boolean(ship.quantumDestination)} testId="act-route-nav" onClick={() => { if (!sendBridgeAction("v_starmap")) pushLog("TX [DEMO] v_starmap"); }} />
                    <DeckTile label={L.ping} icon="ping" state="SCAN" testId="act-ping-nav" onClick={() => trigger("v_radar_ping_hold")} />
                    <DeckTile label={L.gear} icon="gear" state={showBool(liveView, liveSeen, "gearDown", ship.gearDown, t.flight.deployed, t.flight.retracted)} on={ship.gearDown && known("gearDown")} warn={ship.gearDown && known("gearDown") && ship.speedMs > 120} testId="act-gear-nav" onClick={() => trigger("v_toggle_landing_gear")} />
                    <DeckTile label={L.lights} icon="lights" state={showBool(liveView, liveSeen, "lightsOn", ship.lightsOn, t.flight.on, t.flight.off)} on={ship.lightsOn && known("lightsOn")} testId="act-lights-nav" onClick={() => trigger("v_lights_toggle")} />
                  </div>
                )}
              </div>
            ) : null}

            {deckGroup === "ship" ? (
              <div className="deck-grid" data-testid="deck-ship-buttons">
                <DeckTile label={L.gear} icon="gear" state={showBool(liveView, liveSeen, "gearDown", ship.gearDown, t.flight.deployed, t.flight.retracted)} on={ship.gearDown && known("gearDown")} warn={ship.gearDown && known("gearDown") && ship.speedMs > 120} testId="act-gear" onClick={() => trigger("v_toggle_landing_gear")} />
                <DeckTile label={L.doors} icon="doors" state={showBool(liveView, liveSeen, "doorsOpen", ship.doorsOpen, t.flight.open, t.flight.closed)} on={ship.doorsOpen && known("doorsOpen")} testId="act-doors" onClick={() => trigger(ship.doorsOpen ? "v_doors_close_all" : "v_doors_open_all")} />
                <DeckTile label={L.lights} icon="lights" state={showBool(liveView, liveSeen, "lightsOn", ship.lightsOn, t.flight.on, t.flight.off)} on={ship.lightsOn && known("lightsOn")} testId="act-lights" onClick={() => trigger("v_lights_toggle")} />
                <DeckTile label={L.locks} icon="lock" state={showBool(liveView, liveSeen, "exteriorLocked", ship.exteriorLocked, t.flight.locked, t.flight.unlocked)} on={ship.exteriorLocked && known("exteriorLocked")} warn={!ship.exteriorLocked && known("exteriorLocked")} testId="act-exterior-lock" onClick={() => trigger("v_doors_lock_toggle")} />
                <DeckTile label={L.atc} icon="atc" state={atcSent ? L.atcSent : atcLanded === null ? LIVE_DASH : atcLanded ? L.atcTakeoff : L.atcLanding} on={atcSent} testId="act-atc" onClick={requestAtc} />
                <DeckTile label={L.vtol} icon="vtol" state={showBool(liveView, liveSeen, "vtolOn", ship.vtolOn, t.flight.on, t.flight.off)} on={ship.vtolOn && known("vtolOn")} testId="act-vtol" onClick={() => trigger("v_toggle_vtol")} />
                <DeckTile label={L.mobi} icon="mobi" state="F1" testId="act-mobiglas" onClick={() => trigger("pc_mobiglas")} />
              </div>
            ) : null}

            {deckGroup === "systems" ? (
              <div className="deck-systems">
                <div className="deck-grid">
                  <DeckTile label={L.sysShields} icon="shieldBal" state={railStatus("shields").label} on={railStatus("shields").on} testId="rail-toggle-shields" onClick={() => railToggle("shields")} />
                  <DeckTile label={L.sysWeapons} icon="weapons" state={railStatus("weapons").label} on={railStatus("weapons").on} testId="rail-toggle-weapons" onClick={() => railToggle("weapons")} />
                  <DeckTile label={L.sysEngines} icon="engines" state={railStatus("engines").label} on={railStatus("engines").on} testId="rail-toggle-engines" onClick={() => railToggle("engines")} />
                  <DeckTile label={L.sysCooler} icon="cooler" state={railStatus("coolers").label} on={railStatus("coolers").on} testId="rail-toggle-coolers" onClick={() => railToggle("coolers")} />
                  <DeckTile label={L.sysRadar} icon="radar" state={railStatus("radar").label} on={railStatus("radar").on} testId="rail-toggle-radar" onClick={() => railToggle("radar")} />
                  <DeckTile label={L.sysQuantum} icon="quantum" state={railStatus("quantum").label} on={railStatus("quantum").on} testId="rail-toggle-quantum" onClick={() => railToggle("quantum")} />
                  <DeckTile label={L.power} icon="power" state={showBool(liveView, liveSeen, "powerOn", ship.powerOn, t.flight.on, t.flight.off)} on={ship.powerOn && known("powerOn")} warn={!ship.powerOn && known("powerOn")} testId="act-power" onClick={() => trigger("v_power_toggle")} />
                </div>
                {/* v1.2.14: 3 vertical spring-loaded (MOM)-0-(MOM) power distribution toggles + Поровну */}
                <div className="deck-pdist" data-testid="power-distribution">
                  <div className="deck-pdist-head">
                    <span className="deck-pdist-lbl mono">{L.pdistTitle}</span>
                    <button type="button" className="pkey-reset-btn mono" data-testid="pkey-reset" onClick={() => sendKey("power_reset")}>
                      <DeckIcon name="power" /> <span>{L.pdistReset}</span>
                    </button>
                  </div>
                  <div className="pdist-toggles-row" data-testid="power-toggles-row">
                    <PowerMomentaryToggle
                      label={L.sysWeapons}
                      icon="weapons"
                      tone="weapons"
                      testId="ptoggle-weapons"
                      upTestId="pkey-weapons"
                      downTestId="pkey-weapons-dec"
                      onUp={() => sendKey("power_weapons")}
                      onDown={() => sendKey("power_weapons_dec")}
                    />
                    <PowerMomentaryToggle
                      label={L.sysEngines}
                      icon="engines"
                      tone="engines"
                      testId="ptoggle-engines"
                      upTestId="pkey-engines"
                      downTestId="pkey-engines-dec"
                      onUp={() => sendKey("power_engines")}
                      onDown={() => sendKey("power_engines_dec")}
                    />
                    <PowerMomentaryToggle
                      label={L.sysShields}
                      icon="shieldBal"
                      tone="shields"
                      testId="ptoggle-shields"
                      upTestId="pkey-shields"
                      downTestId="pkey-shields-dec"
                      onUp={() => sendKey("power_shields")}
                      onDown={() => sendKey("power_shields_dec")}
                    />
                  </div>
                </div>
                <div className="deck-hazard" data-testid="hazard-zone">
                  <span className="deck-hazard-lbl mono">{t.hazard.title}</span>
                  <div className="deck-grid cols-3">
                    <DeckHoldTile label={t.hazard.abortQt} action="QT_ABORT" hintText={t.hazard.hint} sentText={t.hazard.triggered} testId="hazard-qt-abort" onConfirm={(a) => { sendPower(a); setShip((s) => ({ ...s, quantum: "READY" })); pushAlert("warn", t.hazard.abortQt + " — " + t.hazard.triggered); }} />
                    <DeckHoldTile label={t.hazard.eject} action="SHIP_EJECT" hintText={t.hazard.hint} sentText={t.hazard.triggered} testId="hazard-eject" onConfirm={(a) => { sendPower(a); pushAlert("crit", t.hazard.eject + " — " + t.hazard.triggered); }} />
                    <DeckHoldTile label={t.hazard.selfDestruct} action="SHIP_SELF_DESTRUCT" hintText={t.hazard.hint} sentText={t.hazard.triggered} testId="hazard-self-destruct" onConfirm={(a) => { sendPower(a); pushAlert("crit", t.hazard.selfDestruct + " — " + t.hazard.triggered); }} />
                  </div>
                </div>
              </div>
            ) : null}

            {deckGroup === "luna" ? (
              <div className="deck-luna">
                <div className="deck-luna-controls">
                  <DeckTile label={voiceOn ? t.flight.voiceOn : t.flight.voiceOff} icon="voice" state={voiceOn ? t.flight.on : t.flight.off} on={voiceOn} testId="luna-voice-toggle" onClick={toggleLunaVoice} />
                  <div className="deck-luna-quick">
                    <button type="button" className="mfd-chip-btn" data-testid="luna-voice-test" onClick={() => playLunaClip("voice_on", { force: true })}>{L.lunaVoiceTest}</button>
                    <button type="button" className="mfd-chip-btn crit" data-testid="luna-missile-test" onClick={triggerTestMissileAlert}>{L.lunaMissileTest}</button>
                  </div>
                </div>
                <LunaVoicePanel
                  ctx={{
                    ship,
                    actor,
                    missileState: missileIsIncoming ? "MAJOR" : missileOn ? "MINOR" : "NONE",
                    mode,
                  }}
                  lang={lang}
                  voiceOn={voiceOn}
                  slowBrain={slowBrain}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onPlayClip={playLunaAnyClip}
                  onStopAudio={stopLunaAudio}
                  onAction={handleLunaVoiceAction}
                />
                <div className="mfd-luna-feed deck-luna-feed">
                  {alerts.slice(0, 4).map((a) => (
                    <div key={a.id} className={"luna-msg is-" + a.level}>
                      <span className="mono luna-ts">{a.time}</span>
                      <span>{a.text}</span>
                    </div>
                  ))}
                </div>
                {mode === "demo" ? (
                  <div className="mfd-demo-row">
                    <button type="button" className="mfd-chip-btn crit" onClick={() => runDemoEvent("shield")} data-testid="demo-ev-shield">{t.flight.evShieldHit}</button>
                    <button type="button" className="mfd-chip-btn crit" onClick={() => runDemoEvent("cm")} data-testid="demo-ev-cm">{t.flight.evLowCm}</button>
                    <button type="button" className="mfd-chip-btn warn" onClick={() => runDemoEvent("o2")} data-testid="demo-ev-o2">{t.flight.evLowO2}</button>
                    <button type="button" className="mfd-chip-btn ok" onClick={() => runDemoEvent("contract")} data-testid="demo-ev-contract">{t.flight.evContract}</button>
                    <button type="button" className="mfd-chip-btn" onClick={() => runDemoEvent("reset")}>{t.flight.evReset}</button>
                  </div>
                ) : null}
                <details className="cmd-log-details">
                  <summary className="mfd-lbl">{t.flight.cmdLogTitle} ({cmdLog.length})</summary>
                  <pre className="cmd-log mono">{cmdLog.join("\n")}</pre>
                </details>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <ModeSwitcher labels={L.modes} />
    </section>
  );
}

function ShieldReticle({ ship, t, compact = false, unknown = false }: { ship: MfdShipState; t: ReturnType<typeof useI18n>["t"]; compact?: boolean; unknown?: boolean }) {
  const face = (v: number) => (unknown ? "—" : v + "%");
  return (
    <div className={compact ? "mfd-reticle is-compact" : "mfd-reticle"} aria-label={t.flight.shields}>
      <svg viewBox="-34 0 308 240" className="mfd-shield-svg">
        <circle cx="120" cy="120" r="96" fill="none" stroke="rgba(56,214,245,0.12)" strokeWidth="1" />
        <circle cx="120" cy="120" r="68" fill="none" stroke="rgba(56,214,245,0.18)" strokeDasharray="3 4" />
        {/* 4 Shield Arcs */}
        <path d="M 60 52 A 90 90 0 0 1 180 52" fill="none" stroke={shieldColor(ship.shields.front)} strokeWidth="12" opacity={unknown ? 0.15 : Math.max(0.28, ship.shields.front / 100)} />
        <path d="M 180 188 A 90 90 0 0 1 60 188" fill="none" stroke={shieldColor(ship.shields.rear)} strokeWidth="12" opacity={unknown ? 0.15 : Math.max(0.28, ship.shields.rear / 100)} />
        <path d="M 52 180 A 90 90 0 0 1 52 60" fill="none" stroke={shieldColor(ship.shields.left)} strokeWidth="12" opacity={unknown ? 0.15 : Math.max(0.28, ship.shields.left / 100)} />
        <path d="M 188 60 A 90 90 0 0 1 188 180" fill="none" stroke={shieldColor(ship.shields.right)} strokeWidth="12" opacity={unknown ? 0.15 : Math.max(0.28, ship.shields.right / 100)} />
        {/* Dynamic Ship Silhouette */}
        <ShipSilhouette shipName={ship.shipName} />
        {/* Labels */}
        <text x="120" y="23" textAnchor="middle" fill={shieldColor(ship.shields.front)} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          {t.flight.faceFront} {face(ship.shields.front)}
        </text>
        <text x="120" y="228" textAnchor="middle" fill={shieldColor(ship.shields.rear)} fontSize="13" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          {t.flight.faceRear} {face(ship.shields.rear)}
        </text>
        <text x="19" y="124" textAnchor="end" fill={shieldColor(ship.shields.left)} fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          {face(ship.shields.left)}
        </text>
        <text x="221" y="124" textAnchor="start" fill={shieldColor(ship.shields.right)} fontSize="12" fontFamily="JetBrains Mono, monospace" fontWeight="700">
          {face(ship.shields.right)}
        </text>
      </svg>
    </div>
  );
}

function FuelBar({ label, pct, tone }: { label: string; pct: number | null; tone: "cyan" | "amber" }) {
  return (
    <div className="mfd-fuel-row">
      <div className="mfd-fuel-head">
        <span className="mfd-lbl">{label}</span>
        <b className="mono">{pct === null ? "—" : pct + "%"}</b>
      </div>
      <div className="mfd-bar">
        <i className={tone} style={{ width: `${pct ?? 0}%` }} />
      </div>
    </div>
  );
}




// =====================================================================
// ORBITA v1.2 — brand-themed MFD cockpit: Zone A (switchable MFD screens)
// + Zone B (tactile control deck). Logic above is unchanged from v1.1.
// =====================================================================

type MfdScreen = "self" | "power" | "fuel" | "comms";
const MFD_SCREENS: readonly MfdScreen[] = ["self", "power", "fuel", "comms"] as const;

const V12 = {
  ru: {
    settings: "Настройки",
    close: "Закрыть",
    link: "Связь с игрой",
    tools: "Инструменты",
    language: "Язык",
    about: "О приложении",
    demoShip: "Корабль для демо (стиль МФД)",
    demoShipHint: "В живом режиме стиль МФД берётся из модели корабля в телеметрии SC 5.0.",
    brandAuto: "Стиль по кораблю",
    screens: { self: "SELF STATUS", power: "POWER", fuel: "FUEL & NAV", comms: "COMMS" },
    screensSub: { self: "Щиты и броня", power: "Питание и системы", fuel: "Топливо и статус", comms: "Луна" },
    deck: { combat: "БОЙ", ship: "КОРАБЛЬ", systems: "СИСТЕМЫ", luna: "ЛУНА" },
    deckTitle: "ПУЛЬТ УПРАВЛЕНИЯ",
    mfdTitle: "МФД",
    shieldFwd: "Щиты вперёд",
    shieldBal: "Баланс щитов",
    shieldAft: "Щиты назад",
    shieldLeft: "Щиты влево",
    shieldRight: "Щиты вправо",
    decoy: "Ловушки",
    noise: "Шум",
    masterMode: "Режим",
    deckCombatScm: "БОЙ · SCM",
    deckCombatNav: "НАВ · NAV",
    sliderScm: "SCM",
    sliderScmSub: "БОЙ",
    sliderNav: "NAV",
    sliderNavSub: "ПОЛЁТ",
    sliderHint: "Сдвиньте ползунок",
    bannerScm: "РЕЖИМ SCM · БОЕВОЙ",
    bannerNav: "РЕЖИМ NAV · ЛЁТНЫЙ",
    modeNavOn: "Режим NAV · лётный",
    modeScmOn: "Режим SCM · боевой",
    autopilot: "Автопилот",
    fireMode: "ОГОНЬ",
    fireSalvo: "ЗАЛП",
    fireStagger: "ПООЧ.",
    turret: "Турель",
    turretNext: "След. турель",
    turretIn: "В ТУРЕЛИ",
    turretOut: "ВХОД",
    quantumJump: "Квантовый прыжок",
    route: "Звёздная карта / Маршрут",
    starmap: "КАРТА",
    noContract: "нет активного",
    qtMode: "Режим QT",
    gear: "Шасси",
    doors: "Двери / рампа",
    lights: "Свет",
    locks: "Замки",
    atc: "Взлёт / посадка",
    atcTakeoff: "ВЗЛЁТ",
    atcLanding: "ПОСАДКА",
    atcSent: "ЗАПРОС",
    alertMissile: "РАКЕТА!",
    alertFuel: "МАЛО ТОПЛИВА",
    alertDoor: "ДВЕРЬ ОТКРЫТА",
    objectives: "Цели",
    qtBlock: "КВАНТ",
    qtLeft: "ОСТАЛОСЬ",
    qtSpool: "РАСКРУТКА",
    qtCal: "КАЛИБРОВКА",
    vtol: "VTOL",
    quantum: "Квант",
    ping: "Пинг",
    mobi: "mobiGlas",
    power: "Питание",
    sysShields: "Щиты",
    sysWeapons: "Оружие",
    sysEngines: "Двигатели",
    sysCooler: "Охладители",
    sysRadar: "Радар",
    sysQuantum: "Квант. привод",
    sysLife: "СЖО",
    pdistTitle: "РАСПРЕДЕЛЕНИЕ ЭНЕРГИИ",
    pdistWeapons: "На оружие",
    pdistEngines: "На двигатели",
    pdistShields: "На щиты",
    pdistReset: "Поровну",
    repairAll: "Ремонт",
    sysReactor: "Реактор",
    localOnly: "ЛОКАЛЬНО",
    weaponsPower: "ОРУЖИЕ ПОД ПИТАНИЕМ",
    weaponsReady: "ГОТОВО",
    apiNote: "SC 5.0 API v1: пипсы питания, IR/EM и температуры узлов игра не передаёт",
    annunciators: "СИГНАЛИЗАТОРЫ",
    annNone: "нет предупреждений",
    location: "ЛОКАЦИЯ",
    contract: "КОНТРАКТ",
    gearState: "ШАССИ",
    modes: { flight: "ПОЛЁТ", mining: "МАЙНИНГ", salvage: "САЛЬВАЖ" },
    live: "LIVE",
    demo: "DEMO",
    qtDest: "ТОЧКА КВАНТА",
    cmNote: "Отстрел ловушек SC 5.0 API не передаёт — показан остаток",
    wifiHint: "Проверь, что на телефоне включён Wi-Fi (та же сеть, что у ПК)",
    lunaVoiceTest: "Тест голоса",
    lunaMissileTest: "Тест тревоги",
    missileLockTitle: "РАКЕТНЫЙ ЗАХВАТ!",
    missileIncomingTitle: "ПУСК РАКЕТЫ!",
    missileBtnDecoy: "ЛОВУШКИ",
    missileBtnNoise: "ПОМЕХИ",
    missileHide: "Скрыть",
  },
  en: {
    settings: "Settings",
    close: "Close",
    link: "Game link",
    tools: "Tools",
    language: "Language",
    about: "About",
    demoShip: "Demo ship (MFD style)",
    demoShipHint: "In live mode the MFD style follows the ship model from SC 5.0 telemetry.",
    brandAuto: "Style by ship",
    screens: { self: "SELF STATUS", power: "POWER", fuel: "FUEL & NAV", comms: "COMMS" },
    screensSub: { self: "Shields & hull", power: "Power & systems", fuel: "Fuel & status", comms: "Luna" },
    deck: { combat: "COMBAT", ship: "SHIP", systems: "SYSTEMS", luna: "LUNA" },
    deckTitle: "CONTROL DECK",
    mfdTitle: "MFD",
    shieldFwd: "Shields FWD",
    shieldBal: "Shields BAL",
    shieldAft: "Shields AFT",
    shieldLeft: "Shields LEFT",
    shieldRight: "Shields RIGHT",
    decoy: "Decoy",
    noise: "Noise",
    masterMode: "Master mode",
    deckCombatScm: "COMBAT · SCM",
    deckCombatNav: "NAV · FLIGHT",
    sliderScm: "SCM",
    sliderScmSub: "COMBAT",
    sliderNav: "NAV",
    sliderNavSub: "FLIGHT",
    sliderHint: "Drag the slider",
    bannerScm: "MODE SCM · COMBAT",
    bannerNav: "MODE NAV · FLIGHT",
    modeNavOn: "NAV mode · flight",
    modeScmOn: "SCM mode · combat",
    autopilot: "Autopilot",
    fireMode: "FIRE",
    fireSalvo: "SALVO",
    fireStagger: "STAG",
    turret: "Turret",
    turretNext: "Next turret",
    turretIn: "IN TURRET",
    turretOut: "ENTER",
    quantumJump: "Quantum jump",
    route: "Star map / Route",
    starmap: "MAP",
    noContract: "no active contract",
    qtMode: "QT mode",
    gear: "Landing gear",
    doors: "Doors / ramp",
    lights: "Lights",
    locks: "Locks",
    atc: "Takeoff / landing",
    atcTakeoff: "TAKEOFF",
    atcLanding: "LANDING",
    atcSent: "REQUEST",
    alertMissile: "MISSILE INBOUND",
    alertFuel: "LOW FUEL",
    alertDoor: "DOOR OPEN",
    objectives: "Objectives",
    qtBlock: "QUANTUM",
    qtLeft: "LEFT",
    qtSpool: "SPOOL",
    qtCal: "CALIBRATION",
    vtol: "VTOL",
    quantum: "Quantum",
    ping: "Ping",
    mobi: "mobiGlas",
    power: "Power",
    sysShields: "Shields",
    sysWeapons: "Weapons",
    sysEngines: "Engines",
    sysCooler: "Coolers",
    sysRadar: "Radar",
    sysQuantum: "Quantum drive",
    sysLife: "Life support",
    pdistTitle: "POWER DISTRIBUTION",
    pdistWeapons: "To weapons",
    pdistEngines: "To engines",
    pdistShields: "To shields",
    pdistReset: "Balanced",
    repairAll: "Repair",
    sysReactor: "Reactor",
    localOnly: "LOCAL",
    weaponsPower: "WEAPONS POWERED",
    weaponsReady: "READY",
    apiNote: "SC 5.0 API v1: power pips, IR/EM and component temps are not exposed by the game",
    annunciators: "ANNUNCIATORS",
    annNone: "no warnings",
    location: "LOCATION",
    contract: "CONTRACT",
    gearState: "GEAR",
    modes: { flight: "FLIGHT", mining: "MINING", salvage: "SALVAGE" },
    live: "LIVE",
    demo: "DEMO",
    qtDest: "QT TARGET",
    cmNote: "SC 5.0 API does not expose countermeasure launch — remaining count shown",
    wifiHint: "Check that Wi-Fi is on (same network as your PC)",
    lunaVoiceTest: "Test voice",
    lunaMissileTest: "Test alert",
    missileLockTitle: "MISSILE LOCK!",
    missileIncomingTitle: "MISSILE INCOMING!",
    missileBtnDecoy: "DECOYS",
    missileBtnNoise: "NOISE",
    missileHide: "Hide",
  },
} as const;

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

type DeckIconName =
  | "shieldFwd" | "shieldBal" | "shieldAft" | "shieldLeft" | "shieldRight" | "decoy" | "noise" | "mode" | "gear" | "doors" | "lights" | "lock"
  | "route" | "atc" | "vtol" | "quantum" | "ping" | "mobi" | "power" | "weapons" | "engines" | "cooler" | "radar" | "voice" | "hazard" | "autopilot" | "turret" | "turretNext";

function DeckIcon({ name }: { name: DeckIconName }) {
  const p = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "deck-ico",
  };
  switch (name) {
    case "shieldFwd":
      return (<svg {...p}><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" /><path d="M12 15V8M9 11l3-3 3 3" /></svg>);
    case "shieldAft":
      return (<svg {...p}><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" /><path d="M12 8v7M9 12l3 3 3-3" /></svg>);
    case "shieldLeft":
      return (<svg {...p}><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" /><path d="M15.5 12h-7M11 9.5l-2.5 2.5 2.5 2.5" /></svg>);
    case "shieldRight":
      return (<svg {...p}><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" /><path d="M8.5 12h7M13 9.5l2.5 2.5-2.5 2.5" /></svg>);
    case "shieldBal":
      return (<svg {...p}><path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z" /><path d="M8.5 12h7" /></svg>);
    case "decoy":
      return (<svg {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8" /><circle cx="12" cy="12" r="2.5" /></svg>);
    case "noise":
      return (<svg {...p}><path d="M4 12c2-4 4-4 6 0s4 4 6 0 3-3 4-1" /><path d="M4 17c2-4 4-4 6 0s4 4 6 0 3-3 4-1" opacity=".6" /><path d="M4 7c2-4 4-4 6 0s4 4 6 0 3-3 4-1" opacity=".6" /></svg>);
    case "mode":
      return (<svg {...p}><circle cx="12" cy="12" r="8" /><path d="M12 4v3M12 17v3M4 12h3M17 12h3" /><path d="M12 9l2 5-2-1-2 1z" fill="currentColor" /></svg>);
    case "gear":
      return (<svg {...p}><path d="M4 6h16" /><path d="M7 6v7M17 6v7M12 6v5" /><circle cx="7" cy="16.5" r="2.5" /><circle cx="17" cy="16.5" r="2.5" /><circle cx="12" cy="14" r="2" /></svg>);
    case "doors":
      return (<svg {...p}><path d="M4 4h16v16H4z" /><path d="M12 4v16" /><path d="M9.5 11v2M14.5 11v2" /></svg>);
    case "lights":
      return (<svg {...p}><path d="M9 4h4a6 6 0 0 1 0 12H9z" /><path d="M3 7h3M3 11h3M3 15h3" /><path d="M9 4v12" /></svg>);
    case "lock":
      return (<svg {...p}><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /><circle cx="12" cy="15.5" r="1.2" fill="currentColor" /></svg>);
    case "atc":
      // Up / down arrows: takeoff and landing clearance use the same ATC key.
      return (<svg {...p}><path d="M8 20V5" /><path d="M4.5 8.5L8 5l3.5 3.5" /><path d="M16 4v15" /><path d="M12.5 15.5L16 19l3.5-3.5" /></svg>);
    case "vtol":
      return (<svg {...p}><path d="M12 3v12" /><path d="M8 11l4 4 4-4" /><path d="M4 20h16" /><path d="M6 7h3M15 7h3" /></svg>);
    case "quantum":
      return (<svg {...p}><circle cx="12" cy="12" r="3" /><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-25 12 12)" /><path d="M19 5l2-2" /></svg>);
    case "ping":
      return (<svg {...p}><circle cx="12" cy="12" r="1.5" fill="currentColor" /><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7" /><path d="M5.5 5.5a9 9 0 0 0 0 13M18.5 5.5a9 9 0 0 1 0 13" /></svg>);
    case "route":
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /><path d="M7 17.5c2.5-1 4-3 5-5.5" strokeDasharray="1.6 1.6" /><circle cx="15.5" cy="7.5" r="1.6" fill="currentColor" /></svg>);
    case "mobi":
      return (<svg {...p}><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M10 6h4" /><circle cx="12" cy="17.5" r="1" fill="currentColor" /></svg>);
    case "power":
      return (<svg {...p}><path d="M12 3v9" /><path d="M6.3 6.5a8 8 0 1 0 11.4 0" /></svg>);
    case "weapons":
      return (<svg {...p}><circle cx="12" cy="12" r="7" /><path d="M12 2v5M12 17v5M2 12h5M17 12h5" /></svg>);
    case "engines":
      return (<svg {...p}><path d="M5 8h9l5 4-5 4H5z" /><path d="M2 10h2M2 14h2" /><path d="M9 8v8" /></svg>);
    case "cooler":
      return (<svg {...p}><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" /><path d="M9.5 4L12 6l2.5-2M9.5 20L12 18l2.5 2" /></svg>);
    case "radar":
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12l6-6" /><circle cx="15" cy="14" r="1" fill="currentColor" /></svg>);
    case "voice":
      return (<svg {...p}><path d="M4 9v6h4l5 4V5L8 9z" /><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" /></svg>);
    case "turret":
      return (<svg {...p}><path d="M5 14h14v4H5z" /><path d="M8 14V9h8v5" /><path d="M12 9V5" /><path d="M10 5h6" /><circle cx="12" cy="16" r="1" fill="currentColor" /></svg>);
    case "turretNext":
      return (<svg {...p}><path d="M4 14h10v4H4z" /><path d="M6 14V9h6v5" /><path d="M9 9V6" /><path d="M16 8l4 4-4 4" /></svg>);
    case "autopilot":
      return (<svg {...p}><circle cx="12" cy="13" r="8" /><path d="M12 13l4-4" /><path d="M9 3h6" /><path d="M12 3v2" /><path d="M18.5 7.5l1.2-1.2" /></svg>);
    case "hazard":
      return (<svg {...p}><path d="M12 3l10 18H2z" /><path d="M12 10v5" /><circle cx="12" cy="18" r=".8" fill="currentColor" /></svg>);
  }
}

interface TileProps {
  label: string;
  state?: string;
  icon: DeckIconName;
  on?: boolean;
  warn?: boolean;
  danger?: boolean;
  disabled?: boolean;
  testId?: string;
  onClick: () => void;
}

function DeckTile({ label, state, icon, on, warn, danger, disabled, testId, onClick }: TileProps) {
  const cls = ["deck-tile", on ? "is-on" : "", warn ? "is-warn" : "", danger ? "is-danger" : ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} data-testid={testId} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <i className="deck-led" aria-hidden="true" />
      <DeckIcon name={icon} />
      <span className="deck-label">{label}</span>
      {state ? <span className="deck-state mono">{state}</span> : null}
    </button>
  );
}

function DeckHoldTile({
  label,
  action,
  hintText,
  sentText,
  testId,
  onConfirm,
}: {
  label: string;
  action: HazardAction;
  hintText: string;
  sentText: string;
  testId: string;
  onConfirm: (a: HazardAction) => void;
}) {
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState<string>("");
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const firedRef = useRef(false);

  function cancelHold(showHint: boolean) {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startRef.current = null;
    setPct(0);
    if (showHint && !firedRef.current) {
      setMsg(hintText);
      window.setTimeout(() => setMsg((m) => (m === hintText ? "" : m)), 1600);
    }
  }

  function startHold() {
    firedRef.current = false;
    setMsg("");
    startRef.current = performance.now();
    const tick = (now: number) => {
      if (startRef.current === null) return;
      const elapsed = now - startRef.current;
      setPct(Math.min(100, Math.round((elapsed / HAZARD_HOLD_MS) * 100)));
      if (shouldTriggerHold(elapsed)) {
        firedRef.current = true;
        cancelHold(false);
        setMsg(sentText);
        onConfirm(action);
        window.setTimeout(() => setMsg((m) => (m === sentText ? "" : m)), 1800);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <button
      type="button"
      className="deck-tile is-danger"
      data-testid={testId}
      onPointerDown={startHold}
      onPointerUp={() => cancelHold(true)}
      onPointerLeave={() => cancelHold(false)}
      onPointerCancel={() => cancelHold(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) startHold();
      }}
      onKeyUp={() => cancelHold(true)}
    >
      <i className="deck-led" aria-hidden="true" />
      <span className="deck-hold-fill" style={{ width: pct + "%" }} />
      <DeckIcon name="hazard" />
      <span className="deck-label">{label}</span>
      <span className="deck-state mono">{msg || hintText}</span>
    </button>
  );
}



function SlotToggle({
  caption,
  left,
  right,
  rightActive,
  testId,
  onToggle,
}: {
  caption: string;
  left: string;
  right: string;
  rightActive: boolean;
  testId: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="deck-tile slot-toggle"
      data-testid={testId}
      data-side={rightActive ? "right" : "left"}
      aria-pressed={rightActive}
      aria-label={caption + ": " + (rightActive ? right : left)}
      onClick={onToggle}
    >
      <i className="deck-led" aria-hidden="true" />
      <span className="slot-toggle-cap mono">{caption}</span>
      <span className="slot-toggle-track" aria-hidden="true">
        <span className={rightActive ? "slot-toggle-opt" : "slot-toggle-opt is-on"}>{left}</span>
        <span className={rightActive ? "slot-toggle-opt is-on" : "slot-toggle-opt"}>{right}</span>
        <i className={rightActive ? "slot-toggle-thumb is-right" : "slot-toggle-thumb"} />
      </span>
    </button>
  );
}

function ModeSlider({
  mode,
  labels,
  onCommit,
  onTap,
  compact,
  active,
}: {
  mode: MasterMode;
  labels: { scm: string; scmSub: string; nav: string; navSub: string; hint: string };
  onCommit: (m: MasterMode) => void;
  onTap?: () => void;
  compact?: boolean;
  active?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: number; startX: number; dragged: boolean; progress: number } | null>(null);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  const rest = mode === "NAV" ? 1 : 0;
  const progress = dragProgress ?? rest;

  function progressFromX(clientX: number): number {
    const el = trackRef.current;
    if (!el) return rest;
    const r = el.getBoundingClientRect();
    const pad = compact ? 3 : 5;
    const thumb = r.width * (compact ? 0.48 : 0.46);
    const usable = Math.max(1, r.width - pad * 2 - thumb);
    return Math.max(0, Math.min(1, (clientX - r.left - pad - thumb / 2) / usable));
  }

  function finish(commit: boolean) {
    const d = dragRef.current;
    dragRef.current = null;
    setDragProgress(null);
    if (!commit || !d) return;
    if (!d.dragged) {
      onTap?.();
      return;
    }
    const next = resolveModeSliderRelease(mode, d.progress, d.dragged);
    if (next !== mode) {
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore
      }
      onCommit(next);
    }
  }

  return (
    <div
      ref={trackRef}
      className={[compact ? "mode-slider is-compact" : "mode-slider", dragProgress !== null ? "is-dragging" : "", compact && active ? "is-tab-active" : ""].filter(Boolean).join(" ")}
      data-testid="mode-slider"
      data-tab-active={compact ? (active ? "1" : "0") : undefined}
      data-mode={mode}
      role="switch"
      aria-checked={mode === "NAV"}
      aria-label={labels.scm + " / " + labels.nav}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        dragRef.current = { id: e.pointerId, startX: e.clientX, dragged: false, progress: rest };
        setDragProgress(rest);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (!d || d.id !== e.pointerId) return;
        if (Math.abs(e.clientX - d.startX) >= MODE_SLIDER_MIN_DRAG_PX) d.dragged = true;
        if (!d.dragged) return;
        d.progress = progressFromX(e.clientX);
        setDragProgress(d.progress);
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        if (!d || d.id !== e.pointerId) return;
        finish(true);
      }}
      onPointerCancel={() => finish(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className={mode === "SCM" ? "mode-slider-end is-active" : "mode-slider-end"}>
        <b>{labels.scm}</b>
        {labels.scmSub ? <small>{labels.scmSub}</small> : null}
      </span>
      <span className={mode === "NAV" ? "mode-slider-end is-active" : "mode-slider-end"}>
        <b>{labels.nav}</b>
        {labels.navSub ? <small>{labels.navSub}</small> : null}
      </span>
      <span
        className={mode === "NAV" ? "mode-slider-thumb is-nav" : "mode-slider-thumb"}
        style={{ left: compact ? `calc(3px + ${progress} * (100% - 6px - 48%))` : `calc(5px + ${progress} * (100% - 10px - 46%))` }}
        aria-hidden="true"
      >
        <b>{progress >= 0.5 ? labels.nav : labels.scm}</b>
        {compact ? null : <small>{labels.hint}</small>}
      </span>
    </div>
  );
}

function ModeSwitcher({ labels }: { labels: { flight: string; mining: string; salvage: string } }) {
  const go = (route: string) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    history.pushState(null, "", route === "flight" ? "/#/" : "/#/" + route);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  const items: Array<["flight" | "mining" | "salvage", string]> = [
    ["flight", labels.flight],
    ["mining", labels.mining],
    ["salvage", labels.salvage],
  ];
  return (
    <nav className="mfd-modes" aria-label="mode" data-testid="mfd-mode-switcher">
      {items.map(([id, label]) => (
        <a key={id} href={id === "flight" ? "/#/" : "/#/" + id} aria-current={id === "flight" ? "page" : undefined} data-testid={"modes-" + id} onClick={go(id)}>
          {label}
        </a>
      ))}
    </nav>
  );
}

/**
 * v1.2.14: 3-position spring-loaded momentary toggle switch (MOM)-0-(MOM).
 * Tap upper half OR swipe up -> +1 key press, lever snaps up and springs back to center.
 * Tap lower half OR swipe down -> -1 key press, lever snaps down and springs back to center.
 * Strictly 1 action per 1 tap/swipe (no auto-repeat or macros).
 */
function PowerMomentaryToggle({
  label,
  icon,
  tone,
  testId,
  upTestId,
  downTestId,
  onUp,
  onDown,
}: {
  label: string;
  icon: DeckIconName;
  tone: "weapons" | "engines" | "shields";
  testId: string;
  upTestId: string;
  downTestId: string;
  onUp: () => void;
  onDown: () => void;
}) {
  const [pos, setPos] = useState<"up" | "center" | "down">("center");
  const trackRef = useRef<HTMLDivElement | null>(null);
  const startYRef = useRef<number>(0);
  const midYRef = useRef<number>(0);
  const firedRef = useRef<boolean>(false);
  const activePointerRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const springTimerRef = useRef<number | null>(null);

  function fire(dir: "up" | "down") {
    setPos(dir);
    try { navigator.vibrate?.(18); } catch { /* ignore */ }
    if (dir === "up") onUp();
    else onDown();
    if (springTimerRef.current !== null) window.clearTimeout(springTimerRef.current);
    springTimerRef.current = window.setTimeout(() => {
      setPos("center");
      springTimerRef.current = null;
    }, 220);
  }

  useEffect(() => {
    return () => {
      if (springTimerRef.current !== null) window.clearTimeout(springTimerRef.current);
    };
  }, []);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    activePointerRef.current = e.pointerId;
    startYRef.current = e.clientY;
    midYRef.current = rect.top + rect.height / 2;
    firedRef.current = false;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerRef.current !== e.pointerId || firedRef.current) return;
    const dy = e.clientY - startYRef.current;
    if (Math.abs(dy) >= 14) {
      firedRef.current = true;
      suppressClickUntilRef.current = Date.now() + 400;
      fire(dy < 0 ? "up" : "down");
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (!firedRef.current) {
      firedRef.current = true;
      suppressClickUntilRef.current = Date.now() + 400;
      fire(e.clientY <= midYRef.current ? "up" : "down");
    }
  }

  function onPointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    firedRef.current = false;
  }

  return (
    <div className={"pdist-toggle is-" + tone + " pos-" + pos} data-testid={testId} data-pos={pos}>
      <div className="pdist-toggle-lbl">
        <DeckIcon name={icon} />
        <span>{label}</span>
      </div>
      <div
        ref={trackRef}
        className="pdist-toggle-housing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      >
        <button
          type="button"
          className="pdist-zone is-up mono"
          data-testid={upTestId}
          aria-label={label + " +"}
          onClick={() => {
            if (Date.now() < suppressClickUntilRef.current) return;
            fire("up");
          }}
        >
          <span>+</span>
        </button>
        <div className="pdist-slot" aria-hidden="true">
          <i className="pdist-tick is-top" />
          <i className="pdist-tick is-mid" />
          <i className="pdist-tick is-bot" />
          <div className="pdist-lever">
            <i className="pdist-lever-led" />
          </div>
        </div>
        <button
          type="button"
          className="pdist-zone is-down mono"
          data-testid={downTestId}
          aria-label={label + " -"}
          onClick={() => {
            if (Date.now() < suppressClickUntilRef.current) return;
            fire("down");
          }}
        >
          <span>−</span>
        </button>
      </div>
    </div>
  );
}
