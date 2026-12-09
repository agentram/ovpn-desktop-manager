import type { Job } from "./api";

export type ActivityFilter = "all" | "attention" | "changes" | "checks";
export const activityFilters: ActivityFilter[] = ["all", "attention", "changes", "checks"];

const attentionStates = new Set(["failed", "partial", "blocked", "recovery_required"]);

export function needsAttention(job: Job): boolean {
  return attentionStates.has(job.state);
}

/**
 * Filters operations. `reads` holds the catalog actions that change nothing;
 * an action missing from the catalog counts as a change.
 */
export function filterJobs(jobs: Job[], filter: ActivityFilter, reads: Set<string>) {
  const counts: Record<ActivityFilter, number> = { all: jobs.length, attention: 0, changes: 0, checks: 0 };
  const rows = jobs.filter((job) => {
    const attention = needsAttention(job);
    const check = reads.has(job.action);
    if (attention) counts.attention++;
    if (check) counts.checks++;
    else counts.changes++;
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
