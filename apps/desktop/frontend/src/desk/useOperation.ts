import { useEffect, useRef, useState } from "react";
import { desk } from "./api";
import type { ActionRequest, Job, Result } from "./api";
import { requestKey } from "./model";
import type { PanelHost } from "./panelJobs";
import { usePanelJobs } from "./usePanelJobs";

/** An operation that ended without success, with the lines that it printed. */
export class OperationFailure extends Error {
  constructor(code: string, readonly text: string) {
    super(code);
  }
}

/**
 * Runs an operation from a small dialog: plan, start, wait and read the result. The dialog has
 * asked the person before it calls run for something that changes a server.
 */
export function useOperation(panel: PanelHost | undefined, onStarted: (job?: Job) => void) {
  const shown = usePanelJobs(panel);
  const alive = useRef(true);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run(request: ActionRequest, compared = false): Promise<Result | null> {
    setBusy(true);
    setError(null);
    setJob(null);
    try {
      const plan = await desk.plan(request);
      const started = await desk.start(plan, requestKey(), compared);
      if (alive.current) setJob(started);
      shown.started(started);
      onStarted(started);
      for (;;) {
        const current = (await desk.jobs()).find((row) => row.id === started.id);
        // The dialog is closed: the end comes as a notification.
        if (!alive.current) return null;
        if (current) setJob(current);
        if (current && !["queued", "running"].includes(current.state)) {
          const result = await desk.result(current.id).catch(() => null);
          if (!alive.current) return null;
          shown.ended(current.id);
          onStarted();
          // An empty answer would look like empty settings, and saving would then remove them.
          if (current.state === "succeeded" && !result) throw new Error("OPERATION_RESULT_UNAVAILABLE");
          if (current.state === "succeeded") return result;
          const code = current.steps.find((step) => step.code)?.code || current.code || "APPLY_UNVERIFIED";
          throw new OperationFailure(code, result?.text ?? "");
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    } catch (failure) {
      if (alive.current) setError(failure);
      return null;
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  /** A question between two operations: the dialog stays busy, and a failure is shown the same way. */
  async function read<T>(ask: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      return await ask();
    } catch (failure) {
      if (alive.current) setError(failure);
      return null;
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return { run, read, job, busy, error, setError };
}
