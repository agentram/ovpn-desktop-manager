import { useState } from "react";
import type { Server, User } from "../api";
import type { Snapshot } from "./api";
import type { Language } from "./strings";
import { fill, messages, serverCount, usersCopy } from "./strings";
import { accessState, bytes, closestQuota, connectedState, timestamp } from "./model";
import { daysLeft, filterUsers, userFilters } from "./usersModel";
import type { UserFilter } from "./usersModel";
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
  const [filter, setFilter] = useState<UserFilter>("all");
  const t = messages(language);
  const u = usersCopy(language);
  const label: Record<UserFilter, string> = {
    all: u.filterAll,
    online: u.filterOnline,
    attention: u.filterAttention,
    disabled: u.filterDisabled,
  };
  if (!users.length)
    return (
      <Empty
        title={t.noUsers}
        body={t.emptyUsers}
        action={t.addUser}
        onAction={onAdd}
      />
    );
  const { rows, counts } = filterUsers(users, snapshot, filter, query);
  const ends = (user: User) => {
    const days = daysLeft(user);
    if (days === null) return { text: u.noEndDate, tone: "" };
    if (days < 0) return { text: u.ended, tone: "neutral" };
    if (days === 0) return { text: u.endsToday, tone: "warn" };
    return { text: days === 1 ? u.endsInOne : fill(u.endsIn, { n: days }), tone: days <= 7 ? "warn" : "" };
  };
  return (
    <section className="panel">
      <div className="desk-table-toolbar">
        <div className="desk-filters" role="group" aria-label={u.filters}>
          {userFilters.map((name) => (
            <button
              key={name}
              className={filter === name ? "active" : ""}
              aria-pressed={filter === name}
              onClick={() => setFilter(name)}
            >
              {label[name]}
              <span>{counts[name]}</span>
            </button>
          ))}
        </div>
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
        <table className="desk-table desk-users-table">
          <thead>
            <tr>
              <th>{t.user}</th>
              <th>{t.access}</th>
              <th>{t.connected}</th>
              <th>{t.traffic}</th>
              <th>{t.remaining}</th>
              <th>{u.accessEnds}</th>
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
                    <small>{serverCount(user.configuredNodes, language)}</small>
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
                    <span className={`desk-ends ${ends(user).tone}`}>{ends(user).text}</span>
                    {user.earliestExpiry && <small>{timestamp(user.earliestExpiry).slice(0, 10)}</small>}
                  </td>
                  <td>
                    <button
                      className="text-button"
                      aria-label={`${t.viewUser} ${user.username}`}
                      onClick={() => onOpen(user)}
                    >
                      {t.details}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="desk-panel-empty">{u.noMatches}</p>}
      </div>
    </section>
  );
}
