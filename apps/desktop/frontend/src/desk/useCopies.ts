import { useCallback, useEffect, useRef, useState } from "react";
import { copies } from "./api";
import type { CopyStatus } from "./api";

/**
 * The state of the copies of the workspace. `changed` is anything that can change it, such as the
 * list of finished operations. Without an answer the page simply says nothing about copies.
 */
export function useCopies(changed: string) {
  const [status, setStatus] = useState<CopyStatus | null>(null);
  const alive = useRef(true);
  const refresh = useCallback(async () => {
    try {
      const next = await copies.status();
      if (alive.current) setStatus(next);
    } catch {
      if (alive.current) setStatus(null);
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
  return { status, refresh };
}
