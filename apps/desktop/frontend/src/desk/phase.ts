import type { Job } from "./api.ts";
import { fill, phaseCopy, phaseName } from "./strings/index.ts";
import type { Language } from "./strings/index.ts";
import { elapsed } from "./operationLog.ts";

export interface Phase {
  server?: string;
  step: string;
  /** When the step started, in ms. */
  since: number;
  /** The attempt running now, when an earlier one failed. */
  attempt?: number;
}

const active = new Set(["queued", "running"]);

/**
 * What the operation is doing right now, from Core's in-step events: the step that started
 * last and has not ended. A worker without `operations.progress` sends no events, and an
 * ended job has nothing in progress: both give undefined, and the panel keeps naming steps.
 */
export function currentPhase(job: Job): Phase | undefined {
  if (!active.has(job.state) || !job.progress?.length) return undefined;
  const open = new Map<string, Phase>();
  for (const event of job.progress) {
    const key = `${event.server ?? ""}\u0000${event.step}`;
    const at = Date.parse(event.at);
    if (event.state === "started") {
      open.delete(key);
      open.set(key, { server: event.server || undefined, step: event.step, since: Number.isNaN(at) ? Date.now() : at });
    } else if (event.state === "retrying") {
      // The next attempt runs in the same step; its time counts from the step's start.
      const phase = open.get(key) ?? { server: event.server || undefined, step: event.step, since: Number.isNaN(at) ? Date.now() : at };
      open.delete(key);
      open.set(key, { ...phase, attempt: (event.attempt ?? 1) + 1 });
    } else {
      open.delete(key);
    }
  }
  return [...open.values()].at(-1);
}

/**
 * What the operation is doing right now and for how long, from Core's in-step events:
 * "Backing up the server on germany-1 · 0:06". Empty when the worker sends none.
 */
export function phaseLine(job: Job, language: Language, now: number) {
  const phase = currentPhase(job);
  if (!phase) return "";
  const copy = phaseCopy(language);
  const name = phaseName(phase.step, language);
  const what = phase.server ? fill(copy.on, { phase: name, server: phase.server }) : name;
  const parts = [what, elapsed(Math.max(0, now - phase.since))];
  if (phase.attempt) parts.push(fill(copy.attempt, { n: phase.attempt }));
  return parts.join(" · ");
}
