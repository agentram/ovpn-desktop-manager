import { useEffect, useRef, useState } from "react";
import type { Server, User } from "../api";
import { desk } from "./api";
import type { Action, Job, Route, Snapshot, UserLive } from "./api";
import type { Language } from "./strings";
import { actionName, messages, profileName, uiCopy, actionDescription, operatorCopy } from "./strings";
import { bytes, connectedState, isRecent, timestamp } from "./model";
import { ActionBrowser } from "./ActionBrowser";
import { contextualActions } from "./actions";
import { HighAvailability } from "./HighAvailability";
import { ConnectionMethods } from "./ConnectionMethods";
import { Monitoring } from "./Monitoring";
import { ProfileChecks } from "./ProfileChecks";
import { serverSignal } from "./haModel";
import type { Selection } from "./ActionDialog";
import { commandHelp } from "./operator";
import { Flag, Signal } from "./primitives";
import { usePanelJobs } from "./usePanelJobs";
import type { PanelHost } from "./panelJobs";

export function Detail({
  language,
  user,
  server,
  servers,
  snapshot,
  catalog,
  onAction,
  onRefresh,
  onClose,
  onStarted,
  panel,
}: {
  language: Language;
  user?: User;
  server?: Server;
  servers: Server[];
  snapshot: Snapshot;
  catalog: Action[];
  onAction: (selection: Selection) => void;
  onRefresh: () => void;
  onClose: () => void;
  onStarted?: (job: Job) => void;
  panel?: PanelHost;
}) {
  const shown = usePanelJobs(panel);
  const t = messages(language);
  const operator = operatorCopy(language);
  const lastReading = snapshot.servers.find((row) => row.serverId === server?.id);
  const live = snapshot.running ? lastReading : undefined;
  const health = server ? serverSignal(server, live) : undefined;
  const stale = lastReading?.checkedAt && (!snapshot.running || !isRecent(lastReading.checkedAt));
  const routesPassed = live?.users.reduce((sum, row) => sum + row.routesPassed, 0) ?? 0;
  const routesTotal = live?.users.reduce((sum, row) => sum + row.routesTotal, 0) ?? 0;
  const ref = useRef<HTMLDialogElement>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [advanced, setAdvanced] = useState(false);
  const rows = snapshot.servers
    .flatMap((node) => node.users)
    .filter(
      (row) =>
        (!user || row.username === user.username) &&
        (!server || row.serverId === server.id),
    );
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        let cursor = "";
        const items: Route[] = [];
        do {
          const page = await desk.routes(
            server?.id ?? "",
            user?.username ?? "",
            cursor,
          );
          items.push(...page.items);
          cursor = page.nextCursor ?? "";
        } while (cursor);
        if (alive) setRoutes(items);
      } catch {}
    }
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [server?.id, user?.username]);
  function choose(id: string, overrides: Record<string, string> = {}) {
    const action = catalog.find((action) => action.id === id);
    if (!action) return;
    const values: Record<string, string> = {};
    if (user) values.username = user.username;
    if (server) {
      values.server = server.name;
      values.proxy = server.name;
    } else if (user && id === "user.link") {
      const assigned = servers.filter(
        (node) => node.enabled && (user.nodeIds?.includes(node.id) ||
          rows.some((row) => row.serverId === node.id)),
      );
      if (assigned.length === 1) values.server = assigned[0].name;
    }
    Object.assign(values, overrides);
    const args = action.arguments.map((field) =>
      overrides[field.name] ?? (field.name === "server" ? (server?.name ?? "") : ""),
    );
    const known = Object.fromEntries(
      Object.entries(values).filter(([key]) =>
        action.fields.some((field) => field.name === key),
      ),
    );
    onAction({ action, values: known, arguments: args });
  }
  const primary = user
    ? ["user.link", "user.probe"]
    : server?.role === "proxy" ? ["doctor", "server.ha-apply"] : ["doctor"];
  const maintenance = server?.role === "proxy" ? ["deploy", "server.settings"] : server ? ["deploy", "server.set-xray-version", "server.settings"] : [];
  const advancedActions = contextualActions(catalog, user, server).filter(
    (action) => !primary.includes(action.id) && !maintenance.includes(action.id),
  );
  function actionButton(id: string) {
    const action = catalog.find((item) => item.id === id);
    if (!action) return null;
    const title = actionName(id, action.title, language);
    const description = actionDescription(action, language);
    return (
      <button
        key={id}
        aria-label={title}
        aria-describedby={description ? `context-action-${id}` : undefined}
        className={`button desk-context-action ${id === "user.link" ? "primary" : ""}`}
        onClick={() => choose(id)}
      >
        <strong>{title}</strong>
        {description && <small id={`context-action-${id}`}>{description}</small>}
      </button>
    );
  }
  return (
    <dialog ref={ref} className="desk-dialog desk-detail" onCancel={onClose}>
      <header>
        <div>
          <small>{user ? t.user : t.server}</small>
          <h2>{!user && <Flag country={server?.country} />}{user?.username ?? server?.name}</h2>
        </div>
        <button className="icon-button" aria-label={t.close} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="desk-form">
        {health && (
          <section className="desk-server-health">
            <div>
              <h3>{operator.serviceState}</h3>
              <Signal text={{ ...t, ...uiCopy(language), ...operator }[health.key]} tone={health.tone} />
              <small>
                {operator.latestReading} · {timestamp(lastReading?.checkedAt)}
                {stale && <> · {operator.stale}</>}
              </small>
            </div>
            <div>
              <h3>{operator.connectionChecks}</h3>
              <strong>{routesTotal ? `${routesPassed} / ${routesTotal}` : "—"}</strong>
              <small>{t.coverage}</small>
            </div>
            <button className="button" onClick={onRefresh}>{operator.tryAgain}</button>
          </section>
        )}
        <div className="desk-detail-actions">
          {primary.map(actionButton)}
          <button
            className="button"
            aria-expanded={advanced}
            onClick={() => setAdvanced((old) => !old)}
          >
            {uiCopy(language).more} <span aria-hidden>⌄</span>
          </button>
        </div>
        {server && maintenance.some((id) => catalog.some((action) => action.id === id)) && (
          <section className="desk-maintenance">
            <h3>{uiCopy(language).maintenance}</h3>
            {server.role !== "proxy" && server.xrayVersion && <p>{operator.desiredXray} · <strong>{server.xrayVersion}</strong></p>}
            <div>{maintenance.map(actionButton)}</div>
          </section>
        )}
        {advanced && (
          <ActionBrowser
            actions={advancedActions}
            language={language}
            onChoose={(action) => choose(action.id)}
          />
        )}
        {server && (
          <ConnectionMethods
            server={server}
            servers={servers}
            snapshot={snapshot}
            language={language}
            canChoose={(id) => catalog.some((action) => action.id === id)}
            onChoose={choose}
          />
        )}
        {/* An old Core compares nothing. */}
        {server && server.deploy !== "never" && catalog.some((action) => action.id === "user.probe" && action.fields.some((field) => field.name === "all-profiles")) && (
          <ProfileChecks server={server} snapshot={snapshot} language={language} panel={panel} onStarted={(job) => job && onStarted?.(job)} />
        )}
        {server && (
          <Monitoring
            server={server}
            servers={servers}
            language={language}
            canChoose={(id) => catalog.some((action) => action.id === id)}
            onChoose={(id) => choose(id)}
            onStarted={(job) => {
              shown.started(job);
              onStarted?.(job);
            }}
            onEnded={(id) => shown.ended(id)}
          />
        )}
        {server?.role === "proxy" && (
          <HighAvailability
            server={server}
            servers={servers}
            snapshot={snapshot}
            language={language}
            onChoose={choose}
          />
        )}
        {server && (
          <div className="desk-service-actions">
            {health?.tone === "warn" || health?.tone === "danger" ? <p>{operator.healthNext}</p> : null}
            {["server.test", "server.status", "server.logs"].map((id) => {
              const action = catalog.find((item) => item.id === id);
              return action && (
                <button key={id} className="text-button" title={commandHelp(action)} onClick={() => choose(id)}>
                  {actionName(id, action.title, language)}
                </button>
              );
            })}
          </div>
        )}
        {user?.missingNodes ? (
          <p className="desk-alert warn">{t.missingAssignments}</p>
        ) : null}
        {user && rows.length > 0 && (
          <section>
            <h3>{t.traffic}</h3>
            <p>{t.quotaWindow}</p>
            {rows.every((row) => row.usedBytes != null) && (
              <p>{t.traffic} · {bytes(rows.reduce((sum, row) => sum + (row.usedBytes ?? 0), 0))}</p>
            )}
            <div className="desk-assignment-cards">
              {rows.map((row) => (
                <Assignment
                  key={row.serverId + row.username}
                  row={row}
                  language={language}
                  serverName={
                    servers.find((server) => server.id === row.serverId)
                      ?.name ?? row.serverId
                  }
                  running={snapshot.running}
                />
              ))}
            </div>
          </section>
        )}
        {server && rows.length > 0 && (
          <section>
            <h3>{t.users}</h3>
            <div className="table-scroll desk-server-users">
              <table className="desk-table">
                <thead>
                  <tr>
                    <th>{t.user}</th>
                    <th>{t.connected}</th>
                    <th>{t.traffic}</th>
                    <th>{t.remaining}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.username}>
                      <td>{row.username}</td>
                      <td>
                        {connectedState([row], snapshot.running) === true
                          ? t.connected
                          : connectedState([row], snapshot.running) === false
                            ? t.disconnected
                            : t.unknown}
                      </td>
                      <td>
                        {bytes(row.usedBytes)}
                        <small>{timestamp(row.trafficAt)}</small>
                      </td>
                      <td>
                        {row.quotaEnabled === false
                          ? t.unlimited
                          : bytes(row.remainingBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <section>
          <h3>{t.checks}</h3>
          <p>{t.checkInfo}</p>
          {routes.length ? (
            <div className="table-scroll">
              <table className="desk-table">
                <thead>
                  <tr>
                    <th>{user ? t.server : t.user}</th>
                    <th>{t.profile}</th>
                    <th>{t.access}</th>
                    <th>{t.duration}</th>
                    <th>{t.lastCheck}</th>
                  </tr>
                </thead>
                <tbody>
                  {routes.map((route) => {
                    const fresh = route.sample?.fresh && snapshot.running;
                    const key =
                      route.state === "checking"
                        ? "checking"
                        : !fresh
                          ? "unknown"
                          : route.state === "passed"
                            ? "works"
                            : route.state === "failed"
                              ? "failed"
                              : "unknown";
                    return (
                      <tr key={JSON.stringify(route.target)}>
                        <td>
                          {user
                            ? servers.find(
                                (server) => server.id === route.target.serverId,
                              )?.name
                            : route.target.username}
                        </td>
                        <td>{profileName(route.target.profile)}</td>
                        <td>
                          <Signal
                            text={t[key]}
                            tone={
                              key === "works"
                                ? "ok"
                                : key === "failed"
                                  ? "danger"
                                  : "neutral"
                            }
                          />
                          {route.sample?.code && (
                            <details>
                              <summary>{t.details}</summary>
                              <code>{route.sample.code}</code>
                            </details>
                          )}
                        </td>
                        <td>
                          {route.sample?.ttfbMs
                            ? `${route.sample.ttfbMs} ms`
                            : "—"}
                        </td>
                        <td>
                          {timestamp(route.sample?.measuredAt)}
                          <small className="desk-next-check">
                            {t.nextCheck}: {timestamp(route.nextAt)}
                          </small>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="desk-panel-empty">{t.noRoutes}</p>
          )}
        </section>
      </div>
      <footer>
        <button className="button" onClick={onClose}>
          {t.close}
        </button>
      </footer>
    </dialog>
  );
}
function Assignment({
  row,
  language,
  serverName,
  running,
}: {
  row: UserLive;
  language: Language;
  serverName: string;
  running: boolean;
}) {
  const t = messages(language);
  const online = connectedState([row], running);
  return (
    <article className="desk-assignment">
      <h4>{serverName}</h4>
      <Signal
        text={
          online === true
            ? t.connected
            : online === false
              ? t.disconnected
              : row.presenceCode === "AGENT_UPDATE_REQUIRED"
                ? t.presenceUpdate
                : row.presenceCode === "CHECK_IN_PROGRESS"
                  ? t.probePresence
                  : t.unknown
        }
        tone={online === true ? "ok" : "neutral"}
      />
      <dl>
        <dt>{t.traffic}</dt>
        <dd>{bytes(row.usedBytes)}</dd>
        <dt>{t.remaining}</dt>
        <dd>
          {row.quotaEnabled === false ? t.unlimited : bytes(row.remainingBytes)}
        </dd>
        <dt>{t.limit}</dt>
        <dd>
          {row.quotaEnabled === false ? t.unlimited : bytes(row.quotaBytes)}
        </dd>
      </dl>
      {row.quotaBytes !== null && (
        <progress max={row.quotaBytes} value={row.usedBytes ?? 0} />
      )}
      <small>{timestamp(row.trafficAt)}</small>
    </article>
  );
}
