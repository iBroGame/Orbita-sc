import path from "node:path";
import { fileURLToPath } from "node:url";
import grpc from "@grpc/grpc-js";
import protoLoader from "@grpc/proto-loader";
import { normalizeTelemetryFrame } from "./telemetry-normalizer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROTO_ROOT = process.env.ORBITA_PROTO_ROOT || path.join(__dirname, "proto");
export const API_PROTO_PATH = path.join(PROTO_ROOT, "sc", "game", "telemetry", "v1", "api.proto");

let cachedServiceDef = null;

export function loadTelemetryProto() {
  if (cachedServiceDef) return cachedServiceDef;
  const packageDef = protoLoader.loadSync(API_PROTO_PATH, {
    keepCase: true,
    longs: Number,
    enums: String,
    defaults: false,
    oneofs: true,
    includeDirs: [PROTO_ROOT],
  });
  const loaded = grpc.loadPackageDefinition(packageDef);
  cachedServiceDef = loaded.sc.game.telemetry.v1;
  return cachedServiceDef;
}

/**
 * gRPC client for Star Citizen 5.0 GameTelemetryService (127.0.0.1:2942).
 * Sends "authorization: Bearer <passphrase>" (case-sensitive) on every RPC.
 */
export class Sc50GrpcClient {
  constructor({ target = "127.0.0.1:2942", getPassphrase, onFrame, onStatus, onActions }) {
    this.target = target;
    this.getPassphrase = getPassphrase;
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.onActions = onActions;
    this.client = null;
    this.stream = null;
    this.stopped = false;
    this.reconnectTimer = null;
    this.status = "disconnected";
    this.authError = null;
    this.liveActions = new Map();
  }

  _buildMetadata() {
    const md = new grpc.Metadata();
    const pass = typeof this.getPassphrase === "function" ? this.getPassphrase() : null;
    if (pass) {
      md.set("authorization", `Bearer ${pass}`);
    }
    return md;
  }

  _setStatus(status, authError = null) {
    this.status = status;
    this.authError = authError;
    this.onStatus?.({ status, authError });
  }

  start() {
    this.stopped = false;
    const proto = loadTelemetryProto();
    this.client = new proto.GameTelemetryService(this.target, grpc.credentials.createInsecure());
    this._connect();
  }

  _connect() {
    if (this.stopped || !this.client) return;
    if (this.stream) {
      try { this.stream.cancel(); } catch {}
      this.stream = null;
    }

    this._setStatus("connecting", null);
    const md = this._buildMetadata();
    const stream = this.client.TelemetryStream({}, md);
    this.stream = stream;
    let receivedFirst = false;

    stream.on("data", (rawFrame) => {
      if (!receivedFirst) {
        receivedFirst = true;
        this._setStatus("connected", null);
        this.refreshActions().catch(() => {});
      }
      const normalized = normalizeTelemetryFrame(rawFrame, "sc50");
      this.onFrame?.(normalized);
    });

    stream.on("error", (err) => {
      if (this.stopped) return;
      const code = err?.code;
      if (code === grpc.status.UNAUTHENTICATED) {
        this._setStatus("auth_error", "UNAUTHENTICATED: check Game Telemetry Passphrase in Options > Comms");
        // Do NOT tight-loop wrong passphrases (SC throttles bursts with RESOURCE_EXHAUSTED).
        // Retry slowly (every 8s) in case user updates attributes.xml / user.cfg.
        this._scheduleReconnect(8000);
        return;
      }
      if (code === grpc.status.RESOURCE_EXHAUSTED) {
        this._setStatus("rate_limited", "RESOURCE_EXHAUSTED: waiting 1.5s before retry");
        this._scheduleReconnect(1500);
        return;
      }
      if (code === grpc.status.UNAVAILABLE) {
        this._setStatus("waiting_for_game", null);
        this._scheduleReconnect(2000);
        return;
      }
      this._setStatus("disconnected", err?.details || err?.message || "stream_error");
      this._scheduleReconnect(2500);
    });

    stream.on("end", () => {
      if (this.stopped) return;
      this._setStatus("waiting_for_game", null);
      this._scheduleReconnect(2000);
    });
  }

  _scheduleReconnect(ms) {
    if (this.stopped) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this._connect(), ms);
  }

  refreshActions() {
    return new Promise((resolve, reject) => {
      if (!this.client) return resolve([]);
      this.client.ListTriggerableActions({}, this._buildMetadata(), { deadline: Date.now() + 3000 }, (err, res) => {
        if (err) return reject(err);
        const list = Array.isArray(res?.actions) ? res.actions : [];
        this.liveActions.clear();
        for (const a of list) {
          if (a?.action_name) this.liveActions.set(a.action_name, { category: a.category || "", holdable: Boolean(a.holdable) });
        }
        this.onActions?.(list);
        resolve(list);
      });
    });
  }

  triggerAction(actionName, holdMs) {
    return new Promise((resolve) => {
      if (!this.client) {
        return resolve({ ok: false, status: "CLIENT_NOT_STARTED", message: "gRPC client not started" });
      }
      const req = holdMs ? { action_name: actionName, hold_ms: holdMs } : { action_name: actionName };
      this.client.TriggerGameAction(req, this._buildMetadata(), { deadline: Date.now() + 3000 }, (err, res) => {
        if (err) {
          return resolve({
            ok: false,
            status: grpc.status[err.code] || "GRPC_ERROR",
            message: err.details || err.message || "gRPC error",
          });
        }
        const statusStr = String(res?.status ?? "TRIGGER_GAME_ACTION_STATUS_UNSPECIFIED");
        const ok = statusStr === "TRIGGER_GAME_ACTION_STATUS_OK" || res?.status === 1;
        resolve({
          ok,
          status: statusStr.replace(/^TRIGGER_GAME_ACTION_STATUS_/, ""),
          message: res?.message || "",
        });
      });
    });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    if (this.stream) {
      try { this.stream.cancel(); } catch {}
      this.stream = null;
    }
    if (this.client) {
      try { this.client.close(); } catch {}
      this.client = null;
    }
  }
}
