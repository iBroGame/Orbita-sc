import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
const bridgeRequire = createRequire(new URL("../bridge/orbita-bridge/package.json", import.meta.url));
const grpc = bridgeRequire("@grpc/grpc-js");
const WebSocket = bridgeRequire("ws");
import {
  buildBridgeWsUrl,
  normalizeTelemetryFrame,
  resolveSc50Action,
} from "../shared/telemetry50";
import {
  extractPassphraseFromAttributesXml,
  extractPassphraseFromUserCfg,
  parsePassphrase,
} from "../bridge/orbita-bridge/passphrase.mjs";
import { loadTelemetryProto } from "../bridge/orbita-bridge/grpc-client.mjs";
import { startBridge } from "../bridge/orbita-bridge/server.mjs";

describe("SC 5.0 Telemetry normalizer & action whitelist", () => {
  it("normalizes official CIG TelemetryStreamResponse fields accurately", () => {
    const pkt = normalizeTelemetryFrame({
      header: { sequence: 42, game_time_unix_ms: 1734900000000 },
      game: {
        state: "GAME_STATE_IN_GAME",
        menu_open: false,
        debug: { fps: 81.4, server: { fps: 29.2 }, network: { ping_ms: 34.7 }, shard_name: "eu-w1-01" },
      },
      actor: {
        vitals: {
          health: { current: 88, max: 100 },
          oxygen: { current: 95, max: 100 },
          hunger: { current: 70, max: 100 },
          thirst: { current: 64, max: 100 },
          heart_rate: 82.4,
          body_temperature: { current: 36.9, max: 42 },
        },
        state: {
          uec_balance: 1250000,
          crime_stat: 2,
          player_name: "IgorPilot",
          location: {
            hierarchy: [
              { id: "stanton", display_name: "Stanton" },
              { id: "microtech", display_name: "microTech" },
            ],
            armistice_zone: true,
          },
          tracked_contract: { revision: 1, details: { title: "Bounty: Hurston" } },
        },
      },
      vehicle: {
        state: {
          name: "Drake Cutlass Black",
          class_name: "DRAK_Cutlass_Black",
          health: 0.91,
          lights_enabled: true,
          doors: { open_state: "DOOR_OPEN_STATE_OPENED", lock_state: "DOOR_LOCK_STATE_UNLOCKED" },
          power: {
            powerplants: true,
            engines: true,
            weapons: false,
            coolers: true,
            life_support: true,
            gravity_generators: true,
            sensors: true,
            shield_generators: true,
            shield_emitters: true,
          },
          shields: { level: 0.75, faces: [0.8, 0.7, 0.6, 0.9] },
          master_mode: { mode: "VEHICLE_MASTER_MODE_NAVIGATION", spooled: true },
          quantum_travel: { state: "QUANTUM_TRAVEL_STATE_ALIGNING", spool_ratio: 0.55 },
          flight: {
            state: {
              is_landed: false,
              gear: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED",
              vtol: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
            },
            instruments: { speed: 412.6, hydrogen_fuel: 0.62, quantum_fuel: 0.48 },
          },
        },
      },
      weapons: {
        countermeasures: [
          { type: "COUNTERMEASURE_TYPE_DECOY", amount: 24 },
          { type: "COUNTERMEASURE_TYPE_NOISE", amount: 4 },
        ],
      },
    });

    expect(pkt.source).toBe("sc50");
    expect(pkt.seq).toBe(42);
    expect(pkt.gameState).toBe("IN_GAME");
    expect(pkt.vehicle?.shipName).toBe("DRAKE CUTLASS BLACK");
    expect(pkt.vehicle?.hullPct).toBe(91);
    expect(pkt.vehicle?.shields).toEqual({ front: 80, rear: 70, left: 60, right: 90, overall: 75 });
    expect(pkt.vehicle?.masterMode).toBe("NAV");
    expect(pkt.vehicle?.quantum).toBe("SPOOLING");
    expect(pkt.vehicle?.speedMs).toBe(413);
    expect(pkt.vehicle?.hydroFuelPct).toBe(62);
    expect(pkt.vehicle?.qtFuelPct).toBe(48);
    expect(pkt.vehicle?.gearDown).toBe(true);
    expect(pkt.vehicle?.vtolOn).toBe(false);
    expect(pkt.vehicle?.doorsOpen).toBe(true);
    expect(pkt.vehicle?.exteriorLocked).toBe(false);
    expect(pkt.vehicle?.powerState?.weapons).toBe(false);
    expect(pkt.vehicle?.decoy).toBe(24);
    expect(pkt.vehicle?.noise).toBe(4);
    expect(pkt.actor?.balance).toBe(1250000);
    expect(pkt.actor?.crimeStat).toBe(2);
    expect(pkt.actor?.location).toBe("Stanton · microTech");
    expect(pkt.debug?.clientFps).toBe(81);
    expect(pkt.debug?.serverFps).toBe(29.2);
    expect(pkt.debug?.pingMs).toBe(35);
  });

  it("enforces strict action whitelist and clamps hold_ms", () => {
    expect(resolveSc50Action("v_toggle_landing_system")).toEqual({ ok: true, actionName: "v_toggle_landing_system", holdMs: undefined });
    expect(resolveSc50Action("v_toggle_landing_gear")).toEqual({ ok: true, actionName: "v_toggle_landing_system", holdMs: undefined });
    expect(resolveSc50Action("v_invoke_ping", 25000)).toEqual({ ok: true, actionName: "v_invoke_ping", holdMs: 10000 });
    expect(resolveSc50Action("v_lights", 5000)).toEqual({ ok: true, actionName: "v_lights", holdMs: undefined });
    expect(resolveSc50Action("v_hack_godmode").ok).toBe(false);
    expect(resolveSc50Action("v_lights; rm -rf /").ok).toBe(false);
    expect(resolveSc50Action("").ok).toBe(false);
  });

  it("parses passphrase from attributes.xml and user.cfg per CIG rules", () => {
    expect(parsePassphrase("  pilot-alpha-99 \n")).toEqual({ ok: true, value: "pilot-alpha-99" });
    expect(parsePassphrase("кириллица").ok).toBe(false);
    expect(parsePassphrase("x".repeat(129)).ok).toBe(false);

    const xml = `<Attributes Version="36"><Attr name="GameTelemetryPassphrase" value="MySecret-50-Pass"/></Attributes>`;
    expect(extractPassphraseFromAttributesXml(xml)).toBe("MySecret-50-Pass");

    const cfg = `
      -- Star Citizen Telemetry
      server.game.telemetry.enabled = 1
      server.game.telemetry.passphrase = SecretFromCfg99
    `;
    expect(extractPassphraseFromUserCfg(cfg)).toBe("SecretFromCfg99");
  });

  it("builds clean WebSocket URLs from host:port and PIN", () => {
    expect(buildBridgeWsUrl("192.168.1.42:2943", "AB12CD")).toBe("ws://192.168.1.42:2943/ws?token=AB12CD");
    expect(buildBridgeWsUrl("192.168.1.42", "AB12CD")).toBe("ws://192.168.1.42:2943/ws?token=AB12CD");
  });
});

describe("Mock gRPC SC 5.0 -> Orbita Bridge -> WebSocket E2E", () => {
  it("streams real protobuf telemetry and executes TriggerGameAction with Bearer auth", async () => {
    const EXPECTED_PASS = "TestPass-SC50-Auth";
    const receivedActions: Array<{ action_name: string; hold_ms?: number }> = [];
    let currentMasterMode = "VEHICLE_MASTER_MODE_SCM";
    let gearDeployed = false;
    let seq = 0;

    const proto = loadTelemetryProto();
    const grpcServer = new grpc.Server();

    const checkAuth = (metadata: { get: (k: string) => unknown[] }) => {
      const auth = metadata.get("authorization")[0];
      return auth === `Bearer ${EXPECTED_PASS}`;
    };

    grpcServer.addService(proto.GameTelemetryService.service, {
      TelemetryStream(call: any) {
        if (!checkAuth(call.metadata)) {
          call.emit("error", { code: grpc.status.UNAUTHENTICATED, message: "Bad passphrase" });
          return;
        }
        const sendFrame = () => {
          seq += 1;
          call.write({
            header: { sequence: seq, game_time_unix_ms: Date.now() },
            game: { state: "GAME_STATE_IN_GAME", menu_open: false, debug: { fps: 77, server: { fps: 28.5 }, network: { ping_ms: 41 } } },
            actor: {
              vitals: { health: { current: 94, max: 100 }, oxygen: { current: 100, max: 100 }, hunger: { current: 80, max: 100 }, thirst: { current: 75, max: 100 } },
              state: { uec_balance: 540000, crime_stat: 1, player_name: "Igor" },
            },
            vehicle: {
              state: {
                name: "Drake Cutlass Black",
                health: 0.95,
                lights_enabled: true,
                shields: { level: 0.85, faces: [0.85, 0.85] },
                master_mode: { mode: currentMasterMode, spooled: true },
                flight: {
                  state: { gear: gearDeployed ? "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" : "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" },
                  instruments: { speed: currentMasterMode === "VEHICLE_MASTER_MODE_NAVIGATION" ? 950 : 180, hydrogen_fuel: 0.72, quantum_fuel: 0.64 },
                },
              },
            },
          });
        };
        sendFrame();
        const timer = setInterval(sendFrame, 60);
        call.on("cancelled", () => clearInterval(timer));
        call.on("close", () => clearInterval(timer));
      },
      ListTriggerableActions(call: any, cb: any) {
        if (!checkAuth(call.metadata)) {
          return cb({ code: grpc.status.UNAUTHENTICATED, message: "Bad passphrase" });
        }
        cb(null, {
          actions: [
            { action_name: "v_master_mode_set_nav", category: "flight", holdable: false },
            { action_name: "v_toggle_landing_system", category: "flight", holdable: false },
            { action_name: "v_invoke_ping", category: "scan", holdable: true },
          ],
        });
      },
      TriggerGameAction(call: any, cb: any) {
        if (!checkAuth(call.metadata)) {
          return cb({ code: grpc.status.UNAUTHENTICATED, message: "Bad passphrase" });
        }
        const { action_name, hold_ms } = call.request;
        receivedActions.push({ action_name, hold_ms });
        if (action_name === "v_master_mode_set_nav") currentMasterMode = "VEHICLE_MASTER_MODE_NAVIGATION";
        if (action_name === "v_toggle_landing_system") gearDeployed = !gearDeployed;
        cb(null, { status: "TRIGGER_GAME_ACTION_STATUS_OK", message: "ok" });
      },
    });

    const grpcPort = await new Promise<number>((resolve, reject) => {
      grpcServer.bindAsync("127.0.0.1:0", grpc.ServerCredentials.createInsecure(), (err: Error | null, port: number) => {
        if (err) reject(err);
        else resolve(port);
      });
    });

    const bridge = await startBridge({
      port: 0,
      host: "127.0.0.1",
      grpcTarget: `127.0.0.1:${grpcPort}`,
      passphrase: EXPECTED_PASS,
      pin: "TEST99",
      hz: 20,
      quiet: true,
    });

    try {
      // Wait for gRPC stream to connect
      await new Promise((r) => setTimeout(r, 250));

      // 1. Check /health (must NOT leak passphrase or PIN)
      const healthRes = await fetch(`http://127.0.0.1:${bridge.port}/health`);
      const healthText = await healthRes.text();
      expect(healthRes.status).toBe(200);
      expect(healthText).not.toContain(EXPECTED_PASS);
      expect(healthText).not.toContain("TEST99");
      const health = JSON.parse(healthText);
      expect(health.gameConnected).toBe(true);
      expect(health.mode).toBe("sc50");

      // 2. Reject invalid PIN on WebSocket
      const badWsStatus = await new Promise<number>((resolve) => {
        const badWs = new WebSocket(`ws://127.0.0.1:${bridge.port}/ws?token=WRONG1`);
        badWs.on("unexpected-response", (_req: unknown, res: { statusCode?: number }) => resolve(res.statusCode || 0));
        badWs.on("error", () => {});
      });
      expect(badWsStatus).toBe(401);

      // 3. Connect with valid PIN, receive live telemetry & send TriggerGameAction
      const ws = new WebSocket(`ws://127.0.0.1:${bridge.port}/ws?token=TEST99`);
      const messages: any[] = [];
      await new Promise<void>((resolve, reject) => {
        ws.on("open", () => resolve());
        ws.on("error", reject);
      });
      ws.on("message", (d: unknown) => messages.push(JSON.parse(String(d))));

      // Wait for first telemetry frame
      await new Promise((r) => setTimeout(r, 150));
      const firstTel = messages.find((m) => m.type === "telemetry");
      expect(firstTel?.source).toBe("sc50");
      expect(firstTel?.vehicle?.shipName).toBe("DRAKE CUTLASS BLACK");
      expect(firstTel?.vehicle?.masterMode).toBe("SCM");
      expect(firstTel?.actor?.crimeStat).toBe(1);

      // Send NAV + Landing Gear + Ping (holdable) + Disallowed action
      ws.send(JSON.stringify({ type: "TriggerGameAction", action: "v_master_mode_set_nav" }));
      ws.send(JSON.stringify({ type: "TriggerGameAction", action: "v_toggle_landing_system" }));
      ws.send(JSON.stringify({ type: "TriggerGameAction", action: "v_invoke_ping", holdMs: 800 }));
      ws.send(JSON.stringify({ type: "TriggerGameAction", action: "v_evil_command" }));

      await new Promise((r) => setTimeout(r, 250));
      expect(receivedActions.map((a) => a.action_name)).toEqual([
        "v_master_mode_set_nav",
        "v_toggle_landing_system",
        "v_invoke_ping",
      ]);
      expect(receivedActions[2].hold_ms).toBe(800);

      const rejected = messages.find((m) => m.type === "actionResult" && m.action === "v_evil_command");
      expect(rejected?.ok).toBe(false);
      expect(rejected?.status).toBe("REJECTED");

      const latestTel = [...messages].reverse().find((m) => m.type === "telemetry");
      expect(latestTel?.vehicle?.masterMode).toBe("NAV");
      expect(latestTel?.vehicle?.gearDown).toBe(true);

      ws.close();
    } finally {
      await bridge.close();
      await new Promise<void>((resolve) => grpcServer.tryShutdown(() => resolve()));
    }
  });
});
