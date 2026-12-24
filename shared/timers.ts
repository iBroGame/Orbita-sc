import { refineOre, type RefineryCatalog } from "./refinery";

export interface RefineryJob {
  id: string;
  oreId: string;
  oreName: string;
  stationId: string;
  stationName: string;
  system: string;
  methodId: string;
  scu: number;
  yieldScu: number;
  net: number;
  fee: number;
  durationMinutes: number;
  startedAt: number;
  endsAt: number;
  notified?: boolean;
}

export interface CreateJobInput {
  oreId: string;
  stationId: string;
  methodId: string;
  scu: number;
  manualMinutes?: number;
  nowMs?: number;
  id?: string;
}

export interface JobProgress {
  remainingMs: number;
  elapsedMs: number;
  progress: number;
  status: "running" | "ready";
}

export function createRefineryJob(
  catalog: RefineryCatalog,
  input: CreateJobInput,
): { ok: true; job: RefineryJob } | { ok: false; error: string } {
  const calc = refineOre(catalog, {
    oreId: input.oreId,
    stationId: input.stationId,
    methodId: input.methodId,
    scu: input.scu,
  });
  if (!calc.ok) {
    return { ok: false, error: calc.error ?? "invalid-input" };
  }

  const station = catalog.stations.find((s) => s.id === input.stationId);
  const durationMinutes =
    input.manualMinutes != null && Number.isFinite(input.manualMinutes) && input.manualMinutes > 0
      ? Math.round(input.manualMinutes * 10) / 10
      : Math.max(0.1, calc.minutes);

  const startedAt = input.nowMs ?? Date.now();
  const endsAt = startedAt + Math.round(durationMinutes * 60_000);
  const id = input.id ?? `job-${startedAt}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    ok: true,
    job: {
      id,
      oreId: calc.oreId,
      oreName: calc.oreName,
      stationId: calc.stationId,
      stationName: calc.stationName,
      system: station?.system ?? "Stanton",
      methodId: calc.methodId,
      scu: calc.inputScu,
      yieldScu: calc.yieldScu,
      net: calc.net,
      fee: calc.fee,
      durationMinutes,
      startedAt,
      endsAt,
      notified: false,
    },
  };
}

export function getJobProgress(job: RefineryJob, nowMs: number): JobProgress {
  const totalMs = Math.max(1, job.endsAt - job.startedAt);
  const elapsedMs = Math.max(0, nowMs - job.startedAt);
  const remainingMs = Math.max(0, job.endsAt - nowMs);
  const progress = Math.min(1, Math.max(0, elapsedMs / totalMs));
  return {
    remainingMs,
    elapsedMs,
    progress,
    status: remainingMs <= 0 ? "ready" : "running",
  };
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function sortRefineryJobs(jobs: RefineryJob[], nowMs: number): RefineryJob[] {
  return [...jobs].sort((a, b) => {
    const pa = getJobProgress(a, nowMs);
    const pb = getJobProgress(b, nowMs);
    if (pa.status !== pb.status) return pa.status === "ready" ? -1 : 1;
    return pa.remainingMs - pb.remainingMs;
  });
}
