// Speech recognition & local TTS wrapper:
// - Android APK: native Android SpeechRecognizer via window.OrbitaNative (NativeSpeechBridge.kt)
// - Web browsers: Web Speech API fallback

export interface OrbitaNativeSpeechInterface {
  isSpeechAvailable?: () => boolean;
  hasAudioPermission?: () => boolean;
  startSpeech?: (lang: string, continuous: boolean) => void;
  stopSpeech?: () => void;
  setSpeechPaused?: (paused: boolean) => void;
}

export interface NativeSpeechEvent {
  type: "state" | "speechStart" | "partial" | "final" | "error" | "permission";
  listening?: boolean;
  text?: string;
  error?: string;
  granted?: boolean;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string; confidence: number };
    };
  };
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export type SpeechBackend = "android-native" | "web-speech" | "none";

export interface SpeechRecognizerHandle {
  backend: Exclude<SpeechBackend, "none">;
  start: () => void;
  stop: () => void;
  /** Pause/resume recognition for echo gating without losing continuous mode. */
  setPaused: (paused: boolean) => void;
}

type OrbitaWindow = Window & {
  OrbitaNative?: OrbitaNativeSpeechInterface;
  __orbitaNativeSpeechEvent?: (ev: NativeSpeechEvent) => void;
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

function getOrbitaNative(): OrbitaNativeSpeechInterface | null {
  if (typeof window === "undefined") return null;
  const native = (window as OrbitaWindow).OrbitaNative;
  if (!native || typeof native.startSpeech !== "function" || typeof native.stopSpeech !== "function") {
    return null;
  }
  return native;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as OrbitaWindow;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function getSpeechBackend(): SpeechBackend {
  const native = getOrbitaNative();
  if (native) {
    try {
      if (!native.isSpeechAvailable || native.isSpeechAvailable()) {
        return "android-native";
      }
    } catch {
      // fall through to web speech
    }
  }
  if (getSpeechRecognitionCtor() !== null) return "web-speech";
  return "none";
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechBackend() !== "none";
}

/** True on Android APK when RECORD_AUDIO has not been granted yet. */
export function needsAndroidAudioPermission(): boolean {
  const native = getOrbitaNative();
  if (!native || typeof native.hasAudioPermission !== "function") return false;
  try {
    return !native.hasAudioPermission();
  } catch {
    return false;
  }
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

export function createSpeechRecognizer(opts: {
  lang: "ru" | "en";
  continuous: boolean;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onSpeechStart?: () => void;
  onStateChange: (listening: boolean) => void;
  onError: (code: string) => void;
  onPermissionChange?: (granted: boolean) => void;
}): SpeechRecognizerHandle | null {
  const backend = getSpeechBackend();
  if (backend === "none") return null;

  if (backend === "android-native") {
    const native = getOrbitaNative()!;
    const w = window as OrbitaWindow;
    let active = false;
    let paused = false;

    const handler = (ev: NativeSpeechEvent) => {
      if (!active) return;
      switch (ev.type) {
        case "permission":
          opts.onPermissionChange?.(Boolean(ev.granted));
          break;
        case "state":
          opts.onStateChange(Boolean(ev.listening));
          break;
        case "speechStart":
          if (!paused) opts.onSpeechStart?.();
          break;
        case "partial":
          if (!paused && ev.text) opts.onInterim(ev.text);
          break;
        case "final":
          opts.onInterim("");
          if (!paused && ev.text) opts.onFinal(ev.text);
          break;
        case "error":
          if (ev.error) opts.onError(ev.error);
          break;
      }
    };

    return {
      backend: "android-native",
      start() {
        active = true;
        paused = false;
        w.__orbitaNativeSpeechEvent = handler;
        native.startSpeech?.(opts.lang, opts.continuous);
      },
      stop() {
        active = false;
        paused = false;
        if (w.__orbitaNativeSpeechEvent === handler) {
          w.__orbitaNativeSpeechEvent = undefined;
        }
        native.stopSpeech?.();
        opts.onStateChange(false);
      },
      setPaused(nextPaused: boolean) {
        if (!active || paused === nextPaused) return;
        paused = nextPaused;
        if (paused) opts.onInterim("");
        native.setSpeechPaused?.(paused);
      },
    };
  }

  // Web Speech API fallback
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  let rec: SpeechRecognitionLike | null = null;
  let wantListening = false;
  let paused = false;
  let restartTimer: number | null = null;

  const clearRestart = () => {
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const spawn = () => {
    if (!wantListening || paused) return;
    const instance = new Ctor();
    instance.lang = opts.lang === "ru" ? "ru-RU" : "en-US";
    instance.continuous = opts.continuous;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    instance.onstart = () => {
      if (wantListening && !paused) opts.onStateChange(true);
    };
    instance.onspeechstart = () => {
      if (wantListening && !paused) opts.onSpeechStart?.();
    };

    instance.onresult = (ev) => {
      if (!wantListening || paused) return;
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const transcript = res[0]?.transcript || "";
        if (res.isFinal) {
          opts.onInterim("");
          if (transcript.trim()) opts.onFinal(transcript.trim());
        } else {
          interim += transcript;
        }
      }
      if (interim) opts.onInterim(interim.trim());
    };

    instance.onerror = (ev) => {
      if (ev.error === "aborted" || paused) return;
      opts.onError(ev.error);
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        wantListening = false;
        opts.onStateChange(false);
      }
    };

    instance.onend = () => {
      if (paused) return;
      if (wantListening && opts.continuous) {
        clearRestart();
        restartTimer = window.setTimeout(() => {
          if (wantListening && !paused) {
            try {
              spawn();
            } catch {
              wantListening = false;
              opts.onStateChange(false);
            }
          }
        }, 250);
      } else {
        wantListening = false;
        opts.onStateChange(false);
      }
    };

    rec = instance;
    instance.start();
  };

  return {
    backend: "web-speech",
    start() {
      wantListening = true;
      paused = false;
      clearRestart();
      try {
        rec?.abort();
      } catch {
        // ignore
      }
      spawn();
    },
    stop() {
      wantListening = false;
      paused = false;
      clearRestart();
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      rec = null;
      opts.onStateChange(false);
    },
    setPaused(nextPaused: boolean) {
      if (!wantListening || paused === nextPaused) return;
      paused = nextPaused;
      clearRestart();
      if (paused) {
        opts.onInterim("");
        try {
          rec?.abort();
        } catch {
          // ignore
        }
        rec = null;
      } else if (opts.continuous) {
        restartTimer = window.setTimeout(() => {
          if (wantListening && !paused) {
            try {
              spawn();
            } catch {
              wantListening = false;
              opts.onStateChange(false);
            }
          }
        }, 120);
      }
    },
  };
}

export interface LocalTtsCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
}

let activeTtsCount = 0;

function pickPreferredVoice(lang: "ru" | "en"): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const prefix = lang === "ru" ? "ru" : "en";
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix) && /female|google|milena|irina|samantha|victoria|sarah/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix))
  );
}

/** Speak a single utterance (cancels any currently queued TTS). */
export function speakLocalTts(text: string, lang: "ru" | "en", callbacks?: LocalTtsCallbacks): void {
  if (!isSpeechSynthesisSupported() || !text.trim()) {
    callbacks?.onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    activeTtsCount = 0;
    enqueueLocalTts(text, lang, callbacks);
  } catch {
    callbacks?.onEnd?.();
  }
}

/** Queue a sentence for local TTS without cancelling the sentence currently playing (used by SSE streaming). */
export function enqueueLocalTts(text: string, lang: "ru" | "en", callbacks?: LocalTtsCallbacks): void {
  const clean = text.trim();
  if (!isSpeechSynthesisSupported() || !clean) {
    callbacks?.onEnd?.();
    return;
  }
  try {
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = lang === "ru" ? "ru-RU" : "en-US";
    utt.rate = 1.06;
    utt.pitch = 1.04;
    const preferred = pickPreferredVoice(lang);
    if (preferred) utt.voice = preferred;

    let finished = false;
    const markDone = () => {
      if (finished) return;
      finished = true;
      activeTtsCount = Math.max(0, activeTtsCount - 1);
      if (activeTtsCount === 0) {
        callbacks?.onEnd?.();
      }
    };

    activeTtsCount += 1;
    if (activeTtsCount === 1) {
      callbacks?.onStart?.();
    }
    utt.onend = markDone;
    utt.onerror = markDone;
    window.speechSynthesis.speak(utt);
  } catch {
    activeTtsCount = 0;
    callbacks?.onEnd?.();
  }
}

export function stopLocalTts(): void {
  activeTtsCount = 0;
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
