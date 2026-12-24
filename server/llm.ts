import type { FitCatalog, FitResult, FitRole } from "../shared/fit.ts";
import { fitFromPicks } from "../shared/fit.ts";

export interface LlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function adviseWithLlm(
  catalog: FitCatalog,
  input: { shipId: string; role: FitRole; budget: number; lang: "en" | "ru" },
  config: LlmConfig,
): Promise<FitResult | null> {
  if (!config.apiKey) return null;
  const ship = catalog.ships.find((item) => item.id === input.shipId);
  if (!ship) return null;
  const fetchImpl = config.fetchImpl ?? fetch;
  const base = (config.baseUrl ?? "https://api.openai.com/v1").replace(/\/$/, "");
  const model = config.model ?? "gpt-4o-mini";
  const components = catalog.components
    .filter((item) => ship.hardpoints.some((slot) => slot.type === item.type && slot.size === item.size))
    .map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
      size: item.size,
      grade: item.grade,
      kind: item.kind,
      burstDps: item.burstDps,
      sustainedDps: item.sustainedDps,
      shieldHp: item.shieldHp,
      output: item.output,
      cooling: item.cooling,
      speedKms: item.speedKms,
      efficiency: item.efficiency,
      powerDraw: item.powerDraw,
      heat: item.heat,
      em: item.em,
      ir: item.ir,
      price: item.price,
      shop: item.shop,
    }));
  const language = input.lang === "ru" ? "Russian" : "English";
  const body = {
    model,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You are Orbita's ship-fit advisor. Reply with JSON only. Pick component ids that match each hardpoint's type and size. Stay within budget. Keep total powerDraw <= total power output and total heat <= total cooling. Do not invent ids.",
      },
      {
        role: "user",
        content: JSON.stringify({
          ship: { id: ship.id, name: ship.name, quantumFuelScu: ship.quantumFuelScu, hardpoints: ship.hardpoints },
          role: input.role,
          budget: input.budget,
          language,
          components,
          responseShape: {
            summary: "one or two sentences in the requested language",
            picks: [{ hardpointId: "w1", componentId: "example" }],
          },
        }),
      },
    ],
  };

  let response: Response;
  try {
    response = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs ?? 20000),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = payload.choices?.[0]?.message?.content ?? "";
  const parsed = parseJson(text);
  if (!parsed) return null;
  const picks = Array.isArray(parsed.picks) ? parsed.picks : [];
  const normalized = picks
    .map((pick) => {
      if (!pick || typeof pick !== "object") return null;
      const record = pick as Record<string, unknown>;
      if (typeof record.hardpointId !== "string" || typeof record.componentId !== "string") return null;
      return { hardpointId: record.hardpointId, componentId: record.componentId };
    })
    .filter((pick): pick is { hardpointId: string; componentId: string } => pick != null);
  const rationale = typeof parsed.summary === "string" ? parsed.summary.slice(0, 600) : undefined;
  return fitFromPicks(catalog, {
    shipId: input.shipId,
    role: input.role,
    budget: input.budget,
    picks: normalized,
    rationale,
  });
}

function parseJson(text: string): { summary?: unknown; picks?: unknown } | null {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as { summary?: unknown; picks?: unknown };
  } catch {
    return null;
  }
}
