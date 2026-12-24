import fs from "node:fs";
import path from "node:path";

export const PASSPHRASE_MAX = 128;

export const DEFAULT_SC_ROOTS = [
  "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE",
  "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\PTU",
  "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\EPTU",
  "D:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE",
  "D:\\StarCitizen\\LIVE",
  "E:\\StarCitizen\\LIVE",
];

/**
 * Validates passphrase per CIG sc-telemetry-client/src/auth.rs:
 * trimmed, printable ASCII (0x20..0x7E), length <= 128.
 */
export function parsePassphrase(raw) {
  if (typeof raw !== "string") return { ok: true, value: null };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: null };
  if (trimmed.length > PASSPHRASE_MAX) return { ok: false, error: "too_long" };
  for (let i = 0; i < trimmed.length; i++) {
    const c = trimmed.charCodeAt(i);
    if (c < 0x20 || c > 0x7e) return { ok: false, error: "not_printable_ascii" };
  }
  return { ok: true, value: trimmed };
}

function decodeXmlEntities(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function extractPassphraseFromAttributesXml(xml) {
  if (typeof xml !== "string") return null;
  const tagRe = /<Attr\b[^>]*\bname\s*=\s*["']GameTelemetryPassphrase["'][^>]*>/gi;
  let m;
  while ((m = tagRe.exec(xml)) !== null) {
    const valMatch = m[0].match(/\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!valMatch) continue;
    const raw = decodeXmlEntities(valMatch[1] ?? valMatch[2] ?? "");
    const parsed = parsePassphrase(raw);
    if (parsed.ok && parsed.value) return parsed.value;
  }
  return null;
}

export function extractPassphraseFromUserCfg(cfgText) {
  if (typeof cfgText !== "string") return null;
  for (const line of cfgText.split(/\r?\n/)) {
    const clean = line.replace(/--.*$/, "").replace(/#.*$/, "").trim();
    const m = clean.match(/^server\.game\.telemetry\.passphrase\s*(?:=|\s)\s*(.+)$/i);
    if (!m) continue;
    const unquoted = m[1].trim().replace(/^["']|["']$/g, "");
    const parsed = parsePassphrase(unquoted);
    if (parsed.ok && parsed.value) return parsed.value;
  }
  return null;
}

function findProfileAttributesFiles(root) {
  const clientsDir = path.join(root, "USER", "Client");
  if (!fs.existsSync(clientsDir)) return [];
  const found = [];
  try {
    for (const entry of fs.readdirSync(clientsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const attrPath = path.join(clientsDir, entry.name, "Profiles", "default", "attributes.xml");
      if (fs.existsSync(attrPath)) {
        const stat = fs.statSync(attrPath);
        found.push({ file: attrPath, mtimeMs: stat.mtimeMs });
      }
    }
  } catch {
    // ignore unreadable directory
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.map((x) => x.file);
}

/**
 * Discovers the SC 5.0 telemetry passphrase in priority order:
 * 1. Explicit CLI/arg or SC_TELEMETRY_PASSPHRASE env var
 * 2. Local bridge.config.json
 * 3. Star Citizen user.cfg (server.game.telemetry.passphrase)
 * 4. Star Citizen USER/Client/<id>/Profiles/default/attributes.xml (GameTelemetryPassphrase)
 * Never logs the passphrase itself.
 */
export function discoverPassphrase({ explicit, configPath, scRoots } = {}) {
  if (explicit) {
    const p = parsePassphrase(explicit);
    if (p.ok && p.value) return { passphrase: p.value, source: "cli/env" };
  }

  if (process.env.SC_TELEMETRY_PASSPHRASE) {
    const p = parsePassphrase(process.env.SC_TELEMETRY_PASSPHRASE);
    if (p.ok && p.value) return { passphrase: p.value, source: "env" };
  }

  if (configPath && fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (cfg.passphrase) {
        const p = parsePassphrase(String(cfg.passphrase));
        if (p.ok && p.value) return { passphrase: p.value, source: "bridge.config.json" };
      }
    } catch {
      // ignore invalid config
    }
  }

  const roots = [];
  if (process.env.SC_INSTALL_DIR) roots.push(process.env.SC_INSTALL_DIR);
  if (Array.isArray(scRoots)) roots.push(...scRoots);
  roots.push(...DEFAULT_SC_ROOTS);

  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;

    // 1) user.cfg
    const userCfg = path.join(root, "user.cfg");
    if (fs.existsSync(userCfg)) {
      try {
        const val = extractPassphraseFromUserCfg(fs.readFileSync(userCfg, "utf8"));
        if (val) return { passphrase: val, source: `user.cfg (${path.basename(root)})` };
      } catch {
        // ignore
      }
    }

    // 2) attributes.xml (same mechanism as CIG StarDeck game_install.rs)
    for (const attrFile of findProfileAttributesFiles(root)) {
      try {
        const val = extractPassphraseFromAttributesXml(fs.readFileSync(attrFile, "utf8"));
        if (val) return { passphrase: val, source: `attributes.xml (${path.basename(root)})` };
      } catch {
        // ignore
      }
    }
  }

  return { passphrase: null, source: "none" };
}
