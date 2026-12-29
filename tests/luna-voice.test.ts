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
