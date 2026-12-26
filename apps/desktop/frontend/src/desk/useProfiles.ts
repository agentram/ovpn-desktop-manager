import { useEffect, useState } from "react";
import { backend } from "../api";
import type { CoreProfile } from "./profileModel";

/** The profiles of Core with their ports next to the enabled ones; null until they are read. */
export function useProfiles(enabled: string[]) {
  const key = enabled.join();
  const [profiles, setProfiles] = useState<CoreProfile[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    backend.connectionProfiles(key ? key.split(",") : [])
      .then((next) => alive && setProfiles(next))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [key]);
  return { profiles, failed };
}
