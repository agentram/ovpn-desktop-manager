import { useCallback, useEffect, useRef, useState } from "react";
import { copies } from "./api";
import type { CopyStatus } from "./api";
import { heldState } from "./copyModel";

/** A workspace that is just being made cannot be read for a moment, so one failure says nothing yet. */
const SECOND_TRY = 1500;

/**
 * The state of the copies of the workspace. `changed` is anything that can change it, such as the
 * list of finished operations. `held` is never "no" without an answer: Desk must not send
 * subscriptions that wait only because it could not ask.
 */
export function useCopies(changed: string) {
  const [status, setStatus] = useState<CopyStatus | null>(null);
  const [reading, setReading] = useState<"ok" | "waiting" | "failed">("waiting");
  const alive = useRef(true);
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const current = () => alive.current && turn === latest.current;
    for (const last of [false, true])
      try {
        const next = await copies.status();
        if (!current()) return;
        setStatus(next);
        setReading("ok");
        return;
      } catch {
        if (!current()) return;
        setReading((old) => (last || old === "failed" ? "failed" : "waiting"));
        if (!last) await new Promise((resolve) => setTimeout(resolve, SECOND_TRY));
        if (!current()) return;
      }
  }, []);
  useEffect(() => {
    alive.current = true;
    const timer = setInterval(() => void refresh(), 60_000);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => void refresh(), [refresh, changed]);
  return { status, failed: reading === "failed", held: heldState(status, reading === "ok"), refresh };
}
