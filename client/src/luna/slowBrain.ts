import { buildSlowBrainSystemPrompt, type LunaTelemetryContext } from "@shared/lunaVoice";

export type SlowBrainPreset = "openai" | "xai" | "openrouter" | "ollama" | "custom";

export interface SlowBrainConfig {
  enabled: boolean;
  preset: SlowBrainPreset;
  endpoint: string;
  model: string;
  apiKey: string;
}

export const LS_LUNA_SLOW_BRAIN = "orbita_luna_slow_brain_v1";

export const SLOW_BRAIN_PRESETS: Record<SlowBrainPreset, { label: string; endpoint: string; model: string; needsKey: boolean }> = {
  openai: {
    label: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    needsKey: true,
  },
  xai: {
    label: "xAI (Grok)",
    endpoint: "https://api.x.ai/v1/chat/completions",
    model: "grok-3-mini",
    needsKey: true,
  },
  openrouter: {
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    model: "openai/gpt-4o-mini",
    needsKey: true,
  },
  ollama: {
    label: "Ollama (Local)",
    endpoint: "http://127.0.0.1:11434/v1/chat/completions",
    model: "llama3.2:3b",
    needsKey: false,
  },
  custom: {
    label: "Custom OpenAI-compatible",
    endpoint: "",
    model: "",
    needsKey: true,
  },
};

export const DEFAULT_SLOW_BRAIN_CONFIG: SlowBrainConfig = {
  enabled: false,
  preset: "openai",
  endpoint: SLOW_BRAIN_PRESETS.openai.endpoint,
  model: SLOW_BRAIN_PRESETS.openai.model,
  apiKey: "",
};

export function loadSlowBrainConfig(): SlowBrainConfig {
  if (typeof window === "undefined") return { ...DEFAULT_SLOW_BRAIN_CONFIG };
  try {
    const raw = localStorage.getItem(LS_LUNA_SLOW_BRAIN);
    if (!raw) return { ...DEFAULT_SLOW_BRAIN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SlowBrainConfig>;
    const preset: SlowBrainPreset =
      parsed.preset && parsed.preset in SLOW_BRAIN_PRESETS ? parsed.preset : "openai";
    return {
      enabled: Boolean(parsed.enabled),
      preset,
      endpoint: typeof parsed.endpoint === "string" && parsed.endpoint.trim()
        ? parsed.endpoint.trim()
        : SLOW_BRAIN_PRESETS[preset].endpoint,
      model: typeof parsed.model === "string" && parsed.model.trim()
        ? parsed.model.trim()
        : SLOW_BRAIN_PRESETS[preset].model,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return { ...DEFAULT_SLOW_BRAIN_CONFIG };
  }
}

export function saveSlowBrainConfig(cfg: SlowBrainConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LS_LUNA_SLOW_BRAIN, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function isSlowBrainReady(cfg: SlowBrainConfig): boolean {
  if (!cfg.enabled) return false;
  if (!cfg.endpoint.trim() || !cfg.model.trim()) return false;
  const presetInfo = SLOW_BRAIN_PRESETS[cfg.preset];
  if (presetInfo.needsKey && !cfg.apiKey.trim()) return false;
  return true;
}

export interface SlowBrainTurn {
  role: "user" | "assistant";
  content: string;
}

export interface SlowBrainResponse {
  text: string;
  latencyMs: number;
  firstSentenceMs?: number;
  model: string;
}

/**
 * Splits a streaming text buffer into complete sentences ready for TTS,
 * keeping any incomplete tail in `remainder`.
 * Avoids splitting on decimal numbers (e.g. "1.2", "98.5%").
 */
export function extractCompleteSentences(buffer: string): { sentences: string[]; remainder: string } {
  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i];
    if (ch !== "." && ch !== "!" && ch !== "?" && ch !== "…") continue;

    // Do not split on decimal numbers like 1.2 or 98.5
    if (ch === "." && i > 0 && /\d/.test(buffer[i - 1]) && i + 1 < buffer.length && /\d/.test(buffer[i + 1])) {
      continue;
    }

    // Consume repeated punctuation (e.g. "..." or "?!")
    let end = i;
    while (end + 1 < buffer.length && ".!?…".includes(buffer[end + 1])) {
      end += 1;
    }

    // Require whitespace or newline after sentence punctuation so we don't split mid-token
    const nextIdx = end + 1;
    if (nextIdx >= buffer.length || !/\s/.test(buffer[nextIdx])) {
      i = end;
      continue;
    }

    const candidate = buffer.slice(start, end + 1).trim();
    if (candidate.length >= 2) {
      sentences.push(candidate);
      start = nextIdx + 1;
      // Skip extra whitespace
      while (start < buffer.length && /\s/.test(buffer[start])) start += 1;
    }
    i = end;
  }

  return {
    sentences,
    remainder: buffer.slice(start),
  };
}

/**
 * Streams a response from an OpenAI-compatible chat completions endpoint via SSE.
 * Calls `onSentence` as soon as each complete sentence arrives (so TTS begins on sentence 1),
 * and `onDelta` with the full accumulated text for live UI updates.
 * Falls back cleanly if the provider returns non-streaming JSON.
 */
export async function streamSlowBrain(params: {
  config: SlowBrainConfig;
  transcript: string;
  history: SlowBrainTurn[];
  ctx: LunaTelemetryContext;
  lang: "ru" | "en";
  signal?: AbortSignal;
  onDelta?: (fullText: string) => void;
  onSentence?: (sentence: string, index: number) => void;
}): Promise<SlowBrainResponse> {
  const { config, transcript, history, ctx, lang, signal, onDelta, onSentence } = params;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream, application/json",
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const messages = [
    { role: "system", content: buildSlowBrainSystemPrompt(ctx, lang) },
    ...history.slice(-6),
    { role: "user", content: transcript },
  ];

  const resp = await fetch(config.endpoint.trim(), {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      model: config.model.trim(),
      messages,
      max_tokens: 180,
      temperature: 0.4,
      stream: true,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`LLM HTTP ${resp.status}: ${errText.slice(0, 140) || resp.statusText}`);
  }

  const contentType = (resp.headers.get("content-type") || "").toLowerCase();

  // Fallback for providers that ignore stream: true and return regular JSON
  if (contentType.includes("application/json") || !resp.body) {
    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[];
      model?: string;
    };
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("Empty LLM response");
    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    onDelta?.(content);
    onSentence?.(content, 0);
    return {
      text: content,
      latencyMs: Math.round(t1 - t0),
      firstSentenceMs: Math.round(t1 - t0),
      model: data.model || config.model,
    };
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let sseBuffer = "";
  let fullText = "";
  let sentenceBuf = "";
  let sentenceIndex = 0;
  let firstSentenceMs: number | undefined;
  let responseModel = config.model;

  const emitSentence = (s: string) => {
    const trimmed = s.trim();
    if (!trimmed) return;
    if (firstSentenceMs === undefined) {
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      firstSentenceMs = Math.round(now - t0);
    }
    onSentence?.(trimmed, sentenceIndex++);
  };

  const processSseLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;

    try {
      const parsed = JSON.parse(payload) as {
        model?: string;
        choices?: { delta?: { content?: string }; message?: { content?: string } }[];
      };
      if (parsed.model) responseModel = parsed.model;
      const delta = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? "";
      if (!delta) return;

      fullText += delta;
      sentenceBuf += delta;
      onDelta?.(fullText);

      const { sentences, remainder } = extractCompleteSentences(sentenceBuf);
      sentenceBuf = remainder;
      for (const s of sentences) {
        emitSentence(s);
      }
    } catch {
      // ignore malformed SSE keepalive frames
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split(/\r?\n/);
      sseBuffer = lines.pop() ?? "";
      for (const line of lines) {
        processSseLine(line);
      }
    }
    sseBuffer += decoder.decode();
    if (sseBuffer.trim()) {
      for (const line of sseBuffer.split(/\r?\n/)) {
        processSseLine(line);
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const finalText = fullText.trim();
  if (!finalText) {
    throw new Error("Empty LLM response");
  }
  if (sentenceBuf.trim()) {
    emitSentence(sentenceBuf.trim());
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    text: finalText,
    latencyMs: Math.round(t1 - t0),
    firstSentenceMs,
    model: responseModel,
  };
}

/** Backwards-compatible non-streaming wrapper over streamSlowBrain. */
export async function querySlowBrain(params: {
  config: SlowBrainConfig;
  transcript: string;
  history: SlowBrainTurn[];
  ctx: LunaTelemetryContext;
  lang: "ru" | "en";
  signal?: AbortSignal;
}): Promise<SlowBrainResponse> {
  return streamSlowBrain(params);
}
