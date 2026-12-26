import type { Server } from "../api";
import type { Snapshot } from "./api";
import type { Language } from "./strings";
import { copiesCopy, fill, messages, operatorCopy, profileName, serversCopy, uiCopy } from "./strings";
import { bytes } from "./model";
import { cardAction, groupServers } from "./serversModel";
import type { ServerCard } from "./serversModel";
import { Signal, Empty, Flag } from "./primitives";

type Copy = ReturnType<typeof serversCopy>;

export function Servers({
  language,
  servers,
  snapshot,
  canChoose,
  onOpen,
  onAdd,
  onRestore,
  onChoose,
}: {
  language: Language;
  servers: Server[];
  snapshot: Snapshot;
  canChoose: (id: string) => boolean;
  onOpen: (server: Server) => void;
  onAdd: () => void;
  /** Offered while there are no servers and no users. */
  onRestore?: () => void;
  onChoose: (id: string, values: Record<string, string>, args: string[]) => void;
}) {
  const t = messages(language);
  const s = serversCopy(language);
  const status = { ...t, ...uiCopy(language), ...operatorCopy(language) } as Record<string, string>;
  if (!servers.length)
    return (
      <Empty
        title={t.noServers}
        body={t.emptyServers}
        action={t.addServer}
        onAction={onAdd}
        other={copiesCopy(language).restore}
        onOther={onRestore}
      />
    );
  const { pools, standalone } = groupServers(servers, snapshot);
  const card = (item: ServerCard, badge?: string) => (
    <Card
      key={item.server.id}
      item={item}
      servers={servers}
      badge={badge}
      copy={s}
      status={status}
      canChoose={canChoose}
      onOpen={onOpen}
      onChoose={onChoose}
    />
  );
  return (
    <>
      {pools.map((pool) => (
        <section
          key={pool.entry.server.id}
          className="desk-pool"
          aria-label={fill(s.poolVia, { name: pool.entry.server.name })}
        >
          <header>
            <span className={`status-dot ${pool.entry.tone}`} aria-hidden="true" />
            <h2><Flag country={pool.entry.server.country} />{fill(s.poolVia, { name: pool.entry.server.name })}</h2>
            <span>{fill(s.poolAccepting, { up: pool.up, total: pool.total })}</span>
            <small>{s.poolOrder}</small>
          </header>
          <div className="desk-server-grid">
            {card(pool.entry, s.entry)}
            {pool.backends.map((backend) => card(backend, backend.linked ? s.inPool : s.outOfPool))}
          </div>
        </section>
      ))}
      <div className="desk-server-grid">
        {standalone.map((item) => card(item))}
        <button className="desk-server-add" onClick={onAdd}>
          <span aria-hidden="true">＋</span>
          <strong>{s.addServer}</strong>
          <small>{s.addServerHint}</small>
        </button>
      </div>
    </>
  );
}

function Card({
  item,
  servers,
  badge,
  copy,
  status,
  canChoose,
  onOpen,
  onChoose,
}: {
  item: ServerCard;
  servers: Server[];
  badge?: string;
  copy: Copy;
  status: Record<string, string>;
  canChoose: (id: string) => boolean;
  onOpen: (server: Server) => void;
  onChoose: (id: string, values: Record<string, string>, args: string[]) => void;
}) {
  const { server } = item;
  const action = cardAction(server, servers);
  const label = !action
    ? ""
    : action.via?.kind === "through"
      ? fill(copy.applyVia, { name: action.via.entry })
      : action.via?.kind === "entryFirst"
        ? fill(copy.applyFirst, { name: action.via.entry })
      : action.kind === "install"
        ? copy.install
        : copy.apply;
  return (
    <article
      className={`panel desk-server-card ${item.tone} ${item.linked === false ? "off" : ""}`}
    >
      <button className="desk-server-open" onClick={() => onOpen(server)}>
        <span className="desk-server-head">
          <h2><Flag country={server.country} />{server.name}</h2>
          {badge && <span className="desk-server-badge">{badge}</span>}
        </span>
        <Signal text={status[item.status] ?? ""} tone={item.tone} />
        <dl>
          <dt>{copy.traffic}</dt>
          <dd>{bytes(item.traffic)}</dd>
          <dt>{copy.agent}</dt>
          <dd>{item.agentVersion || "—"}</dd>
          <dt>{copy.methods}</dt>
          <dd>{server.profiles.map(profileName).join(", ") || "—"}</dd>
        </dl>
      </button>
      {item.notes.length > 0 && (
        <ul className="desk-server-notes">
          {item.notes.map((note) => (
            <li key={note} className={note === "deliversSubscriptions" ? "" : "warn"}>
              {copy[note]}
            </li>
          ))}
          {action?.via && (
            <li className="warn">
              {fill(copy[action.via.kind === "through" ? "appliedThrough" : action.via.kind === "entryFirst" ? "applyEntryFirst" : "entryBlocks"], {
                name: action.via.entry,
              })}
            </li>
          )}
        </ul>
      )}
      {action?.id && canChoose(action.id) && (
        <div className="desk-server-actions">
          <button
            className="button primary"
            aria-label={`${label}: ${server.name}`}
            onClick={() => onChoose(action.id!, {}, [action.target])}
          >
            {label}
          </button>
        </div>
      )}
    </article>
  );
}
