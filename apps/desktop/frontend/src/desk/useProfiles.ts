import { useEffect, useState } from "react";
import { backend } from "../api";
import type { CoreProfile } from "./profileModel";

/** The profiles of Core for each list of enabled ones, with their ports; null until they are read. */
export function useProfileLists(lists: string[][]) {
  const key = JSON.stringify(lists);
  const [read, setRead] = useState<{ key: string; profiles: CoreProfile[][] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    Promise.all((JSON.parse(key) as string[][]).map((enabled) => backend.connectionProfiles(enabled)))
      .then((profiles) => alive && setRead({ key, profiles }))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [key]);
  return { profiles: read?.profiles ?? null, current: read?.key === key, failed };
}

export function useProfiles(enabled: string[]) {
  const { profiles, failed } = useProfileLists([enabled]);
  return { profiles: profiles?.[0] ?? null, failed };
}
