import { useEffect, useRef } from "react";
import type { Job } from "./api";
import type { PanelHost } from "./panelJobs";

/**
 * A panel's side of PanelJobs: registers what it starts while it is open and
 * drops it when it closes. An operation started after the panel closed (a
 * slow start returning late) is not registered, so its end is reported.
 */
export function usePanelJobs(host: PanelHost | undefined) {
  const ids = useRef<string[]>([]);
  const alive = useRef(true);
  const hostRef = useRef(host);
  hostRef.current = host;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      hostRef.current?.closed(ids.current);
      ids.current = [];
    };
  }, []);
  return {
    started(job?: Job) {
      if (!job || !alive.current) return;
      ids.current.push(job.id);
      hostRef.current?.started(job.id);
    },
    ended(id: string) {
      // An end the panel shows after it closed was not seen: leave it to the notification.
      if (alive.current) hostRef.current?.ended(id);
    },
  };
}
