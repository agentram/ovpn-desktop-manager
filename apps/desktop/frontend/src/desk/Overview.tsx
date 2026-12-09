import type { Server, User } from "../api";
import { desk } from "./api";
import type { Job, Snapshot } from "./api";
import type { Language } from "./strings";
import { actionName, messages, profileName, uiCopy, operatorCopy } from "./strings";
import { accessState, bytes, connectedState, isRecent, timestamp } from "./model";
import { serverSignal } from "./haModel";
import { Signal } from "./primitives";

export function Overview({
  language,
  snapshot,
  servers,
  users,
  jobs,
  onView,
  onUser,
  onServer,
}: {
  language: Language;
  snapshot: Snapshot;
  servers: Server[];
  users: User[];
  jobs: Job[];
  onView: (view: "users" | "servers" | "activity") => void;
  onUser: (user: User) => void;
  onServer: (server: Server) => void;
}) {
  const t = messages(language);
  const connected = users.filter(
    (user) =>
      connectedState(
        snapshot.servers
          .flatMap((server) => server.users)
          .filter((row) => row.username === user.username),
        snapshot.running,
      ) === true,
  );
  const knownPresence = users.filter(
    (user) =>
      connectedState(
        snapshot.servers
          .flatMap((server) => server.users)
          .filter((row) => row.username === user.username),
        snapshot.running,
      ) !== null,
  ).length;
  const readings = snapshot.servers.flatMap((server) => server.users);
  const allTrafficKnown =
    readings.length > 0 &&
    readings.length ===
      users.reduce((sum, user) => sum + user.configuredNodes, 0) &&
    readings.every((row) => row.usedBytes !== null && isRecent(row.trafficAt));
  const traffic = allTrafficKnown
    ? readings.reduce((sum, row) => sum + row.usedBytes!, 0)
    : null;
  const problems = users.filter((user) =>
    ["partial", "failed"].includes(
      accessState(
        user,
        snapshot.servers
          .flatMap((server) => server.users)
          .filter((row) => row.username === user.username),
        snapshot.running,
        snapshot.enabled,
      ).key,
    ),
  );
  return (
    <>
      <div className="desk-metrics">
        <button onClick={() => onView("servers")}>
          <span>{t.servers}</span>
          <strong>{servers.length}</strong>
          <small>{t.current}</small>
        </button>
        <button onClick={() => onView("users")}>
          <span>{t.traffic}</span>
          <strong>{bytes(traffic)}</strong>
          <small>{t.quotaWindow}</small>
        </button>
        <button onClick={() => onView("users")}>
          <span>{t.activeUsers}</span>
          <strong>
            {snapshot.running &&
            (knownPresence === users.length || connected.length > 0)
              ? `${connected.length}${knownPresence < users.length ? "+" : ""}`
              : "—"}
          </strong>
          <small>
            {knownPresence < users.length ? t.unknown : t.connected}
          </small>
        </button>
        <button onClick={() => onView("users")}>
          <span>{t.problems}</span>
          <strong className={problems.length ? "warning-value" : ""}>
            {snapshot.running && snapshot.checked > 0 ? problems.length : "—"}
          </strong>
          <small>
            {snapshot.enabled && snapshot.running && snapshot.checked < snapshot.total
              ? `${t.checking} ${snapshot.checked} / ${snapshot.total}`
              : t.checks}
          </small>
        </button>
      </div>
      <div className="desk-two-columns">
        <section className="panel">
          <div className="panel-title">
            <h2>{t.servers}</h2>
            <button className="text-button" onClick={() => onView("servers")}>
              {t.details} →
            </button>
          </div>
          <div className="desk-list">
            {servers.map((server) => {
              const live = snapshot.servers.find(
                (row) => row.serverId === server.id,
              );
              const status = serverSignal(
                server,
                snapshot.running ? live : undefined,
              );
              const state = status.tone;
              return (
                <button key={server.id} onClick={() => onServer(server)}>
                  <span className={`status-dot ${state}`} />
                  <span>
                    <strong>{server.name}</strong>
                    <small>
                      {server.profiles.map(profileName).join(" · ")}
                    </small>
                  </span>
                  <Signal
                    text={{ ...t, ...uiCopy(language), ...operatorCopy(language) }[status.key]}
                    tone={state}
                  />
                </button>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>{t.events}</h2>
            <button className="text-button" onClick={() => onView("activity")}>
              {t.details} →
            </button>
          </div>
          {jobs.length ? (
            <div className="desk-list">
              {jobs.slice(0, 5).map((job) => (
                <button key={job.id} onClick={() => onView("activity")}>
                  <span
                    className={`status-dot ${job.state === "succeeded" ? "ok" : ["running", "queued"].includes(job.state) ? "warn" : "danger"}`}
                  />
                  <span>
                    <strong>
                      {actionName(job.action, job.title, language)}
                    </strong>
                    <small>{timestamp(job.startedAt)}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="desk-panel-empty">{t.noActivity}</p>
          )}
        </section>
      </div>
      {problems.length > 0 && (
        <section className="panel">
          <div className="panel-title">
            <h2>{t.problems}</h2>
          </div>
          <div className="desk-list">
            {problems.map((user) => (
              <button key={user.username} onClick={() => onUser(user)}>
                <span className="status-dot warn" />
                <strong>{user.username}</strong>
                <span>{t.details} →</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
