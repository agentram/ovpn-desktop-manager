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
