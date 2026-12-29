import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { INITIAL_MFD_SHIP } from "../shared/mfd";
import {
  ALLOWED_VOICE_KEY_COMMANDS,
  ALLOWED_VOICE_MFD_ACTIONS,
  LUNA_DIALOG_CLIP_KEYS,
  buildSlowBrainSystemPrompt,
  hasWakeWord,
  lunaAnyClipUrl,
  matchLunaFastIntent,
  stripWakeWord,
  type LunaTelemetryContext,
} from "../shared/lunaVoice";
import {
  DEFAULT_SLOW_BRAIN_CONFIG,
  isSlowBrainReady,
  SLOW_BRAIN_PRESETS,
} from "../client/src/luna/slowBrain";

function makeCtx(overrides?: Partial<LunaTelemetryContext>): LunaTelemetryContext {
  return {
    ship: { ...INITIAL_MFD_SHIP, shields: { ...INITIAL_MFD_SHIP.shields }, pips: { ...INITIAL_MFD_SHIP.pips } },
    actor: {
      hp: 100,
      o2: 99,
      water: 82,
      food: 76,
      bpm: 74,
      tempC: 21.4,
      balance: 2_485_600,
      sessionProfit: 135_000,
      crimeStat: 0,
      location: "Crusader · Seraphim Station",
      contract: "HRT Bounty · Yela",
    },
    missileState: "NONE",
    mode: "demo",
    ...overrides,
  };
}

describe("Luna live voice dialog clips (Sarah voice)", () => {
  it("has all 10 new conversational clips in both RU and EN (>1KB each)", () => {
    expect(LUNA_DIALOG_CLIP_KEYS.length).toBe(10);
    expect(lunaAnyClipUrl("ru", "ack_thinking")).toBe("./audio/luna/ru/ack_thinking.mp3");
    expect(lunaAnyClipUrl("en", "ack_listening")).toBe("./audio/luna/en/ack_listening.mp3");
    const root = new URL("../client/public/audio/luna/", import.meta.url);
    for (const lang of ["ru", "en"]) {
      for (const key of LUNA_DIALOG_CLIP_KEYS) {
        const st = fs.statSync(new URL(`${lang}/${key}.mp3`, root));
        expect(st.size, `${lang}/${key}.mp3`).toBeGreaterThan(1000);
      }
    }
  });
});

describe("Luna fast brain: wake word & telemetry queries (RU + EN)", () => {
  it("detects and strips Russian and English wake words", () => {
    expect(hasWakeWord("Луна, статус корабля")).toBe(true);
    expect(hasWakeWord("Эй Луна, щиты?")).toBe(true);
    expect(hasWakeWord("Hey Luna, shields")).toBe(true);
    expect(hasWakeWord("просто фоновый разговор")).toBe(false);
    expect(stripWakeWord("Луна, сколько ловушек?")).toEqual({ text: "сколько ловушек?", matched: true });
  });

  it("answers live telemetry queries instantly with exact numbers and proper RU terminology", () => {
    const ctx = makeCtx();

    const status = matchLunaFastIntent("Луна, статус корабля", ctx, "ru");
    expect(status.intent).toBe("status_all");
    expect(status.needsSlowBrain).toBe(false);
    expect(status.action).toBeNull();
    expect(status.replyText).toContain("98%");
    expect(status.replyText).toContain("ловушки 32/48");
    expect(status.replyText).toContain("помехи 6/8");
    expect(status.replyText.toLowerCase()).not.toContain("дипол");

    const shields = matchLunaFastIntent("Щиты?", ctx, "ru");
    expect(shields.intent).toBe("shields");
    expect(shields.clipKey).toBe("shields_ok");
    expect(shields.replyText).toContain("нос 94%");

    const lowShieldCtx = makeCtx({ ship: { ...INITIAL_MFD_SHIP, shields: { front: 12, rear: 90, left: 60, right: 80 } } });
    const lowShield = matchLunaFastIntent("Shields?", lowShieldCtx, "en");
    expect(lowShield.intent).toBe("shields");
    expect(lowShield.clipKey).toBe("shields_low");
    expect(lowShield.replyText).toContain("12%");

    const fuel = matchLunaFastIntent("Топливо и квант", ctx, "ru");
    expect(fuel.intent).toBe("fuel");
    expect(fuel.replyText).toContain("84%");
    expect(fuel.replyText).toContain("76%");

    const cm = matchLunaFastIntent("Сколько ловушек?", ctx, "ru");
    expect(cm.intent).toBe("countermeasures");
    expect(cm.action).toBeNull(); // question must NOT deploy decoys!
    expect(cm.replyText).toContain("32 из 48");
    expect(cm.replyText).toContain("помехи 6 из 8");

    const vitals = matchLunaFastIntent("Pilot vitals", ctx, "en");
    expect(vitals.intent).toBe("vitals");
    expect(vitals.replyText).toContain("O2 99%");
  });

  it("runs fast path in under 2ms average across 100 utterances", () => {
    const ctx = makeCtx();
    const samples = [
      "Луна, статус корабля",
      "Щиты?",
      "Топливо",
      "Сколько ловушек?",
      "Сбрось ловушки",
      "What should I do under fire?",
    ];
    let totalMs = 0;
    const runs = 100;
    for (let i = 0; i < runs; i++) {
      const r = matchLunaFastIntent(samples[i % samples.length], ctx, i % 2 === 0 ? "ru" : "en");
      totalMs += r.fastLatencyMs;
    }
    expect(totalMs / runs).toBeLessThan(2);
  });
});

describe("Luna fast brain: single-press actions & safety rules", () => {
  it("maps imperative voice commands to single whitelisted key/MFD actions", () => {
    const ctx = makeCtx();

    const decoy = matchLunaFastIntent("Сбрось ловушки", ctx, "ru");
    expect(decoy.intent).toBe("action_key");
    expect(decoy.action).toEqual({ kind: "key", command: "cm_decoy" });
    expect(ALLOWED_VOICE_KEY_COMMANDS).toContain("cm_decoy");

    const noise = matchLunaFastIntent("Deploy noise", ctx, "en");
    expect(noise.action).toEqual({ kind: "key", command: "cm_noise" });

    const pwr = matchLunaFastIntent("Энергию на щиты", ctx, "ru");
    expect(pwr.action).toEqual({ kind: "key", command: "power_shields" });

    const gear = matchLunaFastIntent("Выпусти шасси", ctx, "ru");
    expect(gear.action).toEqual({ kind: "mfd", action: "v_toggle_landing_gear" });
    expect(ALLOWED_VOICE_MFD_ACTIONS).toContain("v_toggle_landing_gear");

    const atc = matchLunaFastIntent("Request landing", ctx, "en");
    expect(atc.action).toEqual({ kind: "mfd", action: "v_atc_request" });
  });

  it("blocks hazardous commands (self-destruct, eject, power off, engines off)", () => {
    const ctx = makeCtx();
    for (const phrase of ["Самоуничтожение", "Катапультируйся", "Выключи питание", "Self destruct", "Eject", "Engines off"]) {
      const r = matchLunaFastIntent(phrase, ctx, /[а-я]/i.test(phrase) ? "ru" : "en");
      expect(r.intent, phrase).toBe("hazard_blocked");
      expect(r.action, phrase).toBeNull();
      expect(r.needsSlowBrain, phrase).toBe(false);
    }
  });
});

describe("Luna dual-brain delegation & slow brain privacy", () => {
  it("returns instant fast acknowledgement and delegates complex questions to Slow Brain", () => {
    const ctx = makeCtx();
    const ruQ = matchLunaFastIntent("Что делать при обстреле?", ctx, "ru");
    expect(ruQ.intent).toBe("slow_brain_query");
    expect(ruQ.needsSlowBrain).toBe(true);
    expect(ruQ.clipKey).toBe("ack_thinking");
    expect(ruQ.action).toBeNull();

    const enQ = matchLunaFastIntent("Tactics under fire?", ctx, "en");
    expect(enQ.needsSlowBrain).toBe(true);
    expect(enQ.clipKey).toBe("ack_thinking");
  });

  it("keeps Slow Brain off by default with no bundled API keys", () => {
    expect(DEFAULT_SLOW_BRAIN_CONFIG.enabled).toBe(false);
    expect(DEFAULT_SLOW_BRAIN_CONFIG.apiKey).toBe("");
    expect(isSlowBrainReady(DEFAULT_SLOW_BRAIN_CONFIG)).toBe(false);
    expect(isSlowBrainReady({ ...DEFAULT_SLOW_BRAIN_CONFIG, enabled: true, apiKey: "" })).toBe(false);
    expect(isSlowBrainReady({ ...DEFAULT_SLOW_BRAIN_CONFIG, enabled: true, apiKey: "sk-user-key" })).toBe(true);
    expect(
      isSlowBrainReady({
        enabled: true,
        preset: "ollama",
        endpoint: SLOW_BRAIN_PRESETS.ollama.endpoint,
        model: SLOW_BRAIN_PRESETS.ollama.model,
        apiKey: "",
      }),
    ).toBe(true);
  });

  it("embeds live telemetry and proper RU terminology in Slow Brain system prompt", () => {
    const prompt = buildSlowBrainSystemPrompt(makeCtx(), "ru");
    expect(prompt).toContain("ANVIL F7A HORNET MK II");
    expect(prompt).toContain("Ловушки");
    expect(prompt).toContain("Помехи");
    expect(prompt).toContain('"hullPct":98');
  });
});

import { EchoGate } from "../client/src/luna/echoGate";
import {
  extractCompleteSentences,
  streamSlowBrain,
  type SlowBrainConfig,
} from "../client/src/luna/slowBrain";
import {
  createSpeechRecognizer,
  getSpeechBackend,
  needsAndroidAudioPermission,
} from "../client/src/luna/voiceEngine";
import { formatLunaVoiceActionLabel } from "../shared/lunaVoice";
import { resolveSc50Action } from "../bridge/orbita-bridge/telemetry-normalizer.mjs";

describe("Luna voice bridge whitelist verification (no bridge expansion)", () => {
  it("every ALLOWED_VOICE_KEY_COMMAND exists in both keys_parse.go and server.mjs KEY_COMMANDS", () => {
    const keysGoSrc = fs.readFileSync(new URL("../bridge/orbita-bridge/tray/keys_parse.go", import.meta.url), "utf8");
    const serverSrc = fs.readFileSync(new URL("../bridge/orbita-bridge/server.mjs", import.meta.url), "utf8");

    const goBlock = keysGoSrc.match(/var keyCommands = map\[string\]keyCommand\{([\s\S]*?)\n\}/);
    expect(goBlock, "keyCommands map in keys_parse.go").toBeTruthy();
    const goKeys = new Set([...goBlock![1].matchAll(/"([a-z0-9_]+)"\s*:/g)].map((m) => m[1]));

    const srvBlock = serverSrc.match(/const KEY_COMMANDS = new Set\(\[([\s\S]*?)\]\);/);
    expect(srvBlock, "KEY_COMMANDS set in server.mjs").toBeTruthy();
    const srvKeys = new Set([...srvBlock![1].matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]));

    for (const cmd of ALLOWED_VOICE_KEY_COMMANDS) {
      expect(goKeys.has(cmd), `keys_parse.go missing ${cmd}`).toBe(true);
      expect(srvKeys.has(cmd), `server.mjs KEY_COMMANDS missing ${cmd}`).toBe(true);
    }
  });

  it("every ALLOWED_VOICE_MFD_ACTION resolves through bridge resolveSc50Action", () => {
    for (const action of ALLOWED_VOICE_MFD_ACTIONS) {
      const resolved = resolveSc50Action(action);
      expect(resolved.ok, `resolveSc50Action failed for ${action}`).toBe(true);
    }
  });
});

describe("Luna voice human-readable UI action badges (RU + EN)", () => {
  it("formats every whitelisted key & MFD action without developer jargon", () => {
    expect(formatLunaVoiceActionLabel({ kind: "key", command: "cm_decoy" }, "ru")).toBe("нажала: Ловушки");
    expect(formatLunaVoiceActionLabel({ kind: "key", command: "cm_noise" }, "ru")).toBe("нажала: Помехи");
    expect(formatLunaVoiceActionLabel({ kind: "key", command: "cm_decoy" }, "en")).toBe("pressed: Decoys");
    expect(formatLunaVoiceActionLabel({ kind: "key", command: "cm_noise" }, "en")).toBe("pressed: Noise");

    for (const cmd of ALLOWED_VOICE_KEY_COMMANDS) {
      for (const lang of ["ru", "en"] as const) {
        const lbl = formatLunaVoiceActionLabel({ kind: "key", command: cmd }, lang);
        expect(lbl.length).toBeGreaterThan(3);
        expect(lbl).not.toMatch(/KEY:|MFD:|FAST|SLOW|cm_|power_/i);
      }
    }
    for (const action of ALLOWED_VOICE_MFD_ACTIONS) {
      for (const lang of ["ru", "en"] as const) {
        const lbl = formatLunaVoiceActionLabel({ kind: "mfd", action }, lang);
        expect(lbl.length).toBeGreaterThan(3);
        expect(lbl).not.toMatch(/KEY:|MFD:|FAST|SLOW|v_/i);
      }
    }
  });
});

describe("Luna echo gating", () => {
  it("gates while clip/TTS plays + tail, and immediately opens on PTT barge-in", async () => {
    const transitions: boolean[] = [];
    const gate = new EchoGate({ tailMs: 40, onGateChange: (g) => transitions.push(g) });

    expect(gate.isGated()).toBe(false);
    gate.beginPlayback("clip");
    expect(gate.isGated()).toBe(true);
    expect(transitions).toEqual([true]);

    gate.beginPlayback("tts");
    gate.endPlayback("clip");
    expect(gate.isGated()).toBe(true);

    gate.endPlayback("tts");
    expect(gate.isGated()).toBe(true);

    await new Promise((r) => setTimeout(r, 70));
    expect(gate.isGated()).toBe(false);
    expect(transitions).toEqual([true, false]);

    gate.beginPlayback("clip");
    expect(gate.isGated()).toBe(true);
    gate.bargeIn();
    expect(gate.isGated()).toBe(false);
    gate.dispose();
  });
});

describe("Luna slow brain SSE streaming & sentence extraction", () => {
  it("extracts complete sentences on the fly without splitting decimals", () => {
    const step1 = extractCompleteSentences("Щиты на 98.5% держат. Уходи в сторону! Далее ");
    expect(step1.sentences).toEqual(["Щиты на 98.5% держат.", "Уходи в сторону!"]);
    expect(step1.remainder).toBe("Далее ");

    const step2 = extractCompleteSentences("Ожидай...");
    expect(step2.sentences).toEqual([]);
    expect(step2.remainder).toBe("Ожидай...");
  });

  it("streams OpenAI-compatible SSE and emits the first sentence immediately", async () => {
    const chunks = [
      'data: {"model":"gpt-4o-mini","choices":[{"delta":{"content":"Держи дистанцию. "}}]}\n\n',
      'data: {"model":"gpt-4o-mini","choices":[{"delta":{"content":"Сбрось ловушки при захвате."}}]}\n\n',
      "data: [DONE]\n\n",
    ];
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const c of chunks) controller.enqueue(encoder.encode(c));
        controller.close();
      },
    });

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      })) as typeof fetch;

    try {
      const cfg: SlowBrainConfig = {
        enabled: true,
        preset: "openai",
        endpoint: "https://api.openai.com/v1/chat/completions",
        model: "gpt-4o-mini",
        apiKey: "sk-test-local-only",
      };
      const sentences: string[] = [];
      const deltas: string[] = [];
      const res = await streamSlowBrain({
        config: cfg,
        transcript: "Что делать при обстреле?",
        history: [],
        ctx: makeCtx(),
        lang: "ru",
        onDelta: (t) => deltas.push(t),
        onSentence: (s) => sentences.push(s),
      });

      expect(sentences).toEqual([
        "Держи дистанцию.",
        "Сбрось ловушки при захвате.",
      ]);
      expect(deltas.length).toBe(2);
      expect(res.text).toBe("Держи дистанцию. Сбрось ловушки при захвате.");
      expect(res.firstSentenceMs).toBeTypeOf("number");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("falls back cleanly when provider returns non-streaming JSON", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ model: "local-test", choices: [{ message: { content: "Короткий ответ." } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    try {
      const cfg: SlowBrainConfig = {
        enabled: true,
        preset: "ollama",
        endpoint: "http://127.0.0.1:11434/v1/chat/completions",
        model: "llama3.2:3b",
        apiKey: "",
      };
      const sentences: string[] = [];
      const res = await streamSlowBrain({
        config: cfg,
        transcript: "Статус тактики",
        history: [],
        ctx: makeCtx(),
        lang: "ru",
        onSentence: (s) => sentences.push(s),
      });
      expect(res.text).toBe("Короткий ответ.");
      expect(sentences).toEqual(["Короткий ответ."]);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("Luna native Android speech recognizer bridge wrapper", () => {
  it("routes start/stop/pause and partial/final events through window.OrbitaNative", () => {
    const calls: string[] = [];
    const mockWin: Record<string, unknown> = {
      OrbitaNative: {
        isSpeechAvailable: () => true,
        hasAudioPermission: () => false,
        startSpeech: (lang: string, cont: boolean) => calls.push(`start:${lang}:${cont}`),
        stopSpeech: () => calls.push("stop"),
        setSpeechPaused: (p: boolean) => calls.push(`pause:${p}`),
      },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = mockWin;

    try {
      expect(getSpeechBackend()).toBe("android-native");
      expect(needsAndroidAudioPermission()).toBe(true);

      const partials: string[] = [];
      const finals: string[] = [];
      const states: boolean[] = [];

      const rec = createSpeechRecognizer({
        lang: "ru",
        continuous: true,
        onInterim: (t) => partials.push(t),
        onFinal: (t) => finals.push(t),
        onStateChange: (s) => states.push(s),
        onError: () => {},
      });
      expect(rec?.backend).toBe("android-native");
      rec!.start();
      expect(calls).toContain("start:ru:true");

      const emit = mockWin.__orbitaNativeSpeechEvent as (ev: Record<string, unknown>) => void;
      emit({ type: "state", listening: true });
      emit({ type: "partial", text: "Луна" });
      emit({ type: "final", text: "Луна, щиты?" });

      rec!.setPaused(true);
      expect(calls).toContain("pause:true");
      emit({ type: "final", text: "эхо самой Луны" });

      rec!.setPaused(false);
      expect(calls).toContain("pause:false");
      rec!.stop();
      expect(calls).toContain("stop");

      expect(states).toEqual([true, false]);
      expect(partials).toContain("Луна");
      expect(finals).toEqual(["Луна, щиты?"]);
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });
});
