import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app.ts";

describe("run screen: HTTP route", () => {
  it("returns the plan for Quantainium on a MOLE in both modes", async () => {
    const app = createApp({
      fetchImpl: async () => {
        throw new Error("offline");
      },
      cacheFile: path.join(mkdtempSync(path.join(tmpdir(), "orbita-run-")), "cache.sqlite"),
    });
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const post = (body: object) =>
        fetch(`${base}/api/mining/run`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const slow = (await (await post({ oreId: "quantainium", shipId: "mole", scu: 96, mode: "slow" })).json()) as {
        refine: { methodId: string; net: number; yieldScu: number };
        rock: { withGadget: { mass: number } };
      };
      const fast = (await (await post({ oreId: "quantainium", shipId: "mole", scu: 96, mode: "fast" })).json()) as typeof slow;
      expect(slow.refine.methodId).toBe("dinyx");
      expect(fast.refine.methodId).toBe("gaskin");
      expect(slow.refine.net).toBeGreaterThan(fast.refine.net);
      expect(slow.rock.withGadget.mass).toBe(20000);
      const mismatch = (await (await post({ oreId: "gold", shipId: "roc", scu: 1, mode: "fast" })).json()) as { error: string };
      expect(mismatch.error).toBe("ore-not-for-ship");
      expect((await post({ oreId: "nope", shipId: "nope", scu: 0, mode: "fast" })).status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
