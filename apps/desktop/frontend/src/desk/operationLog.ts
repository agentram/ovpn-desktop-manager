import type { Job } from "./api";

// Core reports a job's steps and their states, but nothing inside a step yet
// (agentram/xraykeeper#108). Desk keeps what it observes while it polls: when the job
// and each server's step changed state. That is the progress log of the panel
// and the source of each step's elapsed time.

export interface LogEntry {
  /** Milliseconds since the epoch when Desk first saw this state. */
  at: number;
  /** The server of a step; absent for the job itself. */
  target?: string;
  state: string;
  code?: string;
}

const activeStates = new Set(["queued", "running"]);
export const stepActiveStates = new Set(["backing_up", "applying", "running"]);
const LOG_LIMIT = 200;
const JOB_LIMIT = 100;

function time(value: string | undefined, fallback: number) {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * When a change Desk sees in this poll happened: now, or no later than the
 * job's end when the job has finished (a late poll does not move steps past it).
 */
function seenAt(job: Job, now: number) {
  return activeStates.has(job.state) ? now : Math.min(now, time(job.finishedAt, now));
}

/**
 * The entries a new observation of a job adds. A job seen for the first time
 * starts its log at its own start time, with the states its steps have reached.
 */
export function observeJob(before: Job | undefined, after: Job, now: number): LogEntry[] {
  const entries: LogEntry[] = [];
  if (!before) {
    entries.push({ at: time(after.startedAt, now), state: after.state === "queued" ? "queued" : "running" });
    const stepAt = seenAt(after, now);
    for (const step of after.steps)
      if (step.state !== "queued") entries.push({ at: stepAt, target: step.target.name, state: step.state, code: step.code });
    if (!activeStates.has(after.state))
      entries.push({ at: time(after.finishedAt, now), state: after.state, code: after.code });
    return entries;
  }
  const previous = new Map(before.steps.map((step) => [step.target.id, step]));
  const stepAt = seenAt(after, now);
  for (const step of after.steps) {
    const old = previous.get(step.target.id);
    if (old?.state !== step.state || old?.code !== step.code)
      entries.push({ at: stepAt, target: step.target.name, state: step.state, code: step.code });
  }
  if (before.state !== after.state || before.code !== after.code) {
    // A start comes before the steps seen with it; an end comes after them.
    if (activeStates.has(after.state)) entries.unshift({ at: now, state: after.state, code: after.code });
    else entries.push({ at: time(after.finishedAt, now), state: after.state, code: after.code });
  }
  return entries;
}

export interface OperationLog {
  /** The last observation of every job Desk followed while it ran. */
  jobs: Map<string, Job>;
  entries: Map<string, LogEntry[]>;
  /** The end (finishedAt) last reported for each job. */
  reported: Map<string, string | undefined>;
}

export function emptyLog(): OperationLog {
  return { jobs: new Map(), entries: new Map(), reported: new Map() };
}

/**
 * Records a poll of the job list. Only jobs seen while active are followed:
 * an operation that finished before Desk started has no observed timeline.
 * Returns the jobs that finished since the previous poll.
 */
export function observeJobs(log: OperationLog, jobs: Job[], now: number): { changed: boolean; finished: Job[] } {
  let changed = false;
  const finished: Job[] = [];
  for (const job of jobs) {
    const before = log.jobs.get(job.id);
    if (!before && !activeStates.has(job.state)) continue;
    const added = observeJob(before, job, now);
    log.jobs.set(job.id, job);
    if (!added.length) continue;
    changed = true;
    const list = [...(log.entries.get(job.id) ?? []), ...added];
    log.entries.set(job.id, list.slice(-LOG_LIMIT));
    // A run ends once: a stale copy of a finished job (a late start response
    // reordered with a poll) does not report the same end again.
    if (before && activeStates.has(before.state) && !activeStates.has(job.state) && log.reported.get(job.id) !== job.finishedAt) {
      log.reported.set(job.id, job.finishedAt);
      finished.push(job);
    }
  }
  // Keep the logs of the most recent operations; the oldest finished ones go first.
  for (const [id, job] of log.jobs) {
    if (log.jobs.size <= JOB_LIMIT) break;
    if (activeStates.has(job.state)) continue;
    log.jobs.delete(id);
    log.entries.delete(id);
    log.reported.delete(id);
  }
  return { changed, finished };
}

/** Elapsed whole seconds as m:ss, or h:mm:ss past an hour. */
export function elapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** When the job started, and when it finished or now while it runs. */
export function jobDuration(job: Job, now: number): number {
  const start = time(job.startedAt, now);
  const end = activeStates.has(job.state) ? now : time(job.finishedAt, now);
  return Math.max(0, end - start);
}

/** When Desk saw a step reach its current state, from the log. */
export function stepSince(entries: LogEntry[] | undefined, target: string, state: string): number | undefined {
  if (!entries) return undefined;
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index];
    if (entry.target === target) return entry.state === state ? entry.at : undefined;
  }
  return undefined;
}

const stepWeight: Record<string, number> = { queued: 0, backing_up: 0.25, applying: 0.5, running: 0.5 };

/**
 * How far the job is, from 0 to 1, counting each finished step as one and a
 * running step by its phase. A single-step job still moves while it runs.
 */
export function jobFraction(job: Job): number {
  if (!job.steps.length) return activeStates.has(job.state) ? 0 : 1;
  const done = job.steps.reduce((sum, step) => sum + (stepWeight[step.state] ?? 1), 0);
  return Math.min(1, done / job.steps.length);
}
