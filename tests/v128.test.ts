import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const req = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const norm = req("../orbita-bridge/telemetry-normalizer.mjs");

describe("v1.2.8 directional toggles", () => {
  it("doors: explicit open/close from live state, toggle when unknown", () => {
    expect(norm.chooseDirectionalAction("v_toggle_all_doors", { doorsOpen: false }).action).toBe("v_open_all_doors");
    expect(norm.chooseDirectionalAction("v_toggle_all_doors", { doorsOpen: true }).action).toBe("v_close_all_doors");
    expect(norm.chooseDirectionalAction("v_open_all_doors", { doorsOpen: true }).action).toBe("v_close_all_doors");
    expect(norm.chooseDirectionalAction("v_close_all_doors", {}).action).toBe("v_toggle_all_doors");
    expect(norm.chooseDirectionalAction("v_toggle_all_doors", undefined).action).toBe("v_toggle_all_doors");
  });
  it("locks, lights, gear, vtol", () => {
    expect(norm.chooseDirectionalAction("v_toggle_all_doorlocks", { exteriorLocked: true }).action).toBe("v_unlock_all_doors");
    expect(norm.chooseDirectionalAction("v_toggle_all_doorlocks", { exteriorLocked: false }).action).toBe("v_lock_all_doors");
    expect(norm.chooseDirectionalAction("v_lights", { lightsOn: true }).action).toBe("v_lights_off");
    expect(norm.chooseDirectionalAction("v_toggle_landing_system", { gearDown: false }).action).toBe("v_deploy_landing_system");
    expect(norm.chooseDirectionalAction("v_vtol_toggle", { vtolOn: true }).action).toBe("v_vtol_off");
    expect(norm.chooseDirectionalAction("v_atc_request", {}).action).toBe("v_atc_request");
  });
  it("falls back to toggle when the game does not list the explicit command", () => {
    const live = new Set(["v_toggle_all_doors"]);
    expect(norm.chooseDirectionalAction("v_toggle_all_doors", { doorsOpen: false }, live).action).toBe("v_toggle_all_doors");
  });
  it("aliases keep open/close intent", () => {
    expect(norm.resolveSc50Action("v_doors_open_all").actionName).toBe("v_open_all_doors");
    expect(norm.resolveSc50Action("v_doors_close_all").actionName).toBe("v_close_all_doors");
  });
});

describe("v1.2.8 tracked contract", () => {
  const frame = (state: any) => ({ actor: { state } });
  it("keeps details across revisions that omit them and clears when untracked", () => {
    const tr = norm.createContractTracker();
    expect(tr.update({ tracked_contract: { revision: 1, details: { title: "Retrieve Additional Smuggler Intel", objectives_total: 2, objectives_completed: 0, current_objective: { text: "Go" } } } })).toMatchObject({ tracked: true, title: "Retrieve Additional Smuggler Intel" });
    expect(tr.update({ tracked_contract: { revision: 1 } })).toMatchObject({ tracked: true, title: "Retrieve Additional Smuggler Intel" });
    expect(tr.update({})).toEqual({ tracked: false, title: "" });
  });
  it("hides a finished contract that the game keeps sending", () => {
    const tr = norm.createContractTracker();
    tr.update({ tracked_contract: { revision: 1, details: { title: "X", objectives_total: 2, objectives_completed: 1, current_objective: { text: "Go" } } } });
    expect(tr.update({ tracked_contract: { revision: 2, details: { title: "X", objectives_total: 2, objectives_completed: 2 } } })).toEqual({ tracked: false, title: "" });
  });
  it("normalizer emits contractTracked", () => {
    const pkt = norm.normalizeTelemetryFrame(frame({ tracked_contract: { revision: 5, details: { title: "Live" } } }), "sc50");
    expect(pkt.actor.contractTracked).toBe(true);
    const pkt2 = norm.normalizeTelemetryFrame(frame({}), "sc50");
    expect(pkt2.actor.contractTracked).toBe(false);
    expect(pkt2.actor.contract).toBe("");
  });
});
