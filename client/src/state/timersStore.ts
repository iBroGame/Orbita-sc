import { useEffect, useState } from "react";
import type { RefineryCatalog } from "@shared/refinery";
import { createRefineryJob, getJobProgress, type CreateJobInput, type RefineryJob } from "@shared/timers";

const STORAGE_KEY = "orbita:refinery-timers:v1";
const NOTIFY_KEY = "orbita:refinery-notify:v1";

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  for (const fn of listeners) fn();
}

export function loadJobs(): RefineryJob[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RefineryJob[]) : [];
  } catch {
    return [];
  }
}

export function saveJobs(jobs: RefineryJob[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
  } catch {
    // ignore storage quota errors
  }
  emit();
}

export function addRefineryJob(catalog: RefineryCatalog, input: CreateJobInput): RefineryJob | null {
  const res = createRefineryJob(catalog, input);
  if (!res.ok) return null;
  const next = [res.job, ...loadJobs()];
  saveJobs(next);
  return res.job;
}

export function removeRefineryJob(id: string) {
  saveJobs(loadJobs().filter((j) => j.id !== id));
}

export function markJobNotified(id: string) {
  const jobs = loadJobs();
  let changed = false;
  const next = jobs.map((j) => {
    if (j.id === id && !j.notified) {
      changed = true;
      return { ...j, notified: true };
    }
    return j;
  });
  if (changed) saveJobs(next);
}

export function loadNotifyPref(): boolean {
  try {
    return localStorage.getItem(NOTIFY_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveNotifyPref(enabled: boolean) {
  try {
    localStorage.setItem(NOTIFY_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
  emit();
}

export function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [587.33, 880]; // D5 -> A5 soft sci-fi chime
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.45);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // ignore audio block
  }
}

export function useRefineryTimers() {
  const [jobs, setJobs] = useState<RefineryJob[]>(() => loadJobs());
  const [now, setNow] = useState(() => Date.now());
  const [notifyEnabled, setNotifyEnabled] = useState(() => loadNotifyPref());

  useEffect(() => {
    const onChange = () => {
      setJobs(loadJobs());
      setNotifyEnabled(loadNotifyPref());
    };
    listeners.add(onChange);
    window.addEventListener("storage", onChange);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onChange);
      window.clearInterval(id);
    };
  }, []);

  // Trigger completion alert when a running job crosses into ready state
  useEffect(() => {
    if (!notifyEnabled) return;
    for (const job of jobs) {
      if (job.notified) continue;
      const prog = getJobProgress(job, now);
      if (prog.status === "ready") {
        markJobNotified(job.id);
        playSoftChime();
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            new Notification(`Orbita · ${job.stationName}`, {
              body: `${job.oreName} (${job.yieldScu} SCU) — READY FOR PICKUP`,
            });
          } catch {
            // ignore
          }
        }
      }
    }
  }, [jobs, now, notifyEnabled]);

  const readyCount = jobs.filter((j) => getJobProgress(j, now).status === "ready").length;
  const activeCount = jobs.length - readyCount;

  return {
    jobs,
    now,
    activeCount,
    readyCount,
    notifyEnabled,
    setNotifyEnabled: (v: boolean) => saveNotifyPref(v),
  };
}
