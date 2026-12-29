// On-device Web Speech API wrapper (Chrome Desktop + Android WebView / Capacitor)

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

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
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
}): { start: () => void; stop: () => void } | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;

  let rec: SpeechRecognitionLike | null = null;
  let wantListening = false;
  let restartTimer: number | null = null;

  const clearRestart = () => {
    if (restartTimer !== null) {
      window.clearTimeout(restartTimer);
      restartTimer = null;
    }
  };

  const spawn = () => {
    const instance = new Ctor();
    instance.lang = opts.lang === "ru" ? "ru-RU" : "en-US";
    instance.continuous = opts.continuous;
    instance.interimResults = true;
    instance.maxAlternatives = 1;

    instance.onstart = () => opts.onStateChange(true);
    instance.onspeechstart = () => opts.onSpeechStart?.();

    instance.onresult = (ev) => {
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
      if (ev.error === "aborted") return;
      opts.onError(ev.error);
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        wantListening = false;
        opts.onStateChange(false);
      }
    };

    instance.onend = () => {
      if (wantListening && opts.continuous) {
        clearRestart();
        restartTimer = window.setTimeout(() => {
          if (wantListening) {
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
    start() {
      wantListening = true;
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
      clearRestart();
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      rec = null;
      opts.onStateChange(false);
    },
  };
}

export function speakLocalTts(text: string, lang: "ru" | "en"): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = lang === "ru" ? "ru-RU" : "en-US";
    utt.rate = 1.06;
    utt.pitch = 1.04;
    const voices = window.speechSynthesis.getVoices();
    const prefix = lang === "ru" ? "ru" : "en";
    const preferred =
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix) && /female|google|milena|irina|samantha|victoria|sarah/i.test(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (preferred) utt.voice = preferred;
    window.speechSynthesis.speak(utt);
  } catch {
    // ignore speech synthesis errors
  }
}

export function stopLocalTts(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
