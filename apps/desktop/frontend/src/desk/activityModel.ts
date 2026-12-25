import type { Job } from "./api";

export type ActivityFilter = "all" | "attention" | "changes" | "checks" | "dismissed";
/** Filters always shown; "dismissed" is offered only when something was dismissed. */
export const activityFilters: ActivityFilter[] = ["all", "attention", "changes", "checks"];

const attentionStates = new Set(["failed", "partial", "blocked", "recovery_required"]);

export function needsAttention(job: Job): boolean {
  return attentionStates.has(job.state);
}

/** A finished operation that needs attention can be dismissed from the list on this computer. */
export function canDismiss(job: Job): boolean {
  return needsAttention(job);
}

const createActions = new Set(["user.add", "user.subscription.create"]);

/**
 * What a finished operation offers next. A user create that failed with
 * APPLY_UNVERIFIED (agentram/xraykeeper#105) created no user: Core 1.19.1 asks to
 * create it again, not to resume the old job.
 */
export function followUp(job: Job): "resume" | "recreate" | null {
  if (job.state === "succeeded" || job.state === "queued" || job.state === "running") return null;
  if (createActions.has(job.action) && job.code === "APPLY_UNVERIFIED") return "recreate";
  return "resume";
}

/**
 * Filters operations. `reads` holds the catalog actions that change nothing;
 * an action missing from the catalog counts as a change. Dismissed operations
 * show only under "dismissed".
 */
export function filterJobs(
  jobs: Job[],
  filter: ActivityFilter,
  reads: Set<string>,
  dismissed: ReadonlySet<string> = new Set(),
) {
  const counts: Record<ActivityFilter, number> = { all: 0, attention: 0, changes: 0, checks: 0, dismissed: 0 };
  const rows = jobs.filter((job) => {
    if (dismissed.has(job.id)) {
      counts.dismissed++;
      return filter === "dismissed";
    }
    counts.all++;
    const attention = needsAttention(job);
    const check = reads.has(job.action);
    if (attention) counts.attention++;
    if (check) counts.checks++;
    else counts.changes++;
    if (filter === "dismissed") return false;
    return filter === "all" || (filter === "attention" ? attention : filter === "checks" ? check : !check);
  });
  return { rows, counts };
}

export type DayKey = "today" | "yesterday" | string;

/** Groups operations, newest first, by UTC calendar day of their start. */
export function groupByDay(jobs: Job[], now: Date = new Date()): { day: DayKey; jobs: Job[] }[] {
  const day = (value: Date) => value.toISOString().slice(0, 10);
  const today = day(now);
  const yesterday = day(new Date(now.getTime() - 86_400_000));
  const groups: { day: DayKey; jobs: Job[] }[] = [];
  const sorted = [...jobs].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  for (const job of sorted) {
    const started = new Date(job.startedAt);
    const raw = Number.isNaN(started.getTime()) ? "" : day(started);
    const key = raw === today ? "today" : raw === yesterday ? "yesterday" : raw;
    const last = groups[groups.length - 1];
    if (last?.day === key) last.jobs.push(job);
    else groups.push({ day: key, jobs: [job] });
  }
  return groups;
}

const DISMISSED_KEY = "xraykeeper-desk.dismissed-operations";
const DISMISSED_LIMIT = 500;

/** Operation ids dismissed from Activity on this computer. */
export function loadDismissed(storage: Pick<Storage, "getItem"> = localStorage): Set<string> {
  try {
    const ids: unknown = JSON.parse(storage.getItem(DISMISSED_KEY) ?? "[]");
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveDismissed(ids: ReadonlySet<string>, storage: Pick<Storage, "setItem"> = localStorage) {
  try {
    storage.setItem(DISMISSED_KEY, JSON.stringify([...ids].slice(-DISMISSED_LIMIT)));
  } catch {
    // Storage may be full or unavailable; dismissing then lasts until Desk closes.
  }
}
