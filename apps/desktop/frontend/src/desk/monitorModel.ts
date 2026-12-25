/** Services of the optional monitoring stack, as `server monitor status` lists them. */
export const monitorServices = ["prometheus", "alertmanager", "grafana", "node-exporter", "cadvisor"] as const;
const BOT = "xraykeeper-telegram-bot";

export type MonitorState = "running" | "partial" | "off";

export interface MonitorReading {
  checkedAt: string;
  state: MonitorState;
  /** Without a bot token the bot is scaled to zero and is not listed. */
  telegram: boolean;
  down: string[];
}

/**
 * Reads `docker compose ps` output. A service counts as running when its row
 * says "Up" or "running" and is not unhealthy or paused; missing, exited and
 * restarting services count as down.
 */
export function parseMonitorStatus(text: string, checkedAt: string): MonitorReading {
  const rows = text.split("\n").slice(1);
  const up = (service: string) =>
    rows.some(
      (row) =>
        new RegExp(`(^|\\s)${service}(\\s|$)`).test(row) &&
        /\b(Up|running)\b/.test(row) &&
        !/unhealthy|paused/i.test(row),
    );
  const down = monitorServices.filter((service) => !up(service));
  return {
    checkedAt,
    state: down.length === 0 ? "running" : down.length === monitorServices.length ? "off" : "partial",
    telegram: up(BOT),
    down,
  };
}

const key = (serverId: string) => `xraykeeper-desk-monitor:${serverId}`;

export function savedReading(serverId: string, storage: Pick<Storage, "getItem"> = localStorage): MonitorReading | null {
  try {
    const value = JSON.parse(storage.getItem(key(serverId)) ?? "null");
    return value && typeof value.checkedAt === "string" && typeof value.state === "string" ? value : null;
  } catch {
    return null;
  }
}

export function saveReading(
  serverId: string,
  reading: MonitorReading,
  storage: Pick<Storage, "setItem"> = localStorage,
) {
  try {
    storage.setItem(key(serverId), JSON.stringify(reading));
  } catch {}
}
