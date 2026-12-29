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
  model: string;
}

export async function querySlowBrain(params: {
  config: SlowBrainConfig;
  transcript: string;
  history: SlowBrainTurn[];
  ctx: LunaTelemetryContext;
  lang: "ru" | "en";
  signal?: AbortSignal;
}): Promise<SlowBrainResponse> {
  const { config, transcript, history, ctx, lang, signal } = params;
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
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
      max_tokens: 160,
      temperature: 0.4,
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`LLM HTTP ${resp.status}: ${errText.slice(0, 140) || resp.statusText}`);
  }

  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
    model?: string;
  };
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Empty LLM response");
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    text: content,
    latencyMs: Math.round(t1 - t0),
    model: data.model || config.model,
  };
}
