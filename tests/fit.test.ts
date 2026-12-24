import { describe, expect, it } from "vitest";
import { adviseFit, fitFromPicks, type FitCatalog } from "../shared/fit.ts";
import { loadFit } from "../server/datasets.ts";
import { adviseWithLlm } from "../server/llm.ts";

const catalog: FitCatalog = loadFit();

describe("fit advisor", () => {
  it("fills a Gladius inside the budget with matching hardpoint sizes", () => {
    const result = adviseFit(catalog, { shipId: "gladius", role: "pve", budget: 2_000_000 });
    expect(result.ok).toBe(true);
    expect(result.source).toBe("optimizer");
    expect(result.stats.cost).toBeLessThanOrEqual(2_000_000);
    expect(result.stats.cost).toBeGreaterThan(0);
    expect(result.stats.burstDps).toBeGreaterThan(0);
    expect(result.stats.shieldHp).toBeGreaterThan(0);
    expect(result.stats.quantumRangeGm).toBeGreaterThan(0);
    expect(result.stats.powerDraw).toBeLessThanOrEqual(result.stats.powerOutput);
    expect(result.stats.heat).toBeLessThanOrEqual(result.stats.cooling);
    for (const slot of result.slots) {
      expect(slot.component).not.toBeNull();
      expect(slot.component?.type).toBe(slot.type);
      expect(slot.component?.size).toBe(slot.size);
    }
  });

  it("keeps a tight budget from overspending and warns about empty slots", () => {
    const result = adviseFit(catalog, { shipId: "gladius", role: "pvp", budget: 50_000 });
    expect(result.stats.cost).toBeLessThanOrEqual(50_000);
    expect(result.warnings.some((warning) => warning === "budget-tight" || warning.startsWith("empty:"))).toBe(true);
  });

  it("builds a quieter stealth Gladius than a PvP Gladius", () => {
    const stealth = adviseFit(catalog, { shipId: "gladius", role: "stealth", budget: 3_000_000 });
    const pvp = adviseFit(catalog, { shipId: "gladius", role: "pvp", budget: 3_000_000 });
    expect(stealth.stats.em + stealth.stats.ir).toBeLessThan(pvp.stats.em + pvp.stats.ir);
    expect(pvp.stats.burstDps).toBeGreaterThan(0);
  });

  it("covers the published ship list, including the F7A Mk II and the Galaxy", () => {
    const ids = catalog.ships.map((ship) => ship.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "f7a-mk2",
        "gladius",
        "cutlass-black",
        "taurus",
        "prospector",
        "mole",
        "c2",
        "corsair",
        "paladin",
        "galaxy",
      ]),
    );
    for (const ship of catalog.ships) {
      const result = adviseFit(catalog, { shipId: ship.id, role: "pve", budget: 20_000_000 });
      expect(result.ok, ship.id).toBe(true);
      expect(result.stats.cost).toBeLessThanOrEqual(20_000_000);
      expect(result.stats.powerDraw).toBeLessThanOrEqual(result.stats.powerOutput + 0.05);
      expect(result.stats.heat).toBeLessThanOrEqual(result.stats.cooling + 0.05);
    }
  });

  it("accepts a valid language-model loadout and rejects garbage", async () => {
    const valid = await adviseWithLlm(catalog, { shipId: "gladius", role: "pve", budget: 800_000, lang: "en" }, {
      apiKey: "test-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summary: "Cheap and legal.",
                    picks: [
                      { hardpointId: "w1", componentId: "civil-s3" },
                      { hardpointId: "w2", componentId: "civil-s3" },
                      { hardpointId: "w3", componentId: "civil-s3" },
                      { hardpointId: "s1", componentId: "fr66-s1" },
                      { hardpointId: "s2", componentId: "fr66-s1" },
                      { hardpointId: "c1", componentId: "breeze-s1" },
                      { hardpointId: "c2", componentId: "breeze-s1" },
                      { hardpointId: "p1", componentId: "durango-s1" },
                      { hardpointId: "q1", componentId: "eos-s1" },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        ),
    });
    expect(valid?.source).toBe("llm");
    expect(valid?.rationale).toContain("Cheap");
    expect(valid?.stats.cost).toBeLessThanOrEqual(800_000);

    const garbage = await adviseWithLlm(catalog, { shipId: "gladius", role: "pve", budget: 800_000, lang: "ru" }, {
      apiKey: "test-key",
      fetchImpl: async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "not json" } }] }), { status: 200 }),
    });
    expect(garbage).toBeNull();

    const noKey = await adviseWithLlm(catalog, { shipId: "gladius", role: "pve", budget: 800_000, lang: "en" }, {
      fetchImpl: async () => {
        throw new Error("should not be called");
      },
    });
    expect(noKey).toBeNull();

    const wrongSize = fitFromPicks(catalog, {
      shipId: "gladius",
      role: "pve",
      budget: 800_000,
      picks: [{ hardpointId: "w1", componentId: "m7a-s5" }],
    });
    expect(wrongSize).toBeNull();
  });
});
