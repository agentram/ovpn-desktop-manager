import { useEffect, useRef, useState } from "react";
import type { Server } from "../api";
import { desk } from "./api";
import type { Job } from "./api";
import type { Language } from "./strings";
import { fill, monitoringCopy } from "./strings";
import { requestKey, timestamp } from "./model";
import { parseMonitorStatus, saveReading, savedReading } from "./monitorModel";
import type { MonitorReading } from "./monitorModel";
import { isPoolBackend } from "./profileModel";

/** Reads `server monitor status` (SSH, read-only) and returns its output. */
async function readStatus(server: string, onStarted: (job: Job) => void, onEnded: (id: string) => void): Promise<string> {
  const plan = await desk.plan({ action: "server.monitor.status", values: {}, arguments: [server] });
  const started = await desk.start(plan, requestKey());
  onStarted(started);
  const deadline = Date.now() + 2 * 60 * 1000;
  while (Date.now() < deadline) {
    const job = (await desk.jobs()).find((row) => row.id === started.id);
    if (job && !["queued", "running"].includes(job.state)) {
      if (job.state !== "succeeded") {
        onEnded(job.id);
        throw new Error(job.code || "APPLY_UNVERIFIED");
      }
      const result = await desk.result(job.id);
      // Shown once read: a panel closed meanwhile leaves the end to the notification.
      onEnded(job.id);
      return result.text ?? result.content ?? "";
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("INTERRUPTED");
}

export function Monitoring({
  server,
  servers,
  language,
  canChoose,
  onChoose,
  onStarted,
  onEnded,
}: {
  server: Server;
  servers: Server[];
  language: Language;
  canChoose: (id: string) => boolean;
  onChoose: (id: string) => void;
  onStarted: (job: Job) => void;
  /** The check's result is shown here: called when its operation ends. */
  onEnded?: (id: string) => void;
}) {
  const c = monitoringCopy(language);
  const [reading, setReading] = useState<MonitorReading | null>(() => savedReading(server.id));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    setReading(savedReading(server.id));
    return () => {
      alive.current = false;
    };
  }, [server.id]);
  async function check() {
    setBusy(true);
    setFailed(false);
    try {
      const next = parseMonitorStatus(await readStatus(server.name, onStarted, (id) => onEnded?.(id)), new Date().toISOString());
      saveReading(server.id, next);
      if (alive.current) setReading(next);
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const running = reading && reading.state !== "off";
  // Telegram setup redeploys the server on its own.
  const telegramBlock =
    (server.role === "proxy" && (server.backends ?? []).some((link) => link.enabled)) ||
    (server.role !== "proxy" && isPoolBackend(server, servers))
      ? c.telegramPool
      : server.deploy === "pending" || server.deploy === "never"
        ? c.telegramPending
        : "";
  const actions = [
    ...(!running ? ["server.monitor.up"] : []),
    ...(!reading?.telegram && !telegramBlock ? ["server.monitor.telegram-setup"] : []),
    ...(running ? ["server.monitor.down"] : []),
  ].filter(canChoose);
  const label: Record<string, string> = {
    "server.monitor.up": c.enable,
    "server.monitor.telegram-setup": c.telegram,
    "server.monitor.down": c.stop,
  };
  return (
    <section className="desk-monitoring" aria-labelledby="desk-monitoring-title">
      <div className="desk-section-heading">
        <h3 id="desk-monitoring-title">{c.title}</h3>
        <small>{c.hint}</small>
      </div>
      <div className="desk-monitoring-state" role="status">
        {reading ? (
          <>
            <p>
              <span className={`status-dot ${reading.state === "running" ? "good" : reading.state === "partial" ? "warn" : ""}`} aria-hidden="true" />
              {reading.state === "running"
                ? c.running
                : reading.state === "partial"
                  ? fill(c.partial, { services: reading.down.join(", ") })
                  : c.off}{" "}
              {reading.state !== "off" && (reading.telegram ? c.telegramOn : c.telegramOff)}
            </p>
            <small>{fill(c.checkedAt, { time: timestamp(reading.checkedAt) })}</small>
          </>
        ) : (
          <p>{c.notChecked}</p>
        )}
        {failed && <p className="desk-monitoring-failed">{c.checkFailed}</p>}
      </div>
      <div className="desk-monitoring-actions">
        {canChoose("server.monitor.status") && (
          <button className="button" disabled={busy} onClick={() => void check()}>
            {busy ? c.checking : c.check}
          </button>
        )}
        {reading &&
          actions.map((id) => (
            <button
              key={id}
              className={`button ${id === "server.monitor.down" ? "" : "primary"}`}
              onClick={() => onChoose(id)}
            >
              {label[id]}
            </button>
          ))}
      </div>
      {reading && actions.includes("server.monitor.telegram-setup") && <p className="desk-monitoring-note">{c.telegramHint}</p>}
      {reading && !reading.telegram && telegramBlock && <p className="desk-monitoring-note">{telegramBlock}</p>}
    </section>
  );
}
