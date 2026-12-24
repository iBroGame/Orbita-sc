import { useMemo, useState } from "react";
import type { MiningCatalog, SignatureRow } from "@shared/mining";
import { oreName, type OreCatalog } from "@shared/ores";
import { num } from "../format";
import { useI18n } from "../i18n";

export interface SigEntry {
  key: string;
  name: string;
  kind: "asteroid" | "deposit";
  /** Legacy community bands, or null when only the cluster model has data. */
  row: SignatureRow | null;
  /** Base RS of one rock in the cluster model (ores.json), when known. */
  base: number | null;
  clusterMax: number | null;
  resistanceMod: number | null;
  instabilityMod: number | null;
  share: [number, number] | null;
  groundClass: "hand" | "roc" | null;
}

export function buildEntries(catalog: MiningCatalog, ores: OreCatalog): SigEntry[] {
  const entries: SigEntry[] = [];
  const seen = new Set<string>();
  const title = (id: string) =>
    id
      .replace(/-deposit$/, "")
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  for (const row of catalog.signatures) {
    const baseId = row.id.replace(/-deposit$/, "");
    const shipOre = ores.shipOres.find((ore) => ore.id === baseId);
    const groundOre = ores.groundOres.find((ore) => ore.id === baseId);
    entries.push({
      key: row.id,
      name: row.id === "inert" ? "" : shipOre?.name ?? groundOre?.name ?? title(row.id),
      kind: row.kind,
      row,
      base: row.kind === "asteroid" && shipOre ? shipOre.rs : groundOre ? ores.ground[groundOre.class] : null,
      clusterMax: shipOre?.maxCluster ?? null,
      resistanceMod: shipOre?.resistance ?? null,
      instabilityMod: shipOre?.instability ?? null,
      share: shipOre?.primaryShare ?? null,
      groundClass: groundOre?.class ?? null,
    });
    seen.add(`${row.kind}:${baseId}`);
  }
  for (const ore of ores.shipOres) {
    if (seen.has(`asteroid:${ore.id}`)) continue;
    entries.push({
      key: ore.id,
      name: ore.name,
      kind: "asteroid",
      row: null,
      base: ore.rs,
      clusterMax: ore.maxCluster,
      resistanceMod: ore.resistance,
      instabilityMod: ore.instability,
      share: ore.primaryShare,
      groundClass: null,
    });
  }
  for (const ore of ores.groundOres) {
    if (seen.has(`deposit:${ore.id}`)) continue;
    entries.push({
      key: ore.id,
      name: ore.name,
      kind: "deposit",
      row: null,
      base: ores.ground[ore.class],
      clusterMax: null,
      resistanceMod: null,
      instabilityMod: null,
      share: null,
      groundClass: ore.class,
    });
  }
  return entries;
}

/** Does the scanner reading match this entry: inside the legacy band, or a multiple of the base RS? */
export function matchesRs(entry: SigEntry, rs: number): boolean {
  if (entry.row && rs >= entry.row.rsMin && rs <= entry.row.rsMax) return true;
  if (entry.base) {
    const ratio = rs / entry.base;
    const n = Math.round(ratio);
    if (n >= 1 && n <= 12 && Math.abs(rs - n * entry.base) < 0.5) return true;
  }
  return false;
}

export function clusterCount(entry: SigEntry, rs: number): number | null {
  if (!entry.base) return null;
  const ratio = rs / entry.base;
  const n = Math.round(ratio);
  return n >= 1 && n <= 12 && Math.abs(rs - n * entry.base) < 0.5 ? n : null;
}

export function SignatureCard({
  entry,
  ores,
  matchRs,
}: {
  entry: SigEntry;
  ores: OreCatalog;
  matchRs?: number | null;
}) {
  const { t, lang } = useI18n();
  const s = t.mining.sigcard;
  const shipOre = ores.shipOres.find((ore) => ore.name === entry.name);
  const secondary = shipOre?.secondary ?? [];
  const foundIn = shipOre
    ? ores.shipOres.filter((rock) => rock.secondary.some((item) => item.id === shipOre.id)).map((rock) => rock.name)
    : [];
  const count = matchRs ? clusterCount(entry, matchRs) : null;
  return (
    <article className="panel sigcard" data-testid="sig-card">
      <header className="sigcard-head">
        <h2>{entry.name || t.mining.inert}</h2>
        <span className="tag">{t.mining.signatures[entry.kind]}</span>
        {entry.groundClass ? <span className="tag">{entry.groundClass === "roc" ? "ROC" : "FPS"}</span> : null}
      </header>
      {count ? (
        <p className="note">
          {s.matchCluster}: {count}×
        </p>
      ) : null}
      <dl className="kv">
        <div>
          <dt>{s.base}</dt>
          <dd className="num">{entry.base ? num(entry.base, lang) : "—"}</dd>
        </div>
        <div>
          <dt>{s.band}</dt>
          <dd className="num">{entry.row ? `${num(entry.row.rsMin, lang)}–${num(entry.row.rsMax, lang)}` : "—"}</dd>
        </div>
        <div>
          <dt>{t.mining.signatures.resistance}</dt>
          <dd className="num">
            {entry.row ? `${entry.row.resMin}–${entry.row.resMax}%` : "—"}
            {entry.resistanceMod != null ? <small className="muted"> ({s.index} {entry.resistanceMod})</small> : null}
          </dd>
        </div>
        <div>
          <dt>{t.mining.signatures.instability}</dt>
          <dd className="num">
            {entry.row ? `${entry.row.instMin}–${entry.row.instMax}%` : "—"}
            {entry.instabilityMod != null ? <small className="muted"> ({s.index} {num(entry.instabilityMod, lang)})</small> : null}
          </dd>
        </div>
        <div>
          <dt>{t.mining.signatures.mass}</dt>
          <dd className="num">{entry.row ? `${num(entry.row.massMin, lang, 1)}–${num(entry.row.massMax, lang, 1)}` : "—"}</dd>
        </div>
        <div>
          <dt>{s.where}</dt>
          <dd>{entry.kind === "asteroid" ? s.space : s.surface}</dd>
        </div>
        {entry.share ? (
          <div>
            <dt>{s.primaryShare}</dt>
            <dd className="num">
              {entry.share[0]}–{entry.share[1]}%
            </dd>
          </div>
        ) : null}
        {entry.clusterMax ? (
          <div>
            <dt>{s.maxCluster}</dt>
            <dd className="num">{entry.clusterMax}</dd>
          </div>
        ) : null}
      </dl>
      {secondary.length ? (
        <p className="note">
          {s.secondary}: {secondary.map((item) => `${oreName(ores, item.id)} ${item.share[0]}–${item.share[1]}%`).join(", ")}
        </p>
      ) : null}
      {foundIn.length ? (
        <p className="note">
          {s.foundIn}: {foundIn.join(", ")}
        </p>
      ) : null}
      {!entry.row ? <p className="note">{s.noBand}</p> : null}
    </article>
  );
}

export function Signatures({ catalog, ores }: { catalog: MiningCatalog; ores: OreCatalog }) {
  const { t } = useI18n();
  const entries = useMemo(() => buildEntries(catalog, ores), [catalog, ores]);
  const [selected, setSelected] = useState("quantainium");
  const [query, setQuery] = useState("");
  const raw = query.trim().replace(/[\s,.]/g, "");
  const rs = /^\d+$/.test(raw) ? Number(raw) : null;
  const matches = rs ? entries.filter((entry) => matchesRs(entry, rs)) : [];
  const current = entries.find((entry) => entry.key === selected) ?? entries[0];
  const groups: Array<["asteroid" | "deposit", SigEntry[]]> = [
    ["asteroid", entries.filter((entry) => entry.kind === "asteroid")],
    ["deposit", entries.filter((entry) => entry.kind === "deposit")],
  ];
  return (
    <div className="stack">
      <div className="panel compact">
        <div className="pair">
          <label className="field">
            <span>{t.mining.sigcard.pick}</span>
            <select value={current.key} onChange={(event) => setSelected(event.target.value)} data-testid="sig-select">
              {groups.map(([kind, list]) => (
                <optgroup key={kind} label={t.mining.signatures[kind]}>
                  {list.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.name || t.mining.inert}
                      {entry.key.endsWith("-deposit") ? ` · ${t.mining.signatures.deposit}` : ""}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.mining.sigcard.rsSearch}</span>
            <input
              type="search"
              inputMode="numeric"
              value={query}
              placeholder={t.mining.sigcard.rsHint}
              onChange={(event) => setQuery(event.target.value)}
              data-testid="sig-rs"
            />
          </label>
        </div>
      </div>
      {rs ? (
        <div className="stack" data-testid="sig-matches">
          <p className="note">
            {t.mining.sigcard.matches}: {matches.length}
          </p>
          {matches.length === 0 ? <p>{t.mining.signatures.empty}</p> : null}
          {matches.map((entry) => (
            <SignatureCard key={entry.key} entry={entry} ores={ores} matchRs={rs} />
          ))}
        </div>
      ) : (
        <SignatureCard entry={current} ores={ores} />
      )}
    </div>
  );
}
