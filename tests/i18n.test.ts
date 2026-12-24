import { describe, expect, it } from "vitest";
import { en } from "../client/src/i18n/en";
import { ru } from "../client/src/i18n/ru";

function paths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value == null) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    paths(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("translations", () => {
  it("covers the same keys in Russian and English", () => {
    expect(paths(ru).sort()).toEqual(paths(en).sort());
  });

  it("does not leave Russian copy identical to the English chrome", () => {
    expect(ru.mining.title).not.toBe(en.mining.title);
    expect(ru.trade.title).not.toBe(en.trade.title);
    expect(ru.fit.title).not.toBe(en.fit.title);
    expect(ru.mining.verdict.easy).toBe("Легко");
    expect(ru.mining.verdict.impossible).toBe("Невозможно");
  });
});
