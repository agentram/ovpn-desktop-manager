import { useEffect, useRef, useState } from "react";
import type { Job } from "./api";
import { emptyLog, observeJobs } from "./operationLog";
import type { LogEntry } from "./operationLog";

/**
 * Follows the job list as Desk polls it: the observed progress log of each
 * running operation, and the operations that finished since Desk saw them run.
 */
export function useOperationLog(jobs: Job[], onFinished: (jobs: Job[]) => void) {
  const log = useRef(emptyLog());
  const [, setRevision] = useState(0);
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;
  useEffect(() => {
    const { changed, finished } = observeJobs(log.current, jobs, Date.now());
    if (changed) setRevision((value) => value + 1);
    if (finished.length) finishedRef.current(finished);
  }, [jobs]);
  return (id: string): LogEntry[] | undefined => log.current.entries.get(id);
}

/** The current time, updated every second while `ticking`. */
export function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}
