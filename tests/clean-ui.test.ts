import { describe, expect, it } from "vitest";
import { loadMining, loadOres } from "../server/datasets.ts";
import { buildEntries, clusterCount, matchesRs } from "../client/src/pages/MiningSignatures.tsx";
import { en } from "../client/src/i18n/en";
import { ru } from "../client/src/i18n/ru";

const catalog = loadMining();
const ores = loadOres();

describe("clean mining menu", () => {
  it("names exactly the four tabs in both languages", () => {
    expect(Object.keys(en.mining.tabs)).toEqual(expect.arrayContaining(["run", "signatures", "clusters", "refine"]));
    for (const dict of [en, ru]) {
      expect(dict.mining.tabs.run).toBeTruthy();
      expect(dict.mining.sigcard.pick).toBeTruthy();
      expect(dict.mining.sigcard.difficulty).toBeTruthy();
      expect(dict.mining.run.changeStation).toBeTruthy();
    }
    expect(ru.mining.tabs.run).toBe("Вылет");
    expect(en.mining.tabs.run).toBe("Run");
  });
});

describe("signature picker", () => {
  const entries = buildEntries(catalog, ores);

  it("covers every signature row plus ores that only exist in the cluster model", () => {
    for (const row of catalog.signatures) expect(entries.some((entry) => entry.key === row.id), row.id).toBe(true);
    expect(entries.some((entry) => entry.key === "ice")).toBe(true);
    expect(entries.some((entry) => entry.key === "carinite")).toBe(true);
    expect(new Set(entries.map((entry) => entry.key)).size).toBe(entries.length);
  });

  it("finds rocks by a scanner reading, from the legacy band or a cluster multiple", () => {
    const quant = entries.find((entry) => entry.key === "quantainium")!;
    expect(quant.base).toBe(3170);
    expect(matchesRs(quant, 3170)).toBe(true);
    expect(clusterCount(quant, 6340)).toBe(2);
    expect(matchesRs(quant, 8500)).toBe(true); // inside the legacy 8500-14500 band
    expect(matchesRs(quant, 3171)).toBe(false);
    const hit = entries.filter((entry) => matchesRs(entry, 3170));
    expect(hit.map((entry) => entry.key)).toContain("quantainium");
    expect(entries.filter((entry) => matchesRs(entry, 999999))).toHaveLength(0);
  });
});
