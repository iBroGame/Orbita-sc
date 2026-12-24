import { writeFileSync } from "node:fs";
import path from "node:path";
import { buildRoutesFromUex } from "../shared/trade.ts";

const base = (process.env.UEX_BASE_URL ?? "https://api.uexcorp.uk/2.0").replace(/\/$/, "");
const headers = { accept: "application/json", "user-agent": "Orbita/0.1 (+https://orbitasc.com)" };

const [pricesRes, terminalsRes] = await Promise.all([
  fetch(`${base}/commodities_prices_all`, { headers, signal: AbortSignal.timeout(30000) }),
  fetch(`${base}/terminals`, { headers, signal: AbortSignal.timeout(30000) }),
]);
if (!pricesRes.ok || !terminalsRes.ok) {
  throw new Error(`UEX request failed (${pricesRes.status}/${terminalsRes.status})`);
}
const prices = (await pricesRes.json()) as { status?: string; data?: unknown[] };
const terminals = (await terminalsRes.json()) as { status?: string; data?: unknown[] };
if (prices.status !== "ok" || !prices.data || terminals.status !== "ok" || !terminals.data) {
  throw new Error("Unexpected UEX payload");
}
const routes = buildRoutesFromUex(prices.data, terminals.data);
const file = path.join(process.cwd(), "data", "trade-snapshot.json");
writeFileSync(
  file,
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      gameVersion: "4.10.3",
      source: "uex-commodities_prices_all+terminals",
      routes,
    },
    null,
    2,
  )}\n`,
);
console.log(`Wrote ${routes.length} routes to ${file}`);
