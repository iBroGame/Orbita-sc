import { useEffect, useMemo, useState } from "react";
import oresJson from "@data/ores.json";
import {
  oreSignatures,
  type OreCatalog,
  type OreEnv,
  type OreSignatureResult,
} from "@shared/ores";
import { apiGet } from "../api";
import { num } from "../format";
import { useI18n } from "../i18n";
import { ClusterCards } from "./MiningRun";
import { buildEntries, type SigEntry } from "./MiningSignatures";
import type { MiningCatalog } from "@shared/mining";
import miningJson from "@data/mining.json";

const miningFallback = miningJson as MiningCatalog;

const oresFallback = oresJson as unknown as OreCatalog;

export function useOres() {
  const [ores, setOres] = useState(oresFallback);
  useEffect(() => {
    apiGet<OreCatalog>("/api/mining/ores").then(setOres).catch(() => undefined);
  }, []);
  return ores;
}


export function difficultyOf(entry: SigEntry | undefined): "easy" | "medium" | "hard" | null {
  if (!entry?.row) return null;
  const score = (entry.row.resMin + entry.row.resMax + entry.row.instMin + entry.row.instMax) / 4;
  return score < 20 ? "easy" : score < 45 ? "medium" : "hard";
}

export function OreClusters({ initialOre }: { initialOre?: string }) {
  const { t, lang } = useI18n();
  const ores = useOres();
  const [oreId, setOreId] = useState(initialOre ?? "quantainium");
  const [env, setEnv] = useState<OreEnv>("space");
  const [result, setResult] = useState<OreSignatureResult>(() => oreSignatures(oresFallback, { oreId: "quantainium", env: "space" }));

  useEffect(() => {
    let cancel = false;
    apiGet<OreSignatureResult>(`/api/mining/ore-signatures?oreId=${encodeURIComponent(oreId)}&env=${env}`)
      .then((data) => {
        if (!cancel) setResult(data);
      })
      .catch(() => {
        if (!cancel) setResult(oreSignatures(ores, { oreId, env }));
      });
    return () => {
      cancel = true;
    };
  }, [oreId, env, ores]);

  const entries = useMemo(() => buildEntries(miningFallback, ores), [ores]);
  const entryFor = (rockId: string, source: string): SigEntry | undefined => {
    if (source !== "asteroid") return entries.find((item) => item.kind === "deposit" && item.key.replace(/-deposit$/, "") === oreId);
    return entries.find((item) => item.kind === "asteroid" && item.key === rockId);
  };
  const sc = t.mining.sigcard;

  return (
    <div className="stack">
      <div className="panel compact">
        <div className="pair">
          <label className="field">
            <span>{t.mining.clusters.ore}</span>
            <select value={oreId} onChange={(event) => setOreId(event.target.value)} data-testid="cluster-ore">
              <optgroup label={t.mining.clusters.shipOres}>
                {ores.shipOres.map((ore) => (
                  <option key={ore.id} value={ore.id}>
                    {ore.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t.mining.clusters.groundOres}>
                {ores.groundOres.map((ore) => (
                  <option key={ore.id} value={ore.id}>
                    {ore.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <div className="field">
            <span>{t.mining.clusters.where}</span>
            <div className="seg compact-seg">
              {(["space", "surface"] as const).map((id) => (
                <button key={id} type="button" aria-pressed={env === id} onClick={() => setEnv(id)} data-testid={`env-${id}`}>
                  {id === "space" ? t.mining.clusters.spaceShort : t.mining.clusters.surfaceShort}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="panel">
        <ClusterCards
          result={result}
          sizes={ores.clusterSizes}
          extra={(row) => {
            const entry = entryFor(row.rockId, row.source);
            const diff = difficultyOf(entry);
            if (!entry?.row && !diff) return <p className="note">{sc.noBand}</p>;
            return (
              <dl className="kv" data-testid="cluster-stats">
                <div>
                  <dt>{t.mining.signatures.resistance}</dt>
                  <dd className="num">{entry?.row ? `${entry.row.resMin}–${entry.row.resMax}%` : "—"}</dd>
                </div>
                <div>
                  <dt>{t.mining.signatures.instability}</dt>
                  <dd className="num">{entry?.row ? `${entry.row.instMin}–${entry.row.instMax}%` : "—"}</dd>
                </div>
                <div>
                  <dt>{t.mining.signatures.mass}</dt>
                  <dd className="num">{entry?.row ? `${num(entry.row.massMin, lang, 1)}–${num(entry.row.massMax, lang, 1)}` : "—"}</dd>
                </div>
                <div>
                  <dt>{sc.difficulty}</dt>
                  <dd>{diff ? sc.diff[diff] : "—"}</dd>
                </div>
              </dl>
            );
          }}
        />
      </div>
    </div>
  );
}
