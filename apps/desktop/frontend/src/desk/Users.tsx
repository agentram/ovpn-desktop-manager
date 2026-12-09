import { useState } from "react";
import type { Server, User } from "../api";
import { desk } from "./api";
import type { Snapshot } from "./api";
import type { Language } from "./strings";
import { messages } from "./strings";
import { accessState, bytes, closestQuota, connectedState, timestamp } from "./model";
import { Signal, Empty } from "./primitives";

export function Users({
  language,
  users,
  servers,
  snapshot,
  onOpen,
  onAdd,
}: {
  language: Language;
  users: User[];
  servers: Server[];
  snapshot: Snapshot;
  onOpen: (user: User) => void;
  onAdd: () => void;
}) {
  const [query, setQuery] = useState("");
  const t = messages(language);
  if (!users.length)
    return (
      <Empty
        title={t.noUsers}
        body={t.emptyUsers}
        action={t.addUser}
        onAction={onAdd}
      />
    );
  const rows = users.filter((user) =>
    user.username.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="panel">
      <div className="desk-table-toolbar">
        <input
          type="search"
          aria-label={t.search}
          placeholder={t.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span>
          {rows.length} / {users.length}
        </span>
      </div>
      <div className="table-scroll">
        <table className="desk-table">
          <thead>
            <tr>
              <th>{t.user}</th>
              <th>{t.access}</th>
              <th>{t.connected}</th>
              <th>{t.traffic}</th>
              <th>{t.remaining}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => {
              const live = snapshot.servers
                .flatMap((server) => server.users)
                .filter((row) => row.username === user.username);
              const state = accessState(user, live, snapshot.running, snapshot.enabled);
              const online = connectedState(live, snapshot.running);
              const quota = closestQuota(live);
              const knownTraffic = live.filter((row) => row.usedBytes !== null);
              const traffic =
                knownTraffic.length === user.configuredNodes
                  ? knownTraffic.reduce((sum, row) => sum + row.usedBytes!, 0)
                  : null;
              return (
                <tr key={user.username}>
                  <td>
                    <button
                      className="desk-person"
                      onClick={() => onOpen(user)}
                    >
                      <span aria-hidden>{user.username[0].toUpperCase()}</span>
                      <strong>{user.username}</strong>
                    </button>
                    <small>
                      {user.configuredNodes} {t.servers.toLowerCase()}
                    </small>
                  </td>
                  <td>
                    <Signal text={t[state.key]} tone={state.tone} />
                    <small>
                      {timestamp(
                        live
                          .map((row) => row.accessAt)
                          .filter(Boolean)
                          .sort()[0],
                      )}
                    </small>
                  </td>
                  <td>
                    <Signal
                      text={
                        online === true
                          ? t.connected
                          : online === false
                            ? t.disconnected
                            : t.unknown
                      }
                      tone={online === true ? "ok" : "neutral"}
                    />
                  </td>
                  <td>
                    <strong>{bytes(traffic)}</strong>
                    <small>{t.quotaWindow}</small>
                  </td>
                  <td>
                    <strong>
                      {live.length > 0 &&
                      live.every((row) => row.quotaEnabled === false)
                        ? t.unlimited
                        : bytes(quota?.remainingBytes)}
                    </strong>
                    {quota && (
                      <>
                        <progress
                          data-level={
                            quota.remainingBytes === 0
                              ? "danger"
                              : quota.remainingBytes! / quota.quotaBytes! < 0.1
                                ? "warn"
                                : "ok"
                          }
                          max={quota.quotaBytes!}
                          value={quota.usedBytes ?? 0}
                        />
                        <small>
                          {
                            servers.find(
                              (server) => server.id === quota.serverId,
                            )?.name
                          }{" "}
                          · {t.minRemaining}
                        </small>
                      </>
                    )}
                  </td>
                  <td>
                    <button
                      className="text-button"
                      aria-label={`${t.viewUser} ${user.username}`}
                      onClick={() => onOpen(user)}
                    >
                      {t.details} →
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
