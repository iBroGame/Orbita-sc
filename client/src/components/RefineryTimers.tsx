import { useState } from "react";
import type { RefineryCatalog } from "@shared/refinery";
import { formatCountdown, getJobProgress, sortRefineryJobs } from "@shared/timers";
import { money, num } from "../format";
import { useI18n } from "../i18n";
import { addRefineryJob, playSoftChime, removeRefineryJob, useRefineryTimers } from "../state/timersStore";

export function RefineryTimers({
  refinery,
  defaultOreId = "quantainium",
  defaultStationId = "arc-l1",
  defaultMethodId = "dinyx",
  defaultScu = 32,
}: {
  refinery: RefineryCatalog;
  defaultOreId?: string;
  defaultStationId?: string;
  defaultMethodId?: string;
  defaultScu?: number;
}) {
  const { t, lang } = useI18n();
  const { jobs, now, activeCount, readyCount, notifyEnabled, setNotifyEnabled } = useRefineryTimers();
  const [stationId, setStationId] = useState(defaultStationId);
  const [oreId, setOreId] = useState(defaultOreId);
  const [methodId, setMethodId] = useState(defaultMethodId);
  const [scu, setScu] = useState(defaultScu);
  const [manualMode, setManualMode] = useState(false);
  const [manualHours, setManualHours] = useState(2);
  const [manualMins, setManualMins] = useState(30);
  const [denied, setDenied] = useState(false);

  async function toggleNotify() {
    if (notifyEnabled) {
      setNotifyEnabled(false);
      return;
    }
    setDenied(false);
    if (typeof Notification !== "undefined") {
      try {
        const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (perm === "denied") setDenied(true);
      } catch {
        // ignore
      }
    }
    setNotifyEnabled(true);
    playSoftChime();
  }

  function handleAdd() {
    const manualMinutes = manualMode ? Math.max(1, manualHours * 60 + manualMins) : undefined;
    addRefineryJob(refinery, {
      oreId,
      stationId,
      methodId,
      scu: Math.max(1, scu),
      manualMinutes,
    });
  }

  const sorted = sortRefineryJobs(jobs, now);
  const methodsMap = t.mining.methods as Record<string, string>;

  return (
    <div className="panel stack timer-panel" data-testid="refinery-timers">
      <div className="timer-head">
        <div>
          <p className="kicker">{t.timers.kicker}</p>
          <h2 className="section-title">{t.timers.title}</h2>
        </div>
        <div className="timer-actions">
          <button
            type="button"
            className={notifyEnabled ? "ghost is-on" : "ghost"}
            data-testid="timer-notify-btn"
            onClick={() => void toggleNotify()}
          >
            {notifyEnabled ? `🔔 ${t.timers.notifyOn}` : `🔕 ${t.timers.notifyOff}`}
          </button>
          <button type="button" className="ghost" onClick={() => playSoftChime()}>
            {t.timers.testChime}
          </button>
        </div>
      </div>

      {denied ? <p className="note">{t.timers.notifyDenied}</p> : null}

      <div className="timer-counts">
        <span className="chip cyan">
          {t.timers.activeCount}: <b className="mono">{activeCount}</b>
        </span>
        <span className={readyCount > 0 ? "chip ready" : "chip"}>
          {t.timers.readyCount}: <b className="mono">{readyCount}</b>
        </span>
      </div>

      <div className="timer-form">
        <label className="field">
          <span>{t.timers.station}</span>
          <select value={stationId} onChange={(e) => setStationId(e.target.value)} data-testid="timer-station">
            {refinery.stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.system}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.timers.ore}</span>
          <select value={oreId} onChange={(e) => setOreId(e.target.value)} data-testid="timer-ore">
            {refinery.ores.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.timers.method}</span>
          <select value={methodId} onChange={(e) => setMethodId(e.target.value)} data-testid="timer-method">
            {refinery.methods.map((m) => (
              <option key={m.id} value={m.id}>
                {methodsMap[m.id] ?? m.id}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t.timers.scu}</span>
          <input
            type="number"
            min={1}
            max={2000}
            value={scu}
            onChange={(e) => setScu(Math.max(1, Number(e.target.value) || 1))}
            data-testid="timer-scu"
          />
        </label>
      </div>

      <div className="timer-mode-row">
        <div className="seg grid2" role="group">
          <button type="button" aria-pressed={!manualMode} onClick={() => setManualMode(false)}>
            {t.timers.modeAuto}
          </button>
          <button type="button" aria-pressed={manualMode} onClick={() => setManualMode(true)}>
            {t.timers.modeManual}
          </button>
        </div>
        {manualMode ? (
          <div className="pair">
            <label className="field">
              <span>{t.timers.hours}</span>
              <input
                type="number"
                min={0}
                max={96}
                value={manualHours}
                onChange={(e) => setManualHours(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
            <label className="field">
              <span>{t.timers.minutes}</span>
              <input
                type="number"
                min={0}
                max={59}
                value={manualMins}
                onChange={(e) => setManualMins(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
              />
            </label>
          </div>
        ) : null}
        <button type="button" className="primary" onClick={handleAdd} data-testid="timer-start-btn">
          + {t.timers.addOrder}
        </button>
      </div>

      {sorted.length === 0 ? (
        <p className="note">{t.timers.empty}</p>
      ) : (
        <div className="timer-list">
          {sorted.map((job) => {
            const prog = getJobProgress(job, now);
            const isReady = prog.status === "ready";
            return (
              <div key={job.id} className={isReady ? "timer-card is-ready" : "timer-card"} data-testid="timer-card">
                <div className="timer-card-top">
                  <div>
                    <div className="timer-card-title">
                      <b>{job.oreName}</b>
                      <span className="mono">{num(job.scu, lang, 0)} SCU</span>
                      <span className="sys-tag">{job.system}</span>
                    </div>
                    <div className="note">
                      {job.stationName} · {methodsMap[job.methodId] ?? job.methodId}
                    </div>
                  </div>
                  <div className="timer-card-clock">
                    <span className={isReady ? "status-pill ready" : "status-pill running"}>
                      {isReady ? t.timers.statusReady : t.timers.statusRunning}
                    </span>
                    <b className="mono timer-countdown">{isReady ? "00:00:00" : formatCountdown(prog.remainingMs)}</b>
                  </div>
                </div>
                <div className="timer-bar" aria-hidden="true">
                  <i style={{ width: `${Math.round(prog.progress * 100)}%` }} />
                </div>
                <div className="timer-card-foot">
                  <span className="note">
                    {t.timers.yield}: <b className="mono">{num(job.yieldScu, lang, 1)} SCU</b> · {t.timers.estNet}:{" "}
                    <b className="mono">{money(job.net, lang)} {t.common.auec}</b>
                  </span>
                  <button type="button" className="ghost sm" onClick={() => removeRefineryJob(job.id)}>
                    {isReady ? `✓ ${t.timers.collect}` : t.timers.remove}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
