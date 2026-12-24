import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildActionMapsPaths,
  formatScKeybind,
  parseActionMapsXml,
  STANDARD_ACTIONMAPS_PATHS,
} from "../shared/actionmaps.ts";
import { loadLocalActionMaps } from "../bridge/actionmaps-cli.ts";

const SAMPLE_XML = `
<ActionMaps version="1" optionsVersion="2" rebindVersion="2" profileName="IgorPilot">
  <actionmap name="spaceship_general">
    <action name="v_toggle_landing_system">
      <rebind input="kb1_lalt+n" />
    </action>
    <action name="v_open_all_doors">
      <rebind input="kb1_rshift+o" />
    </action>
    <action name="v_self_destruct">
      <rebind input="kb1_ " />
    </action>
  </actionmap>
  <actionmap name="spaceship_movement">
    <action name="v_ifcs_toggle_vtol">
      <rebind input="kb1_rshift+k" />
    </action>
  </actionmap>
  <actionmap name="spaceship_defensive">
    <action name="v_shield_raise_level_forward">
      <rebind input="kb1_np_9" />
    </action>
  </actionmap>
  <actionmap name="spaceship_salvage">
    <action name="v_salvage_toggle_gimbal_mode">
      <rebind input="kb1_lctrl+g" />
    </action>
  </actionmap>
</ActionMaps>
`;

describe("actionmaps.xml parser", () => {
  it("formats Star Citizen key tokens and ignores unbound inputs", () => {
    expect(formatScKeybind("kb1_lalt+n")).toBe("LAlt+N");
    expect(formatScKeybind("kb1_rshift+k")).toBe("RShift+K");
    expect(formatScKeybind("kb1_np_8")).toBe("Num8");
    expect(formatScKeybind("kb1_lctrl+f1")).toBe("LCtrl+F1");
    expect(formatScKeybind("kb1_ ")).toBeNull();
    expect(formatScKeybind("")).toBeNull();
  });

  it("builds standard LIVE/PTU/EPTU/HOTFIX discovery paths", () => {
    const paths = buildActionMapsPaths("C:\\Program Files\\Roberts Space Industries\\StarCitizen");
    expect(paths).toHaveLength(4);
    expect(paths[0]).toContain("LIVE\\USER\\Client\\0\\Profiles\\default\\actionmaps.xml");
    expect(paths[1]).toContain("PTU\\USER\\Client\\0\\Profiles\\default\\actionmaps.xml");
    expect(STANDARD_ACTIONMAPS_PATHS.length).toBeGreaterThanOrEqual(8);
  });

  it("parses custom rebinds and keeps SC defaults for non-rebound or cleared actions", () => {
    const res = parseActionMapsXml(SAMPLE_XML);
    expect(res.profileName).toBe("IgorPilot");
    expect(res.customCount).toBe(5);
    expect(res.bindings.v_toggle_landing_gear.key).toBe("LAlt+N");
    expect(res.bindings.v_toggle_landing_gear.source).toBe("custom");
    expect(res.bindings.v_toggle_vtol.key).toBe("RShift+K");
    expect(res.bindings.v_doors_open_all.key).toBe("RShift+O");
    expect(res.bindings.v_shield_focus_fwd.key).toBe("Num9");
    expect(res.bindings.v_salvage_gimbal_toggle.key).toBe("LCtrl+G");
    // Unbound "kb1_ " should fall back cleanly to default BackSpace
    expect(res.bindings.v_self_destruct.key).toBe("BackSpace");
    expect(res.bindings.v_self_destruct.source).toBe("default");
    // Untouched action keeps SC default
    expect(res.bindings.v_power_toggle.key).toBe("U");
    expect(res.bindings.v_power_toggle.source).toBe("default");
  });

  it("loads a custom actionmaps.xml file via PC-bridge CLI helper", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbita-amap-"));
    const xmlPath = path.join(tmpDir, "actionmaps.xml");
    fs.writeFileSync(xmlPath, SAMPLE_XML, "utf8");
    const loaded = loadLocalActionMaps(xmlPath);
    expect(loaded.found).toBe(true);
    expect(loaded.filePath).toBe(xmlPath);
    expect(loaded.parsed.customCount).toBe(5);
    expect(loaded.parsed.bindings.v_toggle_landing_gear.key).toBe("LAlt+N");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});

describe("left/right shield bindings", () => {
  it("defaults to Num4 / Num6 in spaceship_defensive", async () => {
    const am = await import("../shared/actionmaps");
    expect(am.SC_DEFAULT_BINDINGS.v_shield_focus_left).toEqual({ actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_left", key: "Num4", rawInput: "kb1_np_4" });
    expect(am.SC_DEFAULT_BINDINGS.v_shield_focus_right).toEqual({ actionmap: "spaceship_defensive", scAction: "v_shield_raise_level_right", key: "Num6", rawInput: "kb1_np_6" });
  });
  it("resolves SC 5.0 shield action ids to official raise-level actions", async () => {
    const t50 = await import("../shared/telemetry50");
    for (const [ui, official] of [["v_shield_focus_left", "v_shield_raise_level_left"], ["v_shield_focus_right", "v_shield_raise_level_right"], ["v_shield_focus_fwd", "v_shield_raise_level_forward"]] as const) {
      const live = new Set([official]);
      const r = t50.resolveSc50Action(ui, undefined, live);
      expect(r.ok && r.actionName, ui).toBe(official);
    }
  });
});
