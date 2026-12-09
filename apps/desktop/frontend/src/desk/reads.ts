// A read that fails once is retried before Desk reports it. The worker serves
// one request at a time and starts with the window, so a single failed read is
// common while it starts or while a long check runs.
export const readAttempts = 2;
export const readRetryMs = 1500;

export function readFailure(previous: number): {
  failures: number;
  report: boolean;
  retryAfterMs: number | null;
} {
  const failures = previous + 1;
  return failures >= readAttempts
    ? { failures, report: true, retryAfterMs: null }
    : { failures, report: false, retryAfterMs: readRetryMs * failures };
}

export type ReadSource = "inventory" | "catalog" | "telemetry" | "history" | "jobs";

// How often each source is read while Desk is open. The catalog changes only
// with the worker, so it is read on start, on wake and on request.
export const readEveryMs: Partial<Record<ReadSource, number>> = {
  jobs: 2000,
  telemetry: 5000,
  history: 5000,
  inventory: 30000,
};

// dueReads returns the sources to read on this tick. While the window is
// hidden only telemetry is read: each telemetry read keeps automatic checks
// running, and everything else is refreshed when the window is shown again.
export function dueReads(
  now: number,
  lastRead: Partial<Record<ReadSource, number>>,
  hidden: boolean,
): ReadSource[] {
  return (Object.keys(readEveryMs) as ReadSource[]).filter(
    (source) =>
      (!hidden || source === "telemetry") &&
      now - (lastRead[source] ?? -Infinity) >= readEveryMs[source]!,
  );
}
