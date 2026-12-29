import { useEffect, useRef, useState } from "react";
import {
  formatLunaVoiceActionLabel,
  hasWakeWord,
  matchLunaFastIntent,
  type LunaAnyClipKey,
  type LunaTelemetryContext,
  type LunaVoiceAction,
} from "@shared/lunaVoice";
import { EchoGate } from "../luna/echoGate";
import {
  isSlowBrainReady,
  SLOW_BRAIN_PRESETS,
  streamSlowBrain,
  type SlowBrainConfig,
  type SlowBrainPreset,
  type SlowBrainTurn,
} from "../luna/slowBrain";
import {
  createSpeechRecognizer,
  enqueueLocalTts,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  needsAndroidAudioPermission,
  speakLocalTts,
  stopLocalTts,
  type SpeechRecognizerHandle,
} from "../luna/voiceEngine";

export interface LunaDialogEntry {
  id: string;
  role: "pilot" | "luna";
  brain?: "fast" | "slow" | "notice";
  latencyMs?: number;
  firstSentenceMs?: number;
  model?: string;
  /** User-facing human-readable action badge, e.g. «нажала: Ловушки». */
  actionLabel?: string;
  /** Raw action code shown ONLY when the hidden debug toggle is enabled. */
  debugActionCode?: string;
  streaming?: boolean;
  text: string;
  time: string;
}

const QUICK_PROMPTS_RU = [
  "Луна, статус корабля",
  "Щиты?",
  "Топливо и квант",
  "Сколько ловушек?",
  "Сбрось ловушки",
  "Поставь помехи",
];

const QUICK_PROMPTS_EN = [
  "Luna, ship status",
  "Shields?",
  "Fuel and quantum",
  "How many decoys?",
  "Deploy decoys",
  "Deploy noise",
];

function nowShort(): string {
  return new Date().toTimeString().slice(0, 8);
}

function formatMicError(code: string, ru: boolean): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return ru
        ? "Нет доступа к микрофону. Разреши его в настройках устройства."
        : "Microphone permission denied. Allow it in device settings.";
    case "network":
      return ru
        ? "Нет сети для распознавания речи."
        : "Network unavailable for speech recognition.";
    case "audio":
      return ru
        ? "Не удалось включить микрофон."
        : "Could not access the microphone.";
    case "unavailable":
      return ru
        ? "Распознавание речи недоступно на этом устройстве."
        : "Speech recognition is unavailable on this device.";
    default:
      return ru
        ? "Не удалось распознать речь. Попробуй ещё раз."
        : "Could not recognize speech. Please try again.";
  }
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
  const [speaking, setSpeaking] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [wakeWordOnly, setWakeWordOnly] = useState(true);
  const [ttsReadouts, setTtsReadouts] = useState(true);
  const [interim, setInterim] = useState("");
  const [inputText, setInputText] = useState("");
  const [slowThinking, setSlowThinking] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [permPromptMode, setPermPromptMode] = useState<null | "ptt" | "handsfree">(null);
  const [debugMode, setDebugMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return new URLSearchParams(window.location.search).get("lunaDebug") === "1";
    } catch {
      return false;
    }
  });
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

  const recRef = useRef<SpeechRecognizerHandle | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const historyRef = useRef<SlowBrainTurn[]>([]);
  const debugTapRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: 0 });

  const echoGateRef = useRef<EchoGate | null>(null);
  if (!echoGateRef.current) {
    echoGateRef.current = new EchoGate({
      tailMs: 450,
      onGateChange: (gated) => {
        setSpeaking(gated);
        recRef.current?.setPaused(gated);
      },
    });
  }

  /** Stop Luna's audio/TTS & background AI and immediately release echo gate (PTT barge-in). */
  function interruptSpeech() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setSlowThinking(false);
    }
    onStopAudio();
    stopLocalTts();
    echoGateRef.current?.bargeIn();
  }

  function appendEntry(entry: Omit<LunaDialogEntry, "id" | "time">): string {
    const id = `lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setDialog((prev) => [
      {
        ...entry,
        id,
        time: nowShort(),
      },
      ...prev,
    ].slice(0, 14));
    return id;
  }

  function updateEntry(id: string, patch: Partial<LunaDialogEntry>) {
    setDialog((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }

  function playClipGated(key: LunaAnyClipKey, afterClip?: () => void) {
    const gate = echoGateRef.current;
    gate?.beginPlayback("clip");
    onPlayClip(key, () => {
      if (afterClip) {
        afterClip();
      }
      gate?.endPlayback("clip");
    });
  }

  function speakTtsGated(text: string, curLang: "ru" | "en", queue = false) {
    const gate = echoGateRef.current;
    const fn = queue ? enqueueLocalTts : speakLocalTts;
    fn(text, curLang, {
      onStart: () => gate?.beginPlayback("tts"),
      onEnd: () => gate?.endPlayback("tts"),
    });
  }

  function handleUtterance(raw: string, fromHandsFree = false) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    // Echo gating: ignore speech recognized while Luna is speaking (+ tail) in hands-free mode
    if (fromHandsFree && echoGateRef.current?.isGated()) {
      return;
    }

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

    // 1. Fast path (< 1 ms local deterministic telemetry & whitelisted single-key commands)
    const fast = matchLunaFastIntent(trimmed, curCtx, curLang);
    const actionLabel = fast.action ? formatLunaVoiceActionLabel(fast.action, curLang) : undefined;
    const debugActionCode = fast.action
      ? fast.action.kind === "key"
        ? `KEY:${fast.action.command}`
        : `MFD:${fast.action.action}`
      : undefined;

    appendEntry({
      role: "luna",
      brain: "fast",
      latencyMs: fast.fastLatencyMs,
      actionLabel,
      debugActionCode,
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
          ? () => speakTtsGated(fast.replyText, curLang, false)
          : undefined;
      if (fast.clipKey) {
        playClipGated(fast.clipKey, speakDynamic);
      } else if (speakDynamic) {
        speakDynamic();
      }
    }

    // 2. Optional background AI (user's own key only, off by default, SSE streaming)
    if (fast.needsSlowBrain) {
      if (!isSlowBrainReady(curSlow)) {
        const noticeText = curRu
          ? "Фоновые ответы ИИ выключены. Включи их со своим API-ключом в Настройках для свободных вопросов."
          : "Background AI replies are off. Enable them with your own API key in Settings for open-ended questions.";
        appendEntry({
          role: "luna",
          brain: "notice",
          text: noticeText,
        });
        if (voiceOnRef.current) {
          playClipGated("slow_brain_off");
        }
        return;
      }

      const ac = new AbortController();
      abortRef.current = ac;
      setSlowThinking(true);
      let streamEntryId: string | null = null;
      let startedSpeakingStream = false;

      streamSlowBrain({
        config: curSlow,
        transcript: trimmed,
        history: historyRef.current,
        ctx: curCtx,
        lang: curLang,
        signal: ac.signal,
        onDelta: (partialText) => {
          if (abortRef.current !== ac) return;
          if (!streamEntryId) {
            streamEntryId = appendEntry({
              role: "luna",
              brain: "slow",
              streaming: true,
              text: partialText,
            });
          } else {
            updateEntry(streamEntryId, { text: partialText });
          }
        },
        onSentence: (sentence) => {
          if (abortRef.current !== ac) return;
          if (voiceOnRef.current && ttsReadoutsRef.current && isSpeechSynthesisSupported()) {
            // Stop the brief "thinking" clip cleanly as soon as the first sentence is ready to speak
            if (!startedSpeakingStream) {
              startedSpeakingStream = true;
              onStopAudio();
              echoGateRef.current?.endPlayback("clip");
              speakTtsGated(sentence, curLang, false);
            } else {
              speakTtsGated(sentence, curLang, true);
            }
          }
        },
      })
        .then((res) => {
          if (abortRef.current !== ac) return;
          abortRef.current = null;
          setSlowThinking(false);
          historyRef.current = [...historyRef.current.slice(-6), { role: "assistant", content: res.text }];
          if (streamEntryId) {
            updateEntry(streamEntryId, {
              text: res.text,
              latencyMs: res.latencyMs,
              firstSentenceMs: res.firstSentenceMs,
              model: res.model,
              streaming: false,
            });
          } else {
            appendEntry({
              role: "luna",
              brain: "slow",
              latencyMs: res.latencyMs,
              firstSentenceMs: res.firstSentenceMs,
              model: res.model,
              text: res.text,
            });
          }
        })
        .catch((err: unknown) => {
          if (ac.signal.aborted) return;
          if (abortRef.current === ac) abortRef.current = null;
          setSlowThinking(false);
          if (streamEntryId) {
            updateEntry(streamEntryId, { streaming: false });
          }
          const msg = err instanceof Error ? err.message : String(err);
          appendEntry({
            role: "luna",
            brain: "notice",
            text: curRu ? `Ошибка ответа ИИ: ${msg}` : `AI reply error: ${msg}`,
          });
        });
    }
  }

  function startMicInternal(continuous: boolean) {
    setMicError(null);
    setPermPromptMode(null);
    // PTT barge-in: immediately interrupt Luna and open the echo gate
    interruptSpeech();
    recRef.current?.stop();

    const rec = createSpeechRecognizer({
      lang: langRef.current,
      continuous,
      onInterim: (t) => {
        if (continuous && echoGateRef.current?.isGated()) return;
        setInterim(t);
      },
      onFinal: (t) => handleUtterance(t, continuous),
      onSpeechStart: () => {
        if (!continuous) interruptSpeech();
      },
      onStateChange: (on) => {
        setListening(on);
        if (!on && !continuous) setInterim("");
      },
      onError: (code) => {
        if (code === "no-speech") return;
        setMicError(formatMicError(code, langRef.current === "ru"));
      },
    });
    if (!rec) {
      setMicError(
        langRef.current === "ru"
          ? "Распознавание речи недоступно в этом браузере."
          : "Speech recognition is unavailable in this browser.",
      );
      return;
    }
    recRef.current = rec;
    rec.start();
  }

  function requestMicStart(continuous: boolean) {
    if (needsAndroidAudioPermission()) {
      setPermPromptMode(continuous ? "handsfree" : "ptt");
      return;
    }
    startMicInternal(continuous);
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
      requestMicStart(false);
    }
  }

  function toggleHandsFree() {
    if (handsFree && listening) {
      setHandsFree(false);
      stopMic();
    } else {
      setHandsFree(true);
      requestMicStart(true);
    }
  }

  function handleHeaderTap() {
    const now = Date.now();
    if (now - debugTapRef.current.lastMs < 600) {
      debugTapRef.current.count += 1;
    } else {
      debugTapRef.current.count = 1;
    }
    debugTapRef.current.lastMs = now;
    if (debugTapRef.current.count >= 3) {
      debugTapRef.current.count = 0;
      setDebugMode((d) => !d);
    }
  }

  useEffect(() => {
    return () => {
      recRef.current?.stop();
      abortRef.current?.abort();
      stopLocalTts();
      echoGateRef.current?.dispose();
    };
  }, []);

  const quickPrompts = ru ? QUICK_PROMPTS_RU : QUICK_PROMPTS_EN;
  const statusLabel = speaking
    ? (ru ? "ГОВОРИТ…" : "SPEAKING…")
    : listening
      ? (ru ? "СЛУШАЮ…" : "LISTENING…")
      : (ru ? "ЛУНА · ГОЛОС" : "LUNA · VOICE");

  return (
    <div className="luna-voice-box" data-testid="luna-voice-panel">
      <div className="luna-voice-head mono">
        <span
          className={
            "luna-brain-pill " +
            (speaking ? "is-speaking" : listening ? "is-listening" : "is-fast")
          }
          data-testid="luna-voice-status"
          onClick={handleHeaderTap}
        >
          {statusLabel}
        </span>
        <button
          type="button"
          className={
            "luna-brain-pill " +
            (slowThinking ? "is-thinking" : slowReady ? "is-ready" : "is-off")
          }
          data-testid="luna-slow-status"
          onClick={onOpenSettings}
          title={ru ? "Настроить фоновые ответы ИИ (свой API-ключ)" : "Configure background AI replies (your own API key)"}
        >
          {slowThinking
            ? (ru ? "Думает…" : "Thinking…")
            : slowReady
              ? (ru ? "ИИ-ответы: вкл · ⚙" : "AI replies: on · ⚙")
              : (ru ? "ИИ-ответы: выкл · ⚙" : "AI replies: off · ⚙")}
        </button>
      </div>

      {permPromptMode ? (
        <div className="luna-perm-card" data-testid="luna-mic-permission-explain">
          <div className="luna-perm-text">
            {ru
              ? "Микрофон нужен только пока ты говоришь с Луной. Распознавание речи выполняет системная служба Android (обычно Google Speech)."
              : "The microphone is only active while you talk to Luna. Speech recognition is handled by Android's system speech service (typically Google Speech)."}
          </div>
          <div className="luna-perm-actions">
            <button
              type="button"
              className="mfd-chip-btn ok"
              data-testid="luna-mic-permission-confirm"
              onClick={() => startMicInternal(permPromptMode === "handsfree")}
            >
              {ru ? "Разрешить и слушать" : "Allow & listen"}
            </button>
            <button
              type="button"
              className="mfd-chip-btn"
              data-testid="luna-mic-permission-cancel"
              onClick={() => {
                setPermPromptMode(null);
                setHandsFree(false);
              }}
            >
              {ru ? "Отмена" : "Cancel"}
            </button>
          </div>
        </div>
      ) : null}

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
              : (ru ? "ГОВОРИТЬ" : "PUSH TO TALK")}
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
            <span>{ru ? "Озвучка цифр" : "Read numbers aloud"}</span>
          </label>
        ) : null}
      </div>

      {!sttSupported ? (
        <div className="luna-voice-hint mono" data-testid="luna-stt-fallback">
          {ru
            ? "Микрофон недоступен в этом браузере — используй быстрые фразы или ввод ниже."
            : "Microphone is unavailable in this browser — use the quick prompts or text input below."}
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
          →
        </button>
      </form>

      <div className="luna-dialog-feed" data-testid="luna-dialog-feed">
        {dialog.map((d) => (
          <div key={d.id} className={`luna-turn is-${d.role}${d.brain ? " brain-" + d.brain : ""}`}>
            <div className="luna-turn-meta mono">
              <b>{d.role === "pilot" ? (ru ? "ПИЛОТ" : "PILOT") : (ru ? "ЛУНА" : "LUNA")}</b>
              {d.actionLabel ? <span className="luna-tag is-act" data-testid="luna-action-badge">{d.actionLabel}</span> : null}
              {debugMode && typeof d.latencyMs === "number" ? (
                <span className="luna-tag is-debug" data-testid="luna-debug-timing">
                  {d.brain === "slow" ? `AI ${d.latencyMs}ms` : `${d.latencyMs}ms`}
                  {d.firstSentenceMs != null ? ` · 1st ${d.firstSentenceMs}ms` : ""}
                  {d.debugActionCode ? ` · ${d.debugActionCode}` : ""}
                </span>
              ) : null}
              <span className="luna-ts">{d.time}</span>
            </div>
            <div className="luna-turn-text">
              {d.text}
              {d.streaming ? <span className="luna-stream-cursor" aria-hidden="true">▌</span> : null}
            </div>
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
      endpoint: info.endpoint || config.endpoint,
      model: info.model || config.model,
    });
  }

  return (
    <div className="ck-drawer-sec" data-testid="luna-slow-brain-settings">
      <span className="ck-drawer-lbl">
        {ru ? "ЛУНА · ФОНОВЫЕ ОТВЕТЫ ИИ (ОПЦИОНАЛЬНО)" : "LUNA · BACKGROUND AI REPLIES (OPTIONAL)"}
      </span>
      <label className="luna-opt-chk">
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
          data-testid="slow-brain-enable"
        />
        <span>
          {ru
            ? "Включить для свободных вопросов (нужен свой ключ)"
            : "Enable for open-ended questions (your own API key)"}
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
              ? "Ключ хранится только локально на твоём устройстве. На выбранный провайдер уходит текст вопроса и текущая телеметрия корабля."
              : "Your key stays locally on your device. Only your question and live ship telemetry JSON are sent to your chosen provider."}
          </div>
        </div>
      ) : null}
    </div>
  );
}
