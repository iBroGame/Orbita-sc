import { describe, expect, it } from "vitest";
import {
  applySalvageCommand,
  bufferCapacity,
  INITIAL_SALVAGE,
  resetSalvageBuffer,
  SALVAGE_MODES,
  stepSalvageBuffer,
} from "../shared/salvage";

describe("salvage panel", () => {
  it("supports all 3 salvage modes and cycles on SALVAGE_MODE_TOGGLE", () => {
    expect(SALVAGE_MODES).toEqual(["hull_scrape", "fracture", "disintegrate"]);
    const s1 = applySalvageCommand(INITIAL_SALVAGE, "SALVAGE_MODE_TOGGLE");
    expect(s1.mode).toBe("fracture");
    const s2 = applySalvageCommand(s1, "SALVAGE_MODE_TOGGLE");
    expect(s2.mode).toBe("disintegrate");
    const s3 = applySalvageCommand(s2, "SALVAGE_MODE_TOGGLE");
    expect(s3.mode).toBe("hull_scrape");
  });

  it("clamps SCU buffer to ship capacity and decrements on SALVAGE_EJECT_BOX", () => {
    expect(bufferCapacity("vulture")).toBe(13);
    expect(bufferCapacity("fortune")).toBe(14);
    expect(bufferCapacity("reclaimer")).toBe(240);

    let s = stepSalvageBuffer(INITIAL_SALVAGE, 20);
    expect(s.bufferUsed).toBe(13);
    s = applySalvageCommand(s, "SALVAGE_EJECT_BOX");
    expect(s.bufferUsed).toBe(12);
    expect(s.boxesEjected).toBe(1);
    s = resetSalvageBuffer(s);
    expect(s.bufferUsed).toBe(0);
  });

  it("toggles beam spacing, gimbal lock, and fracture activation", () => {
    let s = applySalvageCommand(INITIAL_SALVAGE, "SALVAGE_BEAM_SPACING");
    expect(s.beamWide).toBe(true);
    s = applySalvageCommand(s, "SALVAGE_GIMBAL_TOGGLE");
    expect(s.gimbalLocked).toBe(true);
    s = applySalvageCommand(s, "SALVAGE_FRACTURE_ACTIVATE");
    expect(s.mode).toBe("fracture");
  });
});
