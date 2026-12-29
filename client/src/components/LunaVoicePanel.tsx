import { useEffect, useRef, useState } from "react";
import {
  hasWakeWord,
  matchLunaFastIntent,
  type LunaAnyClipKey,
  type LunaTelemetryContext,
  type LunaVoiceAction,
} from "@shared/lunaVoice";
import {
  isSlowBrainReady,
  querySlowBrain,
  SLOW_BRAIN_PRESETS,
  type SlowBrainConfig,
  type SlowBrainPreset,
  type SlowBrainTurn,
} from "../luna/slowBrain";
import {
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakLocalTts,
  stopLocalTts,
} from "../luna/voiceEngine";

export interface LunaDialogEntry {
  id: string;
  role: "pilot" | "luna";
  brain?: "fast" | "slow" | "notice";
  latencyMs?: number;
  model?: string;
  actionTag?: string;
  text: string;
  time: string;
}

const QUICK_PROMPTS_RU = [
  "Луна, статус корабля",
  "Щиты?",
  "Топливо и квант",
  "Сколько ловушек?",
  "Сбрось ловушки",
  "Что делать при обстреле?",
];

const QUICK_PROMPTS_EN = [
  "Luna, ship status",
  "Shields?",
  "Fuel and quantum",
  "How many decoys?",
  "Deploy decoys",
  "Tactics under fire?",
];

function nowShort(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function LunaVoicePanel(props: {
  ctx: LunaTelemetryContext;
  lang: "ru" | "en";
  voiceOn: boolean;
  slowBrain: SlowBrainConfig;
  onOpenSettings: () => void;
  onPlayClip: (key: LunaAnyClipKey, onEnded?: () => void) => void;
  onStopAudio: () => void;
  onAction: (action: LunaVoiceAction) => void;
}) {
  const { ctx, lang, voiceOn, slowBrain, onOpenSettings, onPlayClip, onStopAudio, onAction } = props;
  const ru = lang === "ru";

  const [listening, setListening] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [wakeWordOnly, setWakeWordOnly] = useState(true);
  const [ttsReadouts, setTtsReadouts] = useState(true);
  const [interim, setInterim] = useState("");
  const [inputText, setInputText] = useState("");
  const [slowThinking, setSlowThinking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<LunaDialogEntry[]>(() => [
    {
      id: "init-luna",
      role: "luna",
      brain: "fast",
      text: ru
        ? "Голосовой канал открыт. Спроси про щиты, топливо, ловушки или дай команду."
        : "Voice channel open. Ask about shields, fuel, decoys, or give a single-key command.",
      time: nowShort(),
    },
  ]);

  const sttSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const slowReady = isSlowBrainReady(slowBrain);

  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const langRef = useRef(lang);
  langRef.current = lang;
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;
  const slowBrainRef = useRef(slowBrain);
  slowBrainRef.current = slowBrain;
  const ttsReadoutsRef = useRef(ttsReadouts);
  ttsReadoutsRef.current = ttsReadouts;
  const wakeWordOnlyRef = useRef(wakeWordOnly);
  wakeWordOnlyRef.current = wakeWordOnly;
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  const recRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<SlowBrainTurn[]>([]);

  function interruptSpeech() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setSlowThinking(false);
    }
    onStopAudio();
    stopLocalTts();
  }

  function appendEntry(entry: Omit<LunaDialogEntry, "id" | "time">) {
    setDialog((prev) => [
      {
        ...entry,
        id: `lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: nowShort(),
      },
      ...prev,
    ].slice(0, 14));
  }

  function handleUtterance(raw: string, fromHandsFree = false) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (fromHandsFree && wakeWordOnlyRef.current && !hasWakeWord(trimmed)) {
      return;
    }

    interruptSpeech();
    setMicError(null);

    const curLang = langRef.current;
    const curRu = curLang === "ru";
    const curCtx = ctxRef.current;
    const curSlow = slowBrainRef.current;

    appendEntry({ role: "pilot", text: trimmed });

    // 1. FAST BRAIN (< 1ms local deterministic telemetry & single-key commands)
    const fast = matchLunaFastIntent(trimmed, curCtx, curLang);
    const actionTag = fast.action
      ? fast.action.kind === "key"
        ? `KEY: ${fast.action.command}`
        : `MFD: ${fast.action.action}`
      : undefined;

    appendEntry({
      role: "luna",
      brain: "fast",
      latencyMs: fast.fastLatencyMs,
      actionTag,
      text: fast.replyText,
    });

    if (fast.action) {
      onAction(fast.action);
    }

    historyRef.current = [
      ...historyRef.current.slice(-6),
      { role: "user", content: trimmed },
      ...(fast.needsSlowBrain ? [] : [{ role: "assistant" as const, content: fast.replyText }]),
    ];

    // Play Sarah prerecorded clip immediately, then optional on-device TTS for dynamic numbers
    if (voiceOnRef.current) {
      const speakDynamic =
        fast.speakDynamicText && ttsReadoutsRef.current && isSpeechSynthesisSupported()
          ? () => speakLocalTts(fast.replyText, curLang)
          : undefined;
      if (fast.clipKey) {
        onPlayClip(fast.clipKey, speakDynamic);
      } else if (speakDynamic) {
        speakDynamic();
      }
    }

    // 2. SLOW BRAIN (optional user-key LLM in background)
    if (fast.needsSlowBrain) {
      if (!isSlowBrainReady(curSlow)) {
        const noticeText = curRu
          ? "Фоновый ИИ выключен. Включи его со своим API-ключом в Настройках для свободных вопросов."
          : "Background AI is off. Enable it with your own API key in Settings for open-ended questions.";
        appendEntry({
          role: "luna",
          brain: "notice",
          text: noticeText,
        });
        if (voiceOnRef.current) {
          onPlayClip("slow_brain_off");
        }
        return;
      }

      const ac = new AbortController();
      abortRef.current = ac;
      setSlowThinking(true);

      querySlowBrain({
        config: curSlow,
        transcript: trimmed,
        history: historyRef.current,
        ctx: curCtx,
        lang: curLang,
        signal: ac.signal,
      })
        .then((res) => {
          if (abortRef.current !== ac) return;
          abortRef.current = null;
          setSlowThinking(false);
          historyRef.current = [...historyRef.current.slice(-6), { role: "assistant", content: res.text }];
          appendEntry({
            role: "luna",
            brain: "slow",
            latencyMs: res.latencyMs,
            model: res.model,
            text: res.text,
          });
          if (voiceOnRef.current && ttsReadoutsRef.current && isSpeechSynthesisSupported()) {
            speakLocalTts(res.text, curLang);
          }
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted) return;
          if (abortRef.current === ac) abortRef.current = null;
          setSlowThinking(false);
          const msg = err instanceof Error ? err.message : String(err);
          appendEntry({
            role: "luna",
            brain: "notice",
            text: curRu ? `Ошибка фонового ИИ: ${msg}` : `Background AI error: ${msg}`,
          });
        });
    }
  }

  function startMic(continuous: boolean) {
    setMicError(null);
    interruptSpeech();
    recRef.current?.stop();
    const rec = createSpeechRecognizer({
      lang: langRef.current,
      continuous,
      onInterim: (t) => setInterim(t),
      onFinal: (t) => handleUtterance(t, continuous),
      onSpeechStart: () => interruptSpeech(),
      onStateChange: (on) => {
        setListening(on);
        if (!on && !continuous) setInterim("");
      },
      onError: (code) => {
        if (code === "no-speech") return;
        setMicError(
          code === "not-allowed"
            ? (ru ? "Нет доступа к микрофону" : "Microphone permission denied")
            : `STT: ${code}`,
        );
      },
    });
    if (!rec) {
      setMicError(ru ? "Браузер не поддерживает Web Speech API" : "Browser does not support Web Speech API");
      return;
    }
    recRef.current = rec;
    rec.start();
  }

  function stopMic() {
    recRef.current?.stop();
    recRef.current = null;
    setListening(false);
    setInterim("");
  }

  function togglePtt() {
    if (listening && !handsFree) {
      stopMic();
    } else {
      setHandsFree(false);
      startMic(false);
    }
  }

  function toggleHandsFree() {
    if (handsFree && listening) {
      setHandsFree(false);
      stopMic();
    } else {
      setHandsFree(true);
      startMic(true);
    }
  }

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      abortRef.current?.abort();
      stopLocalTts();
    };
  }, []);

  const quickPrompts = ru ? QUICK_PROMPTS_RU : QUICK_PROMPTS_EN;

  return (
    <div className="luna-voice-box" data-testid="luna-voice-panel">
      <div className="luna-voice-head mono">
        <span className="luna-brain-pill is-fast">FAST &lt;1ms</span>
        <button
          type="button"
          className={
            "luna-brain-pill " +
            (slowThinking ? "is-thinking" : slowReady ? "is-ready" : "is-off")
          }
          data-testid="luna-slow-status"
          onClick={onOpenSettings}
          title={ru ? "Настроить фоновый ИИ (свой API-ключ)" : "Configure background AI (your own API key)"}
        >
          {slowThinking
            ? (ru ? "SLOW: ДУМАЮ…" : "SLOW: THINKING…")
            : slowReady
              ? `SLOW: ${slowBrain.model.split("/").pop()}`
              : (ru ? "SLOW: ВЫКЛ · ⚙" : "SLOW: OFF · ⚙")}
        </button>
      </div>

      <div className="luna-mic-row">
        <button
          type="button"
          className={"luna-ptt-btn" + (listening && !handsFree ? " is-live" : "")}
          data-testid="luna-ptt-btn"
          disabled={!sttSupported}
          onClick={togglePtt}
        >
          <span className="luna-mic-dot" aria-hidden="true" />
          <span>
            {listening && !handsFree
              ? (ru ? "СЛУШАЮ… (СТОП)" : "LISTENING… (STOP)")
              : (ru ? "ГОВОРИТЬ (PTT)" : "PUSH TO TALK")}
          </span>
        </button>
        <button
          type="button"
          className={"mfd-chip-btn" + (handsFree && listening ? " ok" : "")}
          data-testid="luna-handsfree-btn"
          disabled={!sttSupported}
          onClick={toggleHandsFree}
        >
          {handsFree && listening
            ? (ru ? "СВОБОДНЫЕ РУКИ: ВКЛ" : "HANDS-FREE: ON")
            : (ru ? "СВОБОДНЫЕ РУКИ" : "HANDS-FREE")}
        </button>
      </div>

      <div className="luna-voice-opts mono">
        <label className="luna-opt-chk">
          <input
            type="checkbox"
            checked={wakeWordOnly}
            onChange={(e) => setWakeWordOnly(e.target.checked)}
            data-testid="luna-wakeword-toggle"
          />
          <span>{ru ? "Только по «Луна» (в авто)" : "Wake word «Luna» (hands-free)"}</span>
        </label>
        {ttsSupported ? (
          <label className="luna-opt-chk">
            <input
              type="checkbox"
              checked={ttsReadouts}
              onChange={(e) => setTtsReadouts(e.target.checked)}
              data-testid="luna-tts-toggle"
            />
            <span>{ru ? "Озвучка цифр (TTS)" : "Read numbers (TTS)"}</span>
          </label>
        ) : null}
      </div>

      {!sttSupported ? (
        <div className="luna-voice-hint mono" data-testid="luna-stt-fallback">
          {ru
            ? "Микрофон (Web Speech API) недоступен в этом браузере — используй кнопки или ввод ниже."
            : "Web Speech API is unavailable in this browser — use the quick prompts or text input below."}
        </div>
      ) : null}

      {interim ? (
        <div className="luna-interim mono" data-testid="luna-interim">
          🎙 {interim}…
        </div>
      ) : null}

      {micError ? (
        <div className="luna-voice-err mono" data-testid="luna-mic-error">
          {micError}
        </div>
      ) : null}

      <div className="luna-quick-prompts" data-testid="luna-quick-prompts">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className="luna-prompt-chip"
            onClick={() => handleUtterance(prompt, false)}
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        className="luna-text-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!inputText.trim()) return;
          const q = inputText.trim();
          setInputText("");
          handleUtterance(q, false);
        }}
      >
        <input
          type="text"
          className="mono luna-text-input"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={ru ? "Сказать Луне… (Enter)" : "Say to Luna… (Enter)"}
          data-testid="luna-text-input"
        />
        <button type="submit" className="mfd-chip-btn ok" data-testid="luna-text-send">
          {ru ? "→" : "→"}
        </button>
      </form>

      <div className="luna-dialog-feed" data-testid="luna-dialog-feed">
        {dialog.map((d) => (
          <div key={d.id} className={`luna-turn is-${d.role}${d.brain ? " brain-" + d.brain : ""}`}>
            <div className="luna-turn-meta mono">
              <b>{d.role === "pilot" ? (ru ? "ПИЛОТ" : "PILOT") : (ru ? "ЛУНА" : "LUNA")}</b>
              {d.brain === "fast" && typeof d.latencyMs === "number" ? (
                <span className="luna-tag is-fast">FAST {d.latencyMs}ms</span>
              ) : null}
              {d.brain === "slow" && typeof d.latencyMs === "number" ? (
                <span className="luna-tag is-slow">SLOW {d.latencyMs}ms</span>
              ) : null}
              {d.actionTag ? <span className="luna-tag is-act">{d.actionTag}</span> : null}
              <span className="luna-ts">{d.time}</span>
            </div>
            <div className="luna-turn-text">{d.text}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LunaSlowBrainSettings(props: {
  config: SlowBrainConfig;
  lang: "ru" | "en";
  onChange: (next: SlowBrainConfig) => void;
}) {
  const { config, lang, onChange } = props;
  const ru = lang === "ru";

  function selectPreset(preset: SlowBrainPreset) {
    const info = SLOW_BRAIN_PRESETS[preset];
    onChange({
      ...config,
      preset,
      endpoint: preset === "custom" ? config.endpoint : info.endpoint,
      model: preset === "custom" ? config.model : info.model,
    });
  }

  return (
    <div className="ck-drawer-sec" data-testid="luna-slow-brain-settings">
      <span className="ck-drawer-lbl">
        {ru ? "ЛУНА · ФОНОВЫЙ ИИ (SLOW BRAIN)" : "LUNA · BACKGROUND AI (SLOW BRAIN)"}
      </span>
      <label className="luna-opt-chk mono">
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
          data-testid="slow-brain-enable"
        />
        <span>
          {ru
            ? "Включить фоновый ИИ со своим ключом (по умолч. выкл)"
            : "Enable background AI with your own key (off by default)"}
        </span>
      </label>

      {config.enabled ? (
        <div className="luna-slow-fields">
          <div className="luna-preset-row">
            {(Object.keys(SLOW_BRAIN_PRESETS) as SlowBrainPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={"mfd-chip-btn" + (config.preset === p ? " ok" : "")}
                data-testid={"slow-preset-" + p}
                onClick={() => selectPreset(p)}
              >
                {SLOW_BRAIN_PRESETS[p].label}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="mono"
            value={config.endpoint}
            placeholder="https://api.openai.com/v1/chat/completions"
            onChange={(e) => onChange({ ...config, endpoint: e.target.value })}
            data-testid="slow-brain-endpoint"
          />
          <input
            type="text"
            className="mono"
            value={config.model}
            placeholder="gpt-4o-mini"
            onChange={(e) => onChange({ ...config, model: e.target.value })}
            data-testid="slow-brain-model"
          />
          {SLOW_BRAIN_PRESETS[config.preset].needsKey ? (
            <input
              type="password"
              className="mono"
              value={config.apiKey}
              placeholder={ru ? "Твой API-ключ (хранится только локально)" : "Your API key (stored locally only)"}
              onChange={(e) => onChange({ ...config, apiKey: e.target.value })}
              data-testid="slow-brain-key"
              autoComplete="off"
            />
          ) : null}
          <div className="luna-voice-hint mono">
            {ru
              ? "Ключ хранится только в localStorage твоего устройства и отправляется напрямую выбранному провайдеру."
              : "Your key stays in localStorage on your device and is sent directly to your chosen provider."}
          </div>
        </div>
      ) : null}
    </div>
  );
}
