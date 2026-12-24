import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { loadTelemetryProto } from "../bridge/orbita-bridge/grpc-client.mjs";
import { startBridge } from "../bridge/orbita-bridge/server.mjs";

const require = createRequire(import.meta.url);
const bridgeRequire = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const grpc = bridgeRequire("@grpc/grpc-js");
const { chromium } = require("playwright-core");

const PASS = "E2E-SC50-Passphrase";
const PIN = "E2EPIN";

async function run() {
  const receivedActions = [];
  let masterMode = "VEHICLE_MASTER_MODE_SCM";
  let gearDown = false;
  let seq = 0;

  const proto = loadTelemetryProto();
  const grpcServer = new grpc.Server();
  const checkAuth = (md) => md.get("authorization")[0] === `Bearer ${PASS}`;

  grpcServer.addService(proto.GameTelemetryService.service, {
    TelemetryStream(call) {
      if (!checkAuth(call.metadata)) {
        call.emit("error", { code: grpc.status.UNAUTHENTICATED, message: "bad pass" });
        return;
      }
      const send = () => {
        seq += 1;
        call.write({
          header: { sequence: seq, game_time_unix_ms: Date.now() },
          game: { state: "GAME_STATE_IN_GAME", menu_open: false, debug: { fps: 84, server: { fps: 29.4 }, network: { ping_ms: 33 } } },
          actor: {
            vitals: { health: { current: 96, max: 100 }, oxygen: { current: 100, max: 100 }, hunger: { current: 79, max: 100 }, thirst: { current: 85, max: 100 } },
            state: { uec_balance: 3120500, crime_stat: 2, player_name: "Igor" },
          },
          vehicle: {
            state: {
              name: "Drake Cutlass Black",
              health: 0.94,
              lights_enabled: true,
              doors: { open_state: "DOOR_OPEN_STATE_CLOSED", lock_state: "DOOR_LOCK_STATE_LOCKED" },
              power: { powerplants: true, engines: true, weapons: true, coolers: true, life_support: true, gravity_generators: true, sensors: true, shield_generators: true, shield_emitters: true },
              shields: { level: 0.82, faces: [0.82, 0.88, 0.79, 0.84] },
              master_mode: { mode: masterMode, spooled: true },
              quantum_travel: { state: "QUANTUM_TRAVEL_STATE_IDLE", spool_ratio: 0 },
              flight: {
                state: { gear: gearDown ? "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" : "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" },
                instruments: { speed: masterMode === "VEHICLE_MASTER_MODE_NAVIGATION" ? 950 : 182, hydrogen_fuel: 0.71, quantum_fuel: 0.65 },
              },
            },
          },
          weapons: { countermeasures: [{ type: "COUNTERMEASURE_TYPE_DECOY", amount: 28 }, { type: "COUNTERMEASURE_TYPE_NOISE", amount: 5 }] },
        });
      };
      send();
      const t = setInterval(send, 60);
      call.on("cancelled", () => clearInterval(t));
      call.on("close", () => clearInterval(t));
    },
    ListTriggerableActions(call, cb) {
      if (!checkAuth(call.metadata)) return cb({ code: grpc.status.UNAUTHENTICATED });
      cb(null, {
        actions: [
          { action_name: "v_master_mode_set_nav", category: "flight", holdable: false },
          { action_name: "v_master_mode_set_scm", category: "flight", holdable: false },
          { action_name: "v_toggle_landing_system", category: "flight", holdable: false },
        ],
      });
    },
    TriggerGameAction(call, cb) {
      if (!checkAuth(call.metadata)) return cb({ code: grpc.status.UNAUTHENTICATED });
      const { action_name } = call.request;
      receivedActions.push(action_name);
      if (action_name === "v_master_mode_set_nav") masterMode = "VEHICLE_MASTER_MODE_NAVIGATION";
      if (action_name === "v_master_mode_set_scm") masterMode = "VEHICLE_MASTER_MODE_SCM";
      if (action_name === "v_toggle_landing_system") gearDown = !gearDown;
      cb(null, { status: "TRIGGER_GAME_ACTION_STATUS_OK", message: "ok" });
    },
  });

  const grpcPort = await new Promise((resolve, reject) => {
    grpcServer.bindAsync("127.0.0.1:0", grpc.ServerCredentials.createInsecure(), (err, port) => (err ? reject(err) : resolve(port)));
  });

  const bridge = await startBridge({
    port: 0,
    host: "127.0.0.1",
    grpcTarget: `127.0.0.1:${grpcPort}`,
    passphrase: PASS,
    pin: PIN,
    hz: 20,
    quiet: true,
  });

  const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    // 1. Portrait 390x844
    const ctxPortrait = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page1 = await ctxPortrait.newPage();
    const errors1 = [];
    page1.on("console", (m) => { if (m.type() === "error") errors1.push(m.text()); });
    page1.on("pageerror", (e) => errors1.push(String(e)));

    await page1.goto(`http://127.0.0.1:${bridge.port}/?token=${PIN}`, { waitUntil: "networkidle" });
    await page1.waitForFunction(() => document.querySelector('[data-testid="bridge-status"]')?.textContent?.includes("SC 5.0 LIVE"), { timeout: 5000 });
    await page1.waitForFunction(() => document.body.textContent?.includes("DRAKE CUTLASS BLACK"), { timeout: 5000 });

    const csText = await page1.textContent('[data-testid="ps-crimestat"]');
    assert(csText?.includes("2"), `Expected CrimeStat 2, got: ${csText}`);

    // Switch to Systems tab & click NAV
    await page1.click('[data-testid="mfd-tab-systems"]');
    await page1.click('[data-testid="master-nav"]');
    await page1.waitForFunction(() => document.querySelector('[data-testid="mfd-mode"]')?.textContent?.includes("NAV · 950"), { timeout: 5000 });

    // Switch to Ship tab & click Landing Gear
    await page1.click('[data-testid="mfd-tab-ship"]');
    await page1.click('[data-testid="act-gear"]');
    await page1.waitForTimeout(200);

    const overflow1 = await page1.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow1 <= 2, `Portrait horizontal overflow: ${overflow1}px`);
    assert.equal(errors1.length, 0, `Portrait console/page errors: ${errors1.join("; ")}`);
    await ctxPortrait.close();

    // 2. Landscape 844x390
    const ctxLand = await browser.newContext({ viewport: { width: 844, height: 390 } });
    const page2 = await ctxLand.newPage();
    const errors2 = [];
    page2.on("console", (m) => { if (m.type() === "error") errors2.push(m.text()); });
    page2.on("pageerror", (e) => errors2.push(String(e)));

    await page2.goto(`http://127.0.0.1:${bridge.port}/?token=${PIN}`, { waitUntil: "networkidle" });
    await page2.waitForFunction(() => document.querySelector('[data-testid="bridge-status"]')?.textContent?.includes("SC 5.0 LIVE"), { timeout: 5000 });
    await page2.click('[data-testid="mfd-tab-systems"]');
    await page2.click('[data-testid="master-scm"]');
    await page2.waitForFunction(() => document.querySelector('[data-testid="mfd-mode"]')?.textContent?.includes("SCM · 182"), { timeout: 5000 });

    const overflow2 = await page2.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow2 <= 2, `Landscape horizontal overflow: ${overflow2}px`);
    assert.equal(errors2.length, 0, `Landscape console/page errors: ${errors2.join("; ")}`);
    await ctxLand.close();

    assert.deepEqual(receivedActions, ["v_master_mode_set_nav", "v_toggle_landing_system", "v_master_mode_set_scm"]);
    console.log("E2E PASS: Portrait 390x844 & Landscape 844x390 | 0 console errors | 0 overflow | Real gRPC actions verified:", receivedActions.join(", "));
  } finally {
    await browser.close();
    await bridge.close();
    await new Promise((resolve) => grpcServer.tryShutdown(() => resolve()));
  }
}

run().catch((err) => {
  console.error("E2E FAIL:", err);
  process.exit(1);
});
