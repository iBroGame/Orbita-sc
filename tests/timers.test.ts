import { describe, expect, it } from "vitest";
import { loadRefinery } from "../server/datasets.ts";
import { createRefineryJob, formatCountdown, getJobProgress, sortRefineryJobs } from "../shared/timers";

const catalog = loadRefinery();

describe("refinery timers", () => {
  it("calculates auto duration from refinery dataset and respects manual override", () => {
    const now = 1_700_000_000_000;
    const auto = createRefineryJob(catalog, {
      oreId: "quantainium",
      stationId: "arc-l1",
      methodId: "dinyx",
      scu: 32,
      nowMs: now,
    });
    expect(auto.ok).toBe(true);
    if (!auto.ok) return;
    expect(auto.job.durationMinutes).toBeGreaterThan(100);
    expect(auto.job.endsAt).toBe(now + Math.round(auto.job.durationMinutes * 60_000));
    expect(auto.job.system).toBe("Stanton");

    const manual = createRefineryJob(catalog, {
      oreId: "quantainium",
      stationId: "arc-l1",
      methodId: "dinyx",
      scu: 32,
      manualMinutes: 45,
      nowMs: now,
    });
    expect(manual.ok).toBe(true);
    if (!manual.ok) return;
    expect(manual.job.durationMinutes).toBe(45);
    expect(manual.job.endsAt).toBe(now + 45 * 60_000);
  });

  it("tracks progress, ready status, countdown formatting, and sorting", () => {
    const start = 1_000_000;
    const j1 = createRefineryJob(catalog, { oreId: "gold", stationId: "cru-l1", methodId: "gaskin", scu: 10, manualMinutes: 10, nowMs: start, id: "j1" });
    const j2 = createRefineryJob(catalog, { oreId: "gold", stationId: "arc-l1", methodId: "gaskin", scu: 10, manualMinutes: 2, nowMs: start, id: "j2" });
    expect(j1.ok && j2.ok).toBe(true);
    if (!j1.ok || !j2.ok) return;

    const mid = start + 3 * 60_000;
    expect(getJobProgress(j2.job, mid).status).toBe("ready");
    expect(getJobProgress(j1.job, mid).status).toBe("running");
    expect(getJobProgress(j1.job, mid).progress).toBeCloseTo(0.3, 2);
    expect(formatCountdown(7 * 60_000)).toBe("00:07:00");
    expect(formatCountdown(3661_000)).toBe("01:01:01");

    const sorted = sortRefineryJobs([j1.job, j2.job], mid);
    expect(sorted[0].id).toBe("j2");
    expect(sorted[1].id).toBe("j1");
  });
});
