import { useMemo, useState, type ReactNode } from "react";
import { holdOptions, type MiningCatalog } from "@shared/mining";
import type { OreCatalog, OreEnv, OreSignatureResult } from "@shared/ores";
import type { RefineryCatalog } from "@shared/refinery";
import { pickRefine, planRock, type RunMode } from "@shared/run";
import { money, num } from "../format";
import { useI18n, type Dict } from "../i18n";
import { addRefineryJob } from "../state/timersStore";


function minutesText(minutes: number, t: Dict, lang: "en" | "ru"): string {
  if (minutes <= 0) return "—";
  if (minutes < 1) return `${num(Math.max(1, Math.round(minutes * 60)), lang)} ${t.mining.crack.seconds}`;
  if (minutes < 60) return `${num(minutes, lang)} ${t.common.minutes}`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes - h * 60);
  return `${h} ${t.common.hours} ${m} ${t.common.minutes}`;
}

function textOf(table: object, id: string): string {
  return (table as Record<string, string>)[id] ?? id;
}

export function ClusterCards({
  result,
  sizes,
  extra,
}: {
  result: OreSignatureResult;
  sizes: number[];
  extra?: (row: OreSignatureResult["rows"][number]) => ReactNode;
}) {
  const { t, lang } = useI18n();
  const notes = t.mining.clusters.notes as Record<string, string>;
  const roles = t.mining.clusters.role as Record<string, string>;
  return (
    <div className="stack" data-testid="cluster-result">
      {result.notes.map((note) => (
        <p key={note} className="note">
          {notes[note] ?? note}
        </p>
      ))}
      {result.rows.map((row) => (
        <article key={`${row.role}-${row.rockId}`} className={`rockcard ${row.role}`} data-testid="cluster-card">
          <header>
            <strong>{row.rockName}</strong>
            <span className="tag">{roles[row.role]}</span>
            <span className="muted">
              {row.share ? `${row.share[0]}–${row.share[1]}% · ` : ""}
              {t.mining.clusters.base} {num(row.base, lang)}
            </span>
          </header>
          <div className="cells">
            {sizes.map((n, index) => {
              const cell = row.clusters[index];
              return (
                <div key={n} className={cell.rare ? "cell rare" : "cell"} title={cell.rare ? t.mining.clusters.rare : undefined}>
                  <small>{n}×</small>
                  <b className="num">
                    {num(cell.rs, lang)}
                    {cell.rare ? "*" : ""}
                  </b>
                </div>
              );
            })}
          </div>
          {extra ? extra(row) : null}
        </article>
      ))}
      {result.rows.some((row) => row.clusters.some((cell) => cell.rare)) ? <p className="note">* {t.mining.clusters.rare}</p> : null}
    </div>
  );
}

export function RunPage({
  catalog,
  refinery,
  ores,
}: {
  catalog: MiningCatalog;
  refinery: RefineryCatalog;
  ores: OreCatalog;
}) {
  const { t, lang } = useI18n();
  const ships = catalog.ships.filter((item) => item.id !== "roc-ds");
  const [shipId, setShipId] = useState("prospector");
  const [oreId, setOreId] = useState("quantainium");
  const [scuText, setScuText] = useState("32");
  const [mode, setMode] = useState<RunMode>("slow");
  const [stationId, setStationId] = useState("");
  const [stationOpen, setStationOpen] = useState(false);
  const [timerAdded, setTimerAdded] = useState(false);
  const [env, setEnv] = useState<OreEnv>("space");

  const ship = ships.find((item) => item.id === shipId) ?? ships[0];
  const [podId, setPodId] = useState("stock");
  const holds = holdOptions(ship);
  const hold0 = holds.find((option) => option.id === podId) ?? holds[0];
  const hold = hold0.scu;
  const scu = Number(scuText.replace(",", "."));
  const groundIds = new Set(ores.groundOres.map((item) => item.id));
  const isGround = groundIds.has(oreId);

  function pickShip(id: string) {
    const next = ships.find((item) => item.id === id);
    if (!next) return;
    setShipId(id);
    setPodId("stock");
    if (next.holdScu) setScuText(String(next.holdScu));
    if (next.role === "deposit" && !isGround) {
      setOreId("hadanite");
      setEnv("surface");
    } else if (next.role !== "deposit" && isGround) {
      setOreId("quantainium");
      setEnv("space");
    }
  }

  function pickOre(id: string) {
    setOreId(id);
    const ground = groundIds.has(id);
    setEnv(ground ? "surface" : "space");
    if (ground && ship.role !== "deposit") pickShipFor("roc");
    if (!ground && ship.role === "deposit") pickShipFor("prospector");
  }

  function pickPods(id: string) {
    const next = holds.find((option) => option.id === id);
    if (!next) return;
    if (!scuText.trim() || Math.abs(scu - hold) < 0.005) setScuText(String(next.scu));
    setPodId(id);
  }

  function pickShipFor(id: string) {
    setShipId(id);
    setPodId("stock");
    const next = ships.find((item) => item.id === id);
    if (next?.holdScu) setScuText(String(next.holdScu));
  }

  const rock = useMemo(() => planRock(ores, catalog, { oreId, shipId: ship.id }), [ores, catalog, oreId, ship.id]);
  const refine = useMemo(
    () => pickRefine(refinery, ores, { oreId, scu, mode, stationId: stationId || null }),
    [refinery, ores, oreId, scu, mode, stationId],
  );
  const signature = rock.signatures[env];
  const errorText = (code?: string) => (code ? (t.mining.run.errors as Record<string, string>)[code] ?? t.common.error : "");

  const primary = signature.rows[0];
  const gridSizes = ores.clusterSizes.filter((n) => n <= 6).slice(0, 6);
  const others = signature.rows.slice(1);
  const massNo = rock.ok && rock.noGadget && rock.noGadget.verdict !== "impossible" ? rock.noGadget.mass : 0;
  const massYes = rock.ok && rock.withGadget && rock.withGadget.verdict !== "impossible" ? rock.withGadget.mass : 0;
  const massMax = Math.max(massNo, massYes, 1);
  const fmtMass = (m: number) => (m ? num(m, lang, m < 100 ? 1 : 0) : "—");

  return (
    <div className="stack run">
      <div className="tgrid">
        <label className="tfield">
          <span className="tlabel">{t.mining.run.ore}</span>
          <select value={oreId} onChange={(event) => pickOre(event.target.value)} data-testid="run-ore">
            <optgroup label={t.mining.clusters.shipOres}>
              {ores.shipOres.map((ore) => (
                <option key={ore.id} value={ore.id}>
                  {ore.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={t.mining.run.groundGroup}>
              {ores.groundOres.map((ore) => (
                <option key={ore.id} value={ore.id}>
                  {ore.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="tfield">
          <span className="tlabel">{t.mining.run.ship}</span>
          <select value={ship.id} onChange={(event) => pickShip(event.target.value)} data-testid="run-ship">
            {ships.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="tfield">
          <span className="tlabel">{t.mining.run.holdShort}</span>
          <b className="tvalue amber" data-testid="run-hold">
            {num(hold, lang, hold % 1 ? 1 : 0)} <small>{t.common.scu}</small>
          </b>
          {holds.length > 1 ? (
            <div className="podchips" role="group" aria-label={t.mining.run.podsLabel}>
              {holds.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={option.id === hold0.id}
                  title={textOf(t.mining.run.pods, option.id) + " · " + option.count + "×" + option.podScu + " " + t.common.scu}
                  onClick={() => pickPods(option.id)}
                  data-testid={"pods-" + option.id}
                >
                  {option.scu}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <label className="tfield">
          <span className="tlabel">{t.mining.run.collectedShort}</span>
          <input type="text" inputMode="decimal" value={scuText} onChange={(event) => setScuText(event.target.value)} data-testid="run-scu" />
          {holds.length > 1 ? <span className="tsub">{textOf(t.mining.run.pods, hold0.id)} · {hold0.count}×{hold0.podScu}</span> : null}
        </label>
      </div>
      {/* 3D ship view shelved until every ship has a model (13.12.2026); component kept in components/Ship3D.tsx */}
      <div className="tmodes">
        {(["fast", "slow"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} data-testid={"mode-" + id} disabled={refine.noRefine}>
            {id === "fast" ? <IconPulse /> : <IconHourglass />}
            <span>{t.mining.run[id]}</span>
          </button>
        ))}
      </div>

      {refine.ok ? (
        <>
          <div className="tpanel amber hatch" data-testid="run-refine">
            <div className="thead">
              <IconCoins />
              <span>{t.mining.run.profit}</span>
            </div>
            <div className="tbig" data-testid="run-profit">
              {money(refine.net, lang)} <small>{t.common.auec}</small>
            </div>
            <div className="tline">
              {refine.noRefine ? t.mining.run.rawSale : t.mining.run.gross + " " + money(refine.gross, lang) + " − " + t.mining.run.fee + " " + money(refine.fee, lang)}
            </div>
          </div>
          <div className="tpanel cyan">
            <div className="thead">
              <IconCube />
              <span>{t.mining.run.yieldTitle}</span>
            </div>
            <div className="tbig" data-testid="run-scu-out">
              {num(refine.yieldScu, lang, 2)} <small>{t.common.scu}</small>
              <span className="tof">
                {t.mining.run.of} {num(refine.inputScu, lang, 2)}
              </span>
            </div>
            <div className="tline withbtn" data-testid="run-method">
              <span>
                <strong>{refine.noRefine ? t.mining.run.noMethod : textOf(t.mining.methods, refine.methodId ?? "")}</strong>
                {refine.noRefine ? " · " + t.mining.run.instant : " · " + (refine.stationName ?? "") + " · " + minutesText(refine.minutes, t, lang)}
              </span>
              {!refine.noRefine ? (
                <div className="ticon-group">
                  <button
                    type="button"
                    className="ghost sm"
                    data-testid="run-add-timer"
                    onClick={() => {
                      if (refine.stationId && refine.methodId) {
                        addRefineryJob(refinery, {
                          oreId,
                          stationId: refine.stationId,
                          methodId: refine.methodId,
                          scu: Math.max(1, scu),
                        });
                        setTimerAdded(true);
                        window.setTimeout(() => setTimerAdded(false), 2600);
                      }
                    }}
                  >
                    {timerAdded ? `✓ ${t.timers.addedToast}` : `⏱ ${t.timers.addFromCalc}`}
                  </button>
                  <button
                    type="button"
                    className="ticon"
                  onClick={() => setStationOpen((open) => !open)}
                  aria-expanded={stationOpen}
                  aria-label={stationOpen ? t.mining.run.hideStation : t.mining.run.changeStation}
                  title={stationOpen ? t.mining.run.hideStation : t.mining.run.changeStation}
                  data-testid="station-toggle"
                >
                  <IconStation />
                </button>
                </div>
              ) : null}
            </div>
            {!refine.noRefine && stationOpen ? (
              <label className="tfield inset">
                <span className="tlabel">{t.mining.run.station}</span>
                <select value={stationId} onChange={(event) => setStationId(event.target.value)} data-testid="run-station">
                  <option value="">{t.mining.run.stationAuto}</option>
                  {refinery.stations.map((station) => (
                    <option key={station.id} value={station.id}>
                      {station.name} · {station.system}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {refine.volatile ? <p className="warn">{t.mining.refine.volatile}</p> : null}
        </>
      ) : (
        <p className="warn">{refine.error === "bad-scu" ? t.mining.run.badScu : refine.error === "no-price" ? t.mining.run.noPrice : t.mining.run.noRefineryData}</p>
      )}

      <div className="tpanel" data-testid="run-maxrock">
        <div className="thead">
          <IconRock />
          <span>{t.mining.run.maxShort}</span>
        </div>
        {rock.ok ? (
          <>
            <div className="tmass">
              <b data-testid="max-no-gadget">{fmtMass(massNo)}</b>
              <span>/</span>
              <b data-testid="max-gadget">{fmtMass(massYes)}</b>
              <small>{t.mining.run.withGadgetShort}</small>
            </div>
            <div className="tprogress" aria-hidden="true">
              <i className="solid" style={{ width: (massNo / massMax) * 100 + "%" }} />
              <i className="extra" style={{ width: ((massYes - massNo) / massMax) * 100 + "%" }} />
            </div>
            <div className="tline">
              {rock.noGadget ? t.mining.verdict[rock.noGadget.verdict] + (rock.noGadget.verdict !== "impossible" ? " · " + minutesText(rock.noGadget.timeSec / 60, t, lang) : "") : ""}
              {" · "}
              {rock.gadgetHelps ? t.mining.run.gadgetHelps : t.mining.run.gadgetSame}
            </div>
            {rock.build ? (
              <dl className="tbuild" data-testid="run-build">
                <div>
                  <dt>{t.mining.crack.laser}</dt>
                  <dd>{rock.build.laserName}</dd>
                </div>
                <div>
                  <dt>{t.mining.advise.modules}</dt>
                  <dd>{rock.build.moduleNames.length ? rock.build.moduleNames.join(", ") : t.mining.advise.none}</dd>
                </div>
                <div>
                  <dt>{t.mining.advise.gadget}</dt>
                  <dd>{rock.build.gadgetName ?? t.mining.advise.none}</dd>
                </div>
                <div>
                  <dt>{t.mining.advise.cost}</dt>
                  <dd className="mono">
                    {money(rock.build.cost, lang)} {t.common.auec}
                  </dd>
                </div>
              </dl>
            ) : null}
          </>
        ) : (
          <p className="warn">{errorText(rock.error)}</p>
        )}
      </div>

      <div className="tsection">
        <div className="tsection-head">
          <IconPulse />
          <span>{t.mining.run.rsTitle}</span>
          <div className="tswitch">
            {(["space", "surface"] as const).map((id) => (
              <button key={id} type="button" aria-pressed={env === id} onClick={() => setEnv(id)} data-testid={"run-env-" + id} title={t.mining.clusters.env[id]}>
                {id === "space" ? t.mining.run.envSpace : t.mining.run.envSurface}
              </button>
            ))}
          </div>
        </div>
        {primary ? (
          <>
            <div className="tline">
              {primary.rockName} · {t.mining.clusters.base} <span className="mono">{num(primary.base, lang)}</span>
            </div>
            <div className="rsgrid" data-testid="cluster-result">
              {gridSizes.map((n) => {
                const index = ores.clusterSizes.indexOf(n);
                const cell = primary.clusters[index];
                return (
                  <div key={n} className={cell?.rare ? "rscard rare" : "rscard"} data-testid="cluster-card">
                    <Dots n={n} />
                    <div>
                      <small>x{n}</small>
                      <b>{cell ? num(cell.rs, lang) : "—"}</b>
                    </div>
                  </div>
                );
              })}
            </div>
            {others.length ? (
              <p className="note">
                {t.mining.run.alsoInCluster}:{" "}
                {others.map((row) => row.rockName + " (" + t.mining.clusters.base + " " + num(row.base, lang) + ")").join(", ")}
              </p>
            ) : null}
          </>
        ) : (
          <p className="note">{signature.notes.map((note) => textOf(t.mining.clusters.notes, note)).join(" ")}</p>
        )}
      </div>
    </div>
  );
}

function Dots({ n }: { n: number }) {
  const cols = 3;
  const rows = Math.ceil(Math.max(n, 1) / cols);
  return (
    <svg className="dots" viewBox={"0 0 22 " + (rows * 7 + 1)} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <circle key={i} cx={4 + (i % cols) * 7} cy={4 + Math.floor(i / cols) * 7} r="2.2" />
      ))}
    </svg>
  );
}

const svgProps = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
function IconPulse() {
  return (
    <svg {...svgProps} className="ico">
      <path d="M2 12h4l2-5 3 10 3-8 2 3h6" />
    </svg>
  );
}
function IconHourglass() {
  return (
    <svg {...svgProps} className="ico">
      <path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9" />
    </svg>
  );
}
function IconCoins() {
  return (
    <svg {...svgProps} className="ico">
      <ellipse cx="9" cy="6" rx="6" ry="2.5" />
      <path d="M3 6v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V6M3 10v4c0 1.4 2.7 2.5 6 2.5M15 12.5c3.3 0 6 1.1 6 2.5s-2.7 2.5-6 2.5-6-1.1-6-2.5M9 15v3c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-3" />
    </svg>
  );
}
function IconCube() {
  return (
    <svg {...svgProps} className="ico">
      <path d="M12 2 21 7v10l-9 5-9-5V7z M3 7l9 5 9-5M12 12v10" />
    </svg>
  );
}
function IconRock() {
  return (
    <svg {...svgProps} className="ico">
      <path d="M4 15 7 7l6-3 6 4 2 7-5 5H9z M7 7l4 5 8-4M11 12l-2 8M11 12l10 3" />
    </svg>
  );
}
function IconStation() {
  return (
    <svg {...svgProps} className="ico">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
