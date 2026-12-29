import type { KeyCommand, LunaVoiceKey, MfdActionId, MfdShipState } from "./mfd";

export const LUNA_DIALOG_CLIP_KEYS = [
  "ack_listening",
  "ack_copy",
  "ack_thinking",
  "status_nominal",
  "status_warn",
  "shields_ok",
  "fuel_ok",
  "cm_ok",
  "voice_help",
  "slow_brain_off",
] as const;

export type LunaDialogClipKey = (typeof LUNA_DIALOG_CLIP_KEYS)[number];
export type LunaAnyClipKey = LunaVoiceKey | LunaDialogClipKey;

export function lunaAnyClipUrl(lang: "ru" | "en", key: LunaAnyClipKey): string {
  return `./audio/luna/${lang}/${key}.mp3`;
}

export interface LunaActorSnapshot {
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

export interface LunaTelemetryContext {
  ship: MfdShipState;
  actor: LunaActorSnapshot;
  missileState?: "NONE" | "MINOR" | "MAJOR";
  mode: "demo" | "bridge";
}

/** Strictly whitelisted single-press voice actions (1 command = 1 press, no macros, no hazards). */
export type LunaVoiceAction =
  | { kind: "key"; command: KeyCommand }
  | { kind: "mfd"; action: MfdActionId };

export const ALLOWED_VOICE_KEY_COMMANDS: readonly KeyCommand[] = [
  "cm_decoy",
  "cm_noise",
  "power_shields",
  "power_weapons",
  "power_engines",
  "power_reset",
] as const;

export const ALLOWED_VOICE_MFD_ACTIONS: readonly MfdActionId[] = [
  "v_toggle_landing_gear",
  "v_toggle_vtol",
  "v_lights_toggle",
  "v_atc_request",
  "v_radar_ping_hold",
  "v_doors_open_all",
  "v_doors_close_all",
] as const;

export type LunaIntentId =
  | "hazard_blocked"
  | "action_key"
  | "action_mfd"
  | "status_all"
  | "shields"
  | "hull"
  | "fuel"
  | "quantum"
  | "countermeasures"
  | "power"
  | "vitals"
  | "location"
  | "speed"
  | "greeting"
  | "help"
  | "slow_brain_query";

export interface LunaFastResult {
  intent: LunaIntentId;
  replyText: string;
  clipKey: LunaAnyClipKey | null;
  speakDynamicText: boolean;
  action: LunaVoiceAction | null;
  needsSlowBrain: boolean;
  fastLatencyMs: number;
  wakeWordMatched: boolean;
  normalizedTranscript: string;
}

const WAKE_WORD_RE = /^(?:(?:эй|хей|слушай|привет|hey|hi|ok|okay)\s+)?(?:луна|luna|лун)(?=[\s,.:!?-]|$)[\s,.:!?-]*/i;

export function hasWakeWord(raw: string): boolean {
  return WAKE_WORD_RE.test(raw.trim());
}

export function stripWakeWord(raw: string): { text: string; matched: boolean } {
  const trimmed = raw.trim();
  const m = trimmed.match(WAKE_WORD_RE);
  if (!m) return { text: trimmed, matched: false };
  return { text: trimmed.slice(m[0].length).trim(), matched: true };
}

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\s-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Matches patterns against space-padded normalized text so Cyrillic & Latin boundaries work reliably. */
function anyMatch(text: string, patterns: RegExp[]): boolean {
  const padded = ` ${text} `;
  return patterns.some((re) => re.test(padded));
}

function minShield(s: MfdShipState["shields"]): { faceRu: string; faceEn: string; value: number } {
  const entries = [
    { faceRu: "нос", faceEn: "front", value: s.front },
    { faceRu: "корма", faceEn: "rear", value: s.rear },
    { faceRu: "левый борт", faceEn: "left", value: s.left },
    { faceRu: "правый борт", faceEn: "right", value: s.right },
  ];
  return entries.reduce((a, b) => (b.value < a.value ? b : a));
}

function hasSystemWarnings(ctx: LunaTelemetryContext): boolean {
  const { ship, actor, missileState } = ctx;
  const lowest = minShield(ship.shields).value;
  return (
    missileState === "MAJOR" ||
    missileState === "MINOR" ||
    ship.hullPct < 70 ||
    lowest < 40 ||
    ship.hydroFuelPct < 25 ||
    ship.qtFuelPct < 25 ||
    ship.decoy <= 2 ||
    actor.o2 < 50 ||
    actor.water < 30 ||
    actor.food < 30
  );
}

/**
 * Dual-brain fast path: synchronous local intent matching over live telemetry.
 * Runs on-device in < 1 ms with zero network cost.
 */
export function matchLunaFastIntent(
  rawTranscript: string,
  ctx: LunaTelemetryContext,
  lang: "ru" | "en",
): LunaFastResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const ru = lang === "ru";
  const { text: withoutWake, matched: wakeWordMatched } = stripWakeWord(rawTranscript);
  const text = normalizeText(withoutWake);

  const finish = (
    partial: Omit<LunaFastResult, "fastLatencyMs" | "wakeWordMatched" | "normalizedTranscript">,
  ): LunaFastResult => {
    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      ...partial,
      fastLatencyMs: Math.max(0.01, Number((t1 - t0).toFixed(2))),
      wakeWordMatched,
      normalizedTranscript: text,
    };
  };

  // Pure wake word ("Луна" / "Hey Luna")
  if (!text) {
    return finish({
      intent: "greeting",
      replyText: ru ? "Луна на связи. Слушаю, пилот." : "Luna online. Listening, pilot.",
      clipKey: "ack_listening",
      speakDynamicText: false,
      action: null,
      needsSlowBrain: false,
    });
  }

  // 1. Hazardous commands are strictly blocked by voice
  if (
    anyMatch(text, [
      / (самоуничтож|катапульт|выключи питание|отключи питание|заглуши двигател|выключи двигател)/i,
      / (self destruct|eject|power off|shut ?down power|engines off|cut engines) /i,
    ])
  ) {
    return finish({
      intent: "hazard_blocked",
      replyText: ru
        ? "Опасные команды голосом отключены — используй удержание на экране."
        : "Hazardous actions are disabled by voice — use the hold button on screen.",
      clipKey: "ack_copy",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // 2. Explicit analytical / tactical / advice questions go to Slow Brain (with instant fast ack)
  const isAdvisoryQuestion = anyMatch(text, [
    / (посоветуй|объясни|что делать|как лучше|стратеги|тактик|маршрут|торговл|где продать|почему|расскажи)/i,
    / (advise|advice|explain|what should i|strategy|tactic|tactics|recommend|where to sell|why is|tell me about) /i,
  ]);
  if (isAdvisoryQuestion) {
    return finish({
      intent: "slow_brain_query",
      replyText: ru ? "Секунду, анализирую обстановку..." : "One moment, analyzing the situation...",
      clipKey: "ack_thinking",
      speakDynamicText: false,
      action: null,
      needsSlowBrain: true,
    });
  }

  // 3. Single-press whitelisted actions (1 command = 1 press)
  const isQuestion = anyMatch(text, [
    / (сколько|какой|какие|статус|состояние|проверь|уровень|осталось|остаток) /i,
    / (how many|how much|what is|status|check|left|remaining|level) /i,
  ]);

  if (!isQuestion) {
    // Countermeasures: Decoy (Ловушки) / Noise (Помехи)
    if (
      anyMatch(text, [
        / (сброс|кинь|выпусти|дай|пуст)[а-я]* (ловуш|флер)/i,
        /^ (ловушки|сброс ловушек|deploy decoy|deploy decoys|decoy|decoys|flare|flares) $/i,
      ])
    ) {
      return finish({
        intent: "action_key",
        replyText: ru
          ? `Сброс ловушек. Осталось ${Math.max(0, ctx.ship.decoy - 1)}/${ctx.ship.decoyMax}.`
          : `Deploying decoys. ${Math.max(0, ctx.ship.decoy - 1)}/${ctx.ship.decoyMax} remaining.`,
        clipKey: "cm_decoy",
        speakDynamicText: false,
        action: { kind: "key", command: "cm_decoy" },
        needsSlowBrain: false,
      });
    }
    if (
      anyMatch(text, [
        / (поставь|сброс|кинь|включи|дай)[а-я]* помех/i,
        /^ (помехи|постановка помех|deploy noise|noise|chaff) $/i,
      ])
    ) {
      return finish({
        intent: "action_key",
        replyText: ru
          ? `Постановка помех. Осталось ${Math.max(0, ctx.ship.noise - 1)}/${ctx.ship.noiseMax}.`
          : `Deploying noise. ${Math.max(0, ctx.ship.noise - 1)}/${ctx.ship.noiseMax} remaining.`,
        clipKey: "cm_noise",
        speakDynamicText: false,
        action: { kind: "key", command: "cm_noise" },
        needsSlowBrain: false,
      });
    }

    // Power presets (1 press)
    if (anyMatch(text, [/ (энерги|питани|приоритет)[а-я]* (на )?щит/i, / power (to )?shields? /i])) {
      return finish({
        intent: "action_key",
        replyText: ru ? "Приоритет энергии на щиты." : "Power priority to shields.",
        clipKey: "power_shields",
        speakDynamicText: false,
        action: { kind: "key", command: "power_shields" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (энерги|питани|приоритет)[а-я]* (на )?оруж/i, / power (to )?weapons? /i])) {
      return finish({
        intent: "action_key",
        replyText: ru ? "Приоритет энергии на оружие." : "Power priority to weapons.",
        clipKey: "power_weapons",
        speakDynamicText: false,
        action: { kind: "key", command: "power_weapons" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (энерги|питани|приоритет)[а-я]* (на )?двиг/i, / power (to )?engines? /i])) {
      return finish({
        intent: "action_key",
        replyText: ru ? "Приоритет энергии на двигатели." : "Power priority to engines.",
        clipKey: "power_engines",
        speakDynamicText: false,
        action: { kind: "key", command: "power_engines" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (выровняй|сбрось|баланс)[а-я]* (энерги|питани)/i, / (balance|reset) power /i])) {
      return finish({
        intent: "action_key",
        replyText: ru ? "Энергия выровнена." : "Power balanced.",
        clipKey: "power_balanced",
        speakDynamicText: false,
        action: { kind: "key", command: "power_reset" },
        needsSlowBrain: false,
      });
    }

    // MFD single-press actions
    if (anyMatch(text, [/ (выпусти |убери |переключи )?шасси /i, / (toggle |lower |raise )?landing gear /i])) {
      const nextDown = !ctx.ship.gearDown;
      return finish({
        intent: "action_mfd",
        replyText: ru
          ? (nextDown ? "Выпускаю шасси." : "Убираю шасси.")
          : (nextDown ? "Lowering landing gear." : "Retracting landing gear."),
        clipKey: nextDown ? "gear_down" : "gear_up",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_toggle_landing_gear" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (вертикальн[а-я]* тяг[а-я]*|втол|vtol) /i])) {
      const nextOn = !ctx.ship.vtolOn;
      return finish({
        intent: "action_mfd",
        replyText: ru
          ? (nextOn ? "Вертикальная тяга включена." : "Вертикальная тяга выключена.")
          : (nextOn ? "VTOL engaged." : "VTOL disengaged."),
        clipKey: nextOn ? "vtol_on" : "vtol_off",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_toggle_vtol" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (включи |выключи |переключи )?(фары|освещение|свет) /i, / (toggle |turn on |turn off )?(head)?lights? /i])) {
      const nextOn = !ctx.ship.lightsOn;
      return finish({
        intent: "action_mfd",
        replyText: ru
          ? (nextOn ? "Освещение включено." : "Освещение выключено.")
          : (nextOn ? "Headlights on." : "Headlights off."),
        clipKey: nextOn ? "lights_on" : "lights_off",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_lights_toggle" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (запрос[а-я]* посадк[а-я]*|диспетчер|атс) /i, / (request landing|call atc|atc landing) /i])) {
      return finish({
        intent: "action_mfd",
        replyText: ru ? "Запрос посадки отправлен." : "Landing request sent.",
        clipKey: "atc_landing",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_atc_request" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ (сканер|пинг|импульс сканера|просканируй) /i, / (radar ping|ping radar|scan area) /i])) {
      return finish({
        intent: "action_mfd",
        replyText: ru ? "Импульс сканера." : "Radar ping.",
        clipKey: "radar_ping",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_radar_ping_hold" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ открой (шлюз|двери|рампу)/i, / open (doors?|ramp|airlock) /i])) {
      return finish({
        intent: "action_mfd",
        replyText: ru ? "Открываю шлюзы." : "Opening ship doors.",
        clipKey: "doors_toggle",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_doors_open_all" },
        needsSlowBrain: false,
      });
    }
    if (anyMatch(text, [/ закрой (шлюз|двери|рампу)/i, / close (doors?|ramp|airlock) /i])) {
      return finish({
        intent: "action_mfd",
        replyText: ru ? "Закрываю шлюзы." : "Closing ship doors.",
        clipKey: "doors_toggle",
        speakDynamicText: false,
        action: { kind: "mfd", action: "v_doors_close_all" },
        needsSlowBrain: false,
      });
    }
  }

  // 4. Live telemetry readouts (fast brain, < 1 ms)
  const { ship, actor } = ctx;

  // Full ship status / sitrep
  if (anyMatch(text, [/ (статус|состояние|доклад|сводк|обстановк|как корабль|все системы)/i, / (ship status|status|sitrep|report|all systems|how are we) /i])) {
    const lowSh = minShield(ship.shields);
    const warn = hasSystemWarnings(ctx);
    const replyText = ru
      ? `Корпус ${ship.hullPct}%, мин. щит ${lowSh.value}% (${lowSh.faceRu}), топливо H2 ${ship.hydroFuelPct}% / QT ${ship.qtFuelPct}%, ловушки ${ship.decoy}/${ship.decoyMax}, помехи ${ship.noise}/${ship.noiseMax}, режим ${ship.masterMode}.`
      : `Hull ${ship.hullPct}%, lowest shield ${lowSh.value}% (${lowSh.faceEn}), fuel H2 ${ship.hydroFuelPct}% / QT ${ship.qtFuelPct}%, decoys ${ship.decoy}/${ship.decoyMax}, noise ${ship.noise}/${ship.noiseMax}, mode ${ship.masterMode}.`;
    return finish({
      intent: "status_all",
      replyText,
      clipKey: warn ? "status_warn" : "status_nominal",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Shields
  if (anyMatch(text, [/ щит/i, / shields? /i])) {
    const s = ship.shields;
    const low = minShield(s);
    const clipKey: LunaAnyClipKey = low.value <= 0 ? "shields_down" : low.value < 35 ? "shields_low" : "shields_ok";
    const replyText = ru
      ? `Щиты: нос ${s.front}%, корма ${s.rear}%, левый ${s.left}%, правый ${s.right}%.${low.value < 35 ? ` Слабая зона: ${low.faceRu} (${low.value}%).` : ""}`
      : `Shields: front ${s.front}%, rear ${s.rear}%, left ${s.left}%, right ${s.right}%.${low.value < 35 ? ` Weak face: ${low.faceEn} (${low.value}%).` : ""}`;
    return finish({
      intent: "shields",
      replyText,
      clipKey,
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Hull
  if (anyMatch(text, [/ (корпус|брон|поврежден|целостност)/i, / (hull|armor|integrity|damage) /i])) {
    const clipKey: LunaAnyClipKey = ship.hullPct <= 0 ? "ship_destroyed" : ship.hullPct < 35 ? "hull_crit" : ship.hullPct < 80 ? "hull_warn" : "status_nominal";
    const replyText = ru
      ? `Целостность корпуса: ${ship.hullPct}%.${ship.hullPct < 40 ? " Критические повреждения!" : ""}`
      : `Hull integrity: ${ship.hullPct}%.${ship.hullPct < 40 ? " Critical damage!" : ""}`;
    return finish({
      intent: "hull",
      replyText,
      clipKey,
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Fuel & Quantum combined or separate
  if (anyMatch(text, [/ (топлив|водород|горюч|бак)/i, / (fuel|hydrogen|h2) /i])) {
    const clipKey: LunaAnyClipKey = ship.hydroFuelPct < 25 ? "fuel_low" : ship.qtFuelPct < 25 ? "qfuel_low" : "fuel_ok";
    const replyText = ru
      ? `Топливо: водород ${ship.hydroFuelPct}%, квантовое ${ship.qtFuelPct}%. Квант: ${ship.quantum === "READY" ? "готов" : ship.quantum === "SPOOLING" ? "заряжается" : "в прыжке"}.`
      : `Fuel: hydrogen ${ship.hydroFuelPct}%, quantum ${ship.qtFuelPct}%. Quantum drive: ${ship.quantum.toLowerCase()}.`;
    return finish({
      intent: "fuel",
      replyText,
      clipKey,
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Quantum
  if (anyMatch(text, [/ (квант|прыж|qt)/i, / (quantum|jump drive|spool) /i])) {
    const clipKey: LunaAnyClipKey =
      ship.qtFuelPct < 25 ? "qfuel_low"
      : ship.quantum === "ENGAGED" ? "qt_engaged"
      : ship.quantum === "SPOOLING" ? "qt_spool"
      : "qt_ready";
    const dest = ship.quantumDestination ? (ru ? ` Цель: ${ship.quantumDestination}.` : ` Destination: ${ship.quantumDestination}.`) : "";
    const replyText = ru
      ? `Квантовый двигатель: ${ship.quantum === "READY" ? "готов" : ship.quantum === "SPOOLING" ? "заряжается" : "активен"}, квантовое топливо ${ship.qtFuelPct}%.${dest}`
      : `Quantum drive: ${ship.quantum.toLowerCase()}, quantum fuel ${ship.qtFuelPct}%.${dest}`;
    return finish({
      intent: "quantum",
      replyText,
      clipKey,
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Countermeasures (Ловушки / Помехи)
  if (anyMatch(text, [/ (ловуш|помех|контрмер|флер)/i, / (decoy|decoys|noise|chaff|flare|countermeasure)/i])) {
    const empty = ship.decoy === 0 && ship.noise === 0;
    const low = ship.decoy <= 4 || ship.noise <= 1;
    const clipKey: LunaAnyClipKey = empty ? "cm_empty" : low ? "cm_low" : "cm_ok";
    const replyText = ru
      ? `Контрмеры: ловушки ${ship.decoy} из ${ship.decoyMax}, помехи ${ship.noise} из ${ship.noiseMax}.`
      : `Countermeasures: decoys ${ship.decoy} of ${ship.decoyMax}, noise ${ship.noise} of ${ship.noiseMax}.`;
    return finish({
      intent: "countermeasures",
      replyText,
      clipKey,
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Power / Pips / Signatures
  if (anyMatch(text, [/ (энерги|питани|пип|сигнатур|излучен|радарн)/i, / (power|pips?|signature|ir|em) /i])) {
    const p = ship.pips;
    const replyText = ru
      ? `Энергия: оружие ${p.wep}, двигатели ${p.eng}, щиты ${p.shd}. Сигнатура IR ${ship.irSig}, EM ${ship.emSig}. Режим ${ship.masterMode}.`
      : `Power pips: weapons ${p.wep}, engines ${p.eng}, shields ${p.shd}. Signature IR ${ship.irSig}, EM ${ship.emSig}. Mode ${ship.masterMode}.`;
    return finish({
      intent: "power",
      replyText,
      clipKey: "ack_copy",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Vitals (pilot HP, O2, water, food)
  if (anyMatch(text, [/ (здоров|кислород|вода|воды|еда|еды|пульс|витал|выживан)/i, / (vitals|health|oxygen|o2|water|food|hydration|hunger|heart) /i])) {
    const lowVitals = actor.o2 < 50 || actor.water < 30 || actor.food < 30 || actor.hp < 60;
    const replyText = ru
      ? `Пилот: HP ${actor.hp}%, O2 ${actor.o2}%, вода ${actor.water}%, еда ${actor.food}%, пульс ${actor.bpm}.`
      : `Pilot vitals: HP ${actor.hp}%, O2 ${actor.o2}%, water ${actor.water}%, food ${actor.food}%, BPM ${actor.bpm}.`;
    return finish({
      intent: "vitals",
      replyText,
      clipKey: lowVitals ? "vitals_low" : "status_nominal",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Location / Contract / Balance
  if (anyMatch(text, [/ (где мы|локаци|координат|контракт|задани|баланс|деньги|кредит)/i, / (location|where are we|contract|mission|balance|credits|auec) /i])) {
    const replyText = ru
      ? `Локация: ${actor.location}. Контракт: ${actor.contract || "нет"}. Баланс: ${actor.balance.toLocaleString("ru-RU")} aUEC.`
      : `Location: ${actor.location}. Contract: ${actor.contract || "none"}. Balance: ${actor.balance.toLocaleString("en-US")} aUEC.`;
    return finish({
      intent: "location",
      replyText,
      clipKey: "ack_copy",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Speed / Flight mode
  if (anyMatch(text, [/ (скорост|режим полет|автопилот|круиз)/i, / (speed|velocity|flight mode|master mode|cruise|autopilot) /i])) {
    const replyText = ru
      ? `Скорость ${ship.speedMs} м/с, режим ${ship.masterMode}, автопилот ${ship.cruiseOn ? "включён" : "выключен"}, шасси ${ship.gearDown ? "выпущены" : "убраны"}.`
      : `Speed ${ship.speedMs} m/s, mode ${ship.masterMode}, cruise ${ship.cruiseOn ? "on" : "off"}, gear ${ship.gearDown ? "down" : "up"}.`;
    return finish({
      intent: "speed",
      replyText,
      clipKey: "ack_copy",
      speakDynamicText: true,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Help
  if (anyMatch(text, [/ (помощ|что ты умеешь|команд|справк)/i, / (help|what can you do|commands) /i])) {
    return finish({
      intent: "help",
      replyText: ru
        ? "Спроси про статус, щиты, корпус, топливо, квант, ловушки, энергию или виталы. Также могу нажать одну клавишу: ловушки, помехи, шасси, фары, сканер, запрос посадки или приоритет энергии."
        : "Ask about status, shields, hull, fuel, quantum, decoys, power, or vitals. I can also trigger one bound key: decoys, noise, gear, lights, radar ping, landing request, or power priority.",
      clipKey: "voice_help",
      speakDynamicText: false,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Greeting
  if (anyMatch(text, [/ (привет|здаров|здравствуй|ты здесь|на связи|доброе утро|добрый вечер) /i, / (hello|hi|hey|are you there|online) /i])) {
    return finish({
      intent: "greeting",
      replyText: ru ? "Луна на связи. Все каналы открыты, пилот." : "Luna online. All channels open, pilot.",
      clipKey: "ack_listening",
      speakDynamicText: false,
      action: null,
      needsSlowBrain: false,
    });
  }

  // Fallback: delegate to Slow Brain (with instant fast acknowledgement)
  return finish({
    intent: "slow_brain_query",
    replyText: ru ? "Секунду, анализирую..." : "One moment, analyzing...",
    clipKey: "ack_thinking",
    speakDynamicText: false,
    action: null,
    needsSlowBrain: true,
  });
}

export function buildSlowBrainSystemPrompt(ctx: LunaTelemetryContext, lang: "ru" | "en"): string {
  const { ship, actor, missileState, mode } = ctx;
  const telemetry = {
    mode,
    ship: ship.shipName,
    hullPct: ship.hullPct,
    shields: ship.shields,
    masterMode: ship.masterMode,
    speedMs: ship.speedMs,
    hydroFuelPct: ship.hydroFuelPct,
    qtFuelPct: ship.qtFuelPct,
    quantum: ship.quantum,
    quantumDestination: ship.quantumDestination || null,
    decoys: `${ship.decoy}/${ship.decoyMax}`,
    noise: `${ship.noise}/${ship.noiseMax}`,
    pips: { wep: ship.pips.wep, eng: ship.pips.eng, shd: ship.pips.shd },
    missileAlert: missileState || "NONE",
    pilot: { hp: actor.hp, o2: actor.o2, water: actor.water, food: actor.food, location: actor.location, contract: actor.contract },
  };
  if (lang === "ru") {
    return [
      "Ты — Луна, бортовой ИИ-ассистент пилота Star Citizen в приложении «Орбита».",
      "Отвечай кратко, по делу, как опытный второй пилот в кабине: 1–3 коротких предложения, без воды и markdown.",
      "Терминология: Decoy = «Ловушки», Noise = «Помехи» (никогда не говори «диполи»).",
      "Опирайся только на актуальную телеметрию ниже; не выдумывай показания приборов.",
      `Телеметрия: ${JSON.stringify(telemetry)}`,
    ].join("\n");
  }
  return [
    "You are Luna, the onboard AI co-pilot for Star Citizen in the Orbita companion app.",
    "Reply concisely in cockpit radio style: 1-3 short sentences, plain text, no markdown.",
    "Use only the live telemetry below; never invent instrument readings.",
    `Telemetry: ${JSON.stringify(telemetry)}`,
  ].join("\n");
}

/** Human-readable action badge for user-facing UI (never raw KEY:/MFD: codes). */
export function formatLunaVoiceActionLabel(action: LunaVoiceAction, lang: "ru" | "en"): string {
  const ru = lang === "ru";
  if (action.kind === "key") {
    switch (action.command) {
      case "cm_decoy":
        return ru ? "нажала: Ловушки" : "pressed: Decoys";
      case "cm_noise":
        return ru ? "нажала: Помехи" : "pressed: Noise";
      case "power_shields":
        return ru ? "нажала: Энергия → Щиты" : "pressed: Power → Shields";
      case "power_weapons":
        return ru ? "нажала: Энергия → Оружие" : "pressed: Power → Weapons";
      case "power_engines":
        return ru ? "нажала: Энергия → Двигатели" : "pressed: Power → Engines";
      case "power_reset":
        return ru ? "нажала: Баланс энергии" : "pressed: Balance power";
      default:
        return ru ? "нажала клавишу" : "pressed key";
    }
  }
  switch (action.action) {
    case "v_toggle_landing_gear":
      return ru ? "команда: Шасси" : "action: Landing gear";
    case "v_toggle_vtol":
      return ru ? "команда: Верт. тяга" : "action: VTOL";
    case "v_lights_toggle":
      return ru ? "команда: Освещение" : "action: Headlights";
    case "v_atc_request":
      return ru ? "команда: Запрос посадки" : "action: Landing request";
    case "v_radar_ping_hold":
      return ru ? "команда: Сканер" : "action: Radar ping";
    case "v_doors_open_all":
      return ru ? "команда: Открыть шлюзы" : "action: Open doors";
    case "v_doors_close_all":
      return ru ? "команда: Закрыть шлюзы" : "action: Close doors";
    default:
      return ru ? "команда отправлена" : "action sent";
  }
}
